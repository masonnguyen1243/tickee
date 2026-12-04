'use client';

import { keepPreviousData as keepPrevious, useQuery, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { apiBaseUrl } from '@/lib/api/client';
import { isNetworkError } from '@/lib/api/errors';

import {
  createSignalCoalescer,
  effectivePollInterval,
  reopenDelay,
  signalReload,
  type SignalCoalescer,
} from './live-signal';

/*
 * Một hook dùng chung cho mọi tài nguyên tự cập nhật (AD-17, Story 3.7; 3.9 và 3.11 dùng lại): REST là sự thật, SSE chỉ
 * là tín hiệu nhắc tải lại. Đường SSE đổi (vd. "Vé của tôi" đưa khóa của tập mã Đơn vào đường) → đóng stream cũ, mở
 * stream mới.
 */

export type LiveResourceOptions<T> = {
  /** Khóa TanStack Query của tài nguyên REST. */
  queryKey: QueryKey;
  /** Hàm tải REST (parse bằng schema của contracts). */
  queryFn: (signal: AbortSignal) => Promise<T>;
  /**
   * Đường SSE tương đối gốc `/v1` (vd. `buyerOrderLiveApiPath(code)`); mở kèm cookie phiên (`withCredentials`). Dạng hàm:
   * tính theo dữ liệu hiện có (vd. `myTicketsLivePath`), stream mở lại mỗi khi kết quả đổi. `null`: chưa có đường hợp lệ
   * (vd. Đơn chưa có mã truy cập), không mở stream; polling vẫn chạy.
   */
  livePath: string | null | ((data: T | undefined) => string | null);
  /** Chu kỳ polling (ms) khi SSE chưa kết nối, theo dữ liệu hiện có; `false` = không polling. */
  pollInterval: (data: T | undefined) => number | false;
  /**
   * Gọi cùng mỗi lần tải lại do lời nhắc (SSE mở, tín hiệu SSE, tab visible, có mạng lại), sau khi bắt đầu tải lại tài
   * nguyên chính: tài nguyên khác dùng chung tín hiệu của stream này tải lại theo (vd. dải banner cấp BTC tải lại cả tổng
   * quan Tài khoản nhận tiền, Story 4.2-b). Không gọi ở các lần polling. Đọc bản mới nhất mỗi lần (không cần ổn định).
   */
  onSignal?: () => void;
  /**
   * Tự cập nhật (Story 5.7), mặc định `true`. `false` → đóng SSE (không mở lại), không polling, bỏ qua mọi lời nhắc tải
   * lại (tab visible, có mạng lại, tín hiệu đang gom dở); vd. Màn quét đã hiện màn hết quyền. Không tắt chính truy vấn:
   * `refetch()` gọi tay và lần tải khi mount (TanStack) vẫn chạy. Bật lại → mở lại SSE và polling như lúc đầu.
   */
  enabled?: boolean;
  /**
   * Đổi `queryKey` (vd. sang trang khác của danh sách) thì giữ dữ liệu của khóa cũ tới khi khóa mới tải xong
   * (`keepPreviousData` của TanStack; `query.isPlaceholderData` cho biết đang hiện dữ liệu cũ). Mặc định `false`.
   */
  keepPreviousData?: boolean;
};

export type LiveResource<T> = {
  query: UseQueryResult<T>;
  /** SSE đang mở (không polling). */
  connected: boolean;
  /** Trình duyệt báo offline, hoặc lần tải lại gần nhất lỗi mạng. */
  offline: boolean;
};

/**
 * Tài nguyên REST tự cập nhật:
 * - Tải lại REST khi SSE mở, khi có tín hiệu SSE, khi tab chuyển sang visible và khi có mạng lại; các lời nhắc gom trong
 *   1 giây (tải ngay ở lời nhắc đầu, các lời nhắc tới trong 1 giây sau gộp thành một lần tải). Mỗi lần tải đó cũng gọi
 *   `onSignal` (nếu có).
 * - SSE chỉ mở khi đã có dữ liệu (tài nguyên tồn tại, đúng quyền). Chưa kết nối (đang nối, lỗi, bị đóng) → polling theo
 *   `pollInterval`; kết nối rồi → không polling. Stream bị đóng hẳn (lỗi HTTP, máy chủ tắt) → tự mở lại sau 1, 2, 4…
 *   giây (tối đa 30); tab visible lại hoặc có mạng lại → mở lại ngay. Mất kết nối tạm thời thì trình duyệt tự nối lại.
 * - `enabled` `false` (Story 5.7) → không SSE, không polling, không tải lại theo lời nhắc.
 * - Không đọc `returnUrl` hay search params nào để suy ra trạng thái.
 */
export function useLiveResource<T>({
  queryKey,
  queryFn,
  livePath,
  pollInterval,
  onSignal,
  enabled = true,
  keepPreviousData = false,
}: LiveResourceOptions<T>): LiveResource<T> {
  const [connected, setConnected] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => queryFn(signal),
    refetchInterval: (q) => effectivePollInterval(connected, pollInterval(q.state.data), enabled),
    // Hook tự tải lại khi visible và khi có mạng lại (qua bộ gom), không để TanStack tải thêm lần nữa.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData ? keepPrevious : undefined,
  });

  const refetch = useRef(query.refetch);
  refetch.current = query.refetch;
  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const coalescer = useRef<SignalCoalescer | null>(null);
  /** Mở lại SSE ngay nếu đang đóng hẳn (đặt bởi effect SSE). */
  const reopenNow = useRef<() => void>(() => undefined);

  useEffect(() => {
    const c = createSignalCoalescer(
      signalReload(
        () => void refetch.current(),
        () => onSignalRef.current?.(),
        () => enabledRef.current,
      ),
    );
    coalescer.current = c;
    return () => {
      c.dispose();
      coalescer.current = null;
    };
  }, []);

  useEffect(() => {
    setBrowserOnline(navigator.onLine);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      coalescer.current?.signal();
      reopenNow.current();
    };
    const onOnline = () => {
      setBrowserOnline(true);
      coalescer.current?.signal();
      reopenNow.current();
    };
    const onOffline = () => setBrowserOnline(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const hasData = query.data !== undefined;
  const path = typeof livePath === 'function' ? livePath(query.data) : livePath;
  useEffect(() => {
    if (!enabled || !hasData || path === null || typeof EventSource === 'undefined') return;
    const url = `${apiBaseUrl()}${path}`;
    let source: EventSource | null = null;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const open = () => {
      if (disposed) return;
      source?.close();
      const current = new EventSource(url, { withCredentials: true });
      source = current;
      current.onopen = () => {
        attempt = 0;
        setConnected(true);
        coalescer.current?.signal();
      };
      current.onmessage = () => coalescer.current?.signal();
      current.onerror = () => {
        setConnected(false);
        // CONNECTING: trình duyệt tự nối lại. CLOSED (lỗi HTTP, sai content-type): tự mở lại có backoff.
        if (current.readyState === EventSource.CLOSED && source === current) {
          clearTimeout(timer);
          timer = setTimeout(open, reopenDelay(attempt));
          attempt += 1;
        }
      };
    };
    reopenNow.current = () => {
      if (source && source.readyState !== EventSource.CLOSED) return;
      clearTimeout(timer);
      attempt = 0;
      open();
    };
    open();
    return () => {
      disposed = true;
      clearTimeout(timer);
      source?.close();
      reopenNow.current = () => undefined;
      setConnected(false);
    };
  }, [enabled, hasData, path]);

  const offline = !browserOnline || isNetworkError(query.failureReason);
  return { query, connected, offline };
}
