'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  checkinEventLiveApiPath,
  ErrorCode,
  eventOverviewLiveApiPath,
  type CheckinTicketTypeProgress,
} from '@tickee/contracts';
import { useEffect, useId, useRef } from 'react';

import { ProgressBar } from '@/components/tickee/progress-bar';
import { StatCard } from '@/components/tickee/stat-card';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { checkinEventQueryKey, fetchCheckinEvent } from '@/lib/checkin/api';
import {
  CHECKIN_PROGRESS_LABEL,
  CHECKIN_PROGRESS_LOAD_FAILED,
  CHECKIN_PROGRESS_LOADING,
  CHECKIN_PROGRESS_TITLE,
  CHECKIN_PROGRESS_TOTAL,
  checkinProgressCaption,
  checkinProgressPollInterval,
  progressLabel,
  progressValueText,
} from '@/lib/checkin/progress-view';
import { useLiveResource } from '@/lib/realtime/use-live-resource';
import { eventOverviewQueryKey, fetchEventOverview } from '@/lib/reporting/api';
import { eventOverviewPollInterval } from '@/lib/reporting/overview';

/**
 * Khung chờ cùng hình với khối đã tải (Story 12.14-c): ô đầu cao 154 như `StatCard` của tiến độ (luôn có dòng chú thích
 * dưới thanh: nhãn 22 + số 40 + thanh 20 + chú thích 18 + khoảng 12 + đệm 40 + viền 2), bo `xl` 24, cách khối Hạng vé
 * `stack` như thật.
 */
function ProgressSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="checkin-progress-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">{CHECKIN_PROGRESS_LOADING}</span>
      <Skeleton className="min-h-[154px] rounded-xl" />
      <Skeleton className="h-24 rounded-xl" />
    </div>
  );
}

/** Một hàng Hạng vé: tên (xuống dòng khi dài), "k/N" tabular không bị đẩy ra ngoài, thanh tiến độ trên `card` sáng. */
function TicketTypeRow({ type }: { type: CheckinTicketTypeProgress }) {
  return (
    <li data-slot="checkin-progress-row" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-start justify-between gap-stack">
        <span data-slot="checkin-progress-name" className="min-w-0 text-label wrap-break-word">
          {type.name}
        </span>
        <span data-slot="checkin-progress-count" className="shrink-0 text-label tabular-nums">
          {progressLabel(type.checkedInCount, type.validTicketCount)}
        </span>
      </div>
      <ProgressBar
        tone="card"
        value={type.checkedInCount}
        max={type.validTicketCount}
        label={type.name}
        valueText={progressValueText(type.checkedInCount, type.validTicketCount)}
      />
    </li>
  );
}

/** Trạng thái hiển thị của `CheckinProgressView`; container dựng từ query của mình. */
export type CheckinProgressState =
  | { kind: 'loading' }
  | {
      kind: 'error';
      /** Mô tả lỗi dưới tiêu đề banner (`messageOf` của lỗi). */
      message: string;
      /** "Thử lại" đang chạy (spinner trong nút). */
      retrying: boolean;
      onRetry: () => void;
    }
  | {
      kind: 'ready';
      checkedInCount: number;
      validTicketCount: number;
      /** Số theo Hạng vé (route check-in); không có (route Tổng quan) hay rỗng thì không có khối Hạng vé. */
      ticketTypes?: CheckinTicketTypeProgress[];
      /** Dòng phụ của thẻ tổng (`checkinProgressCaption`). */
      caption: string;
    };

/**
 * Phần hiển thị của `checkin-progress` (thuần, chỉ nhận props; Story 12.15-b): `section` có tiêu đề `sr-only`, bên trong
 * là skeleton (đang tải), `StatusBanner` danger kèm "Thử lại" (lỗi lần đầu), hoặc `stat-card` tổng "k/N" + thanh + dòng
 * phụ trong vùng `aria-live`, rồi khối Hạng vé (khi có). `source="overview"`: khối của route Tổng quan
 * (`data-source="overview"`). Dùng ở `CheckinProgress`, `CheckinOverviewProgress` và `/ui-kit`.
 */
export function CheckinProgressView({ state, source }: { state: CheckinProgressState; source?: 'overview' }) {
  const titleId = useId();

  let body;
  if (state.kind === 'ready') {
    body = (
      <>
        <StatCard
          label={CHECKIN_PROGRESS_LABEL}
          value={progressLabel(state.checkedInCount, state.validTicketCount)}
          meter={
            <ProgressBar
              tone="card"
              value={state.checkedInCount}
              max={state.validTicketCount}
              label={CHECKIN_PROGRESS_TOTAL}
              valueText={progressValueText(state.checkedInCount, state.validTicketCount)}
            />
          }
          caption={
            // Vùng live luôn có trong DOM: nhãn "Cập nhật lúc…" hiện ra được đọc cho trình đọc màn hình.
            <span aria-live="polite" data-slot="checkin-progress-caption" className="tabular-nums">
              {state.caption}
            </span>
          }
        />
        {state.ticketTypes && state.ticketTypes.length > 0 ? (
          <div data-slot="checkin-progress-types" className="min-w-0 rounded-xl bg-card p-card-padding shadow-card">
            <ul className="flex flex-col gap-section">
              {state.ticketTypes.map((type) => (
                <TicketTypeRow key={type.ticketTypeId} type={type} />
              ))}
            </ul>
          </div>
        ) : null}
      </>
    );
  } else if (state.kind === 'error') {
    body = (
      <div data-slot="checkin-progress-error">
        <StatusBanner
          tone="danger"
          title={CHECKIN_PROGRESS_LOAD_FAILED}
          description={state.message}
          action={
            <Button type="button" variant="link" size="sm" loading={state.retrying} onClick={state.onRetry}>
              Thử lại
            </Button>
          }
        />
      </div>
    );
  } else {
    body = <ProgressSkeleton />;
  }

  return (
    <section
      aria-labelledby={titleId}
      data-slot="checkin-progress"
      data-source={source}
      className="flex min-w-0 flex-col gap-stack"
    >
      <h2 id={titleId} className="sr-only">
        {CHECKIN_PROGRESS_TITLE}
      </h2>
      {body}
    </section>
  );
}

/**
 * `checkin-progress` (Story 5.7, FR-30, UX-DR39): khối đầu tab Check-in. Tổng ở `stat-card` sáng ("Check-in", "k/N",
 * thanh rãnh `sunken` phần đầy mực, tối chanh), dưới đó mỗi Hạng vé một hàng trên `card` sáng bo `rounded.xl`, theo thứ
 * tự api (tạo trước đứng trước; Hạng vé chưa có Vé hợp lệ → "0/0", thanh rỗng). Tự cập nhật qua `useLiveResource` + `GET …/checkin/events/:id/
 * live` (tín hiệu `event_checkins_changed`, và với Owner, Thành viên Sự kiện có quyền cả `event_orders_changed` khi có
 * Vé mới, Story 6.2 → tải lại `CheckinEvent`, cùng khóa với Màn quét); không có SSE thì polling 10 giây. Dòng phụ "Cập nhật liên tục"; số liệu có thể đã cũ (mất mạng, hoặc lần tải lại lỗi mà vẫn còn dữ liệu cũ) →
 * "Cập nhật lúc HH:MM:SS". Tải lần đầu → skeleton; lỗi lần đầu → `StatusBanner` kèm "Thử lại"; `401` → đăng nhập.
 */
export function CheckinProgress({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const { query, offline } = useLiveResource({
    queryKey: checkinEventQueryKey(eventId),
    queryFn: (signal) => fetchCheckinEvent(eventId, signal),
    livePath: checkinEventLiveApiPath(eventId),
    pollInterval: checkinProgressPollInterval,
  });

  const unauthenticated = hasErrorCode(query.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    // Bỏ khỏi cache: quay lại sau đăng nhập không mang theo lỗi 401 cũ (sẽ đẩy về đăng nhập lần nữa).
    queryClient.removeQueries({ queryKey: checkinEventQueryKey(eventId) });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, eventId]);

  const data = query.data;
  // Số liệu đang hiện có thể đã cũ: mất mạng, hoặc lần tải lại gần nhất lỗi (vd. 5xx sau khi đã thử lại) mà vẫn còn dữ
  // liệu cũ. Lỗi do nơi khác xử lý (401…) không tính.
  const stale = offline || (query.isError && data !== undefined && !handledElsewhere(query.error));

  let state: CheckinProgressState;
  if (data) {
    state = {
      kind: 'ready',
      checkedInCount: data.checkedInCount,
      validTicketCount: data.validTicketCount,
      ticketTypes: data.ticketTypes,
      caption: checkinProgressCaption({ stale, updatedAt: query.dataUpdatedAt }),
    };
  } else if (query.isError && !handledElsewhere(query.error)) {
    state = {
      kind: 'error',
      message: messageOf(query.error),
      retrying: query.isFetching,
      onRetry: () => void query.refetch(),
    };
  } else {
    state = { kind: 'loading' };
  }

  return <CheckinProgressView state={state} />;
}

/**
 * Khối tiến độ của người có quyền Xem Đơn mà không dùng được route check-in (Story 10.4): không có quyền Soát vé, hoặc
 * quyền đó đã hết vì Sự kiện kết thúc hay bị hủy (AD-14). Số tổng "k/N" đọc từ `GET …/overview` (`checkin`), cùng số với
 * `CheckinEvent`, và tự cập nhật qua stream `…/overview/live` (cùng khóa cache và cùng stream với tab Tổng quan); route
 * đó không trả số theo từng Hạng vé nên khối này chỉ có thẻ tổng (`stat-card` sáng, thanh tone `card`). Tải lần đầu →
 * skeleton; lỗi lần đầu → `StatusBanner` kèm "Thử lại"; `401` → đăng nhập.
 */
export function CheckinOverviewProgress({ orgId, eventId }: { orgId: string; eventId: string }) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const { query, offline } = useLiveResource({
    queryKey: eventOverviewQueryKey(orgId, eventId),
    queryFn: (signal) => fetchEventOverview(orgId, eventId, signal),
    livePath: eventOverviewLiveApiPath(orgId, eventId),
    pollInterval: eventOverviewPollInterval,
  });

  const unauthenticated = hasErrorCode(query.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    queryClient.removeQueries({ queryKey: eventOverviewQueryKey(orgId, eventId) });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, orgId, eventId]);

  const checkin = query.data?.checkin;
  const stale = offline || (query.isError && checkin !== undefined && !handledElsewhere(query.error));

  let state: CheckinProgressState;
  if (checkin) {
    state = {
      kind: 'ready',
      checkedInCount: checkin.checkedInCount,
      validTicketCount: checkin.validTicketCount,
      caption: checkinProgressCaption({ stale, updatedAt: query.dataUpdatedAt }),
    };
  } else if (query.isError && !handledElsewhere(query.error)) {
    state = {
      kind: 'error',
      message: messageOf(query.error),
      retrying: query.isFetching,
      onRetry: () => void query.refetch(),
    };
  } else {
    state = { kind: 'loading' };
  }

  return <CheckinProgressView state={state} source="overview" />;
}
