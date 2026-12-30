'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  organizationLiveApiPath,
  PAYMENT_SERVICE_NOTICE_CODES,
  STATUS_BANNER_LIMIT,
  StatusNoticeCode,
  type StatusNotice,
} from '@tickee/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { eventDetailsQueryPrefix, eventsQueryKey } from '@/lib/event/api';
import { refreshEventSaleStatus } from '@/lib/event/sale-status';
import { googleSheetsQueryPrefix } from '@/lib/integration/google-sheets';
import { payoutAccountQueryKey } from '@/lib/organizer/api';
import { useLiveResource } from '@/lib/realtime/use-live-resource';
import {
  fetchStatusNotices,
  reviewQueueQueryPrefix,
  STATUS_NOTICES_POLL_MS,
  statusNoticesQueryKey,
} from '@/lib/reporting/api';
import { GOOGLE_SHEETS_SECTION_VISIBLE } from '@/lib/integration/google-sheets';
import {
  isStatusNoticeDismissed,
  saveStatusNoticeDismissed,
  statusNoticeContent,
  statusNoticeDismissKey,
  statusNoticeLinkFor,
} from '@/lib/reporting/status-notices';

import { useCurrentOrganization } from './current-organization';
import { StatusBanner } from './status-banner';
import { TingeeLink } from './tingee-link';

/**
 * Mã notice làm Hạng vé có phí "Tạm ngừng bán" (`paidOk` của `sellability`): năm mã dịch vụ thanh toán và chưa
 * liên kết tài khoản nhận tiền. Polling thấy tập mã này đổi thì tải lại khối "Dịch vụ thanh toán"
 * và nhãn trạng thái bán (Story 4.2-c).
 */
const PAID_SALES_CODES: ReadonlySet<StatusNoticeCode> = new Set([
  ...Object.values(PAYMENT_SERVICE_NOTICE_CODES),
  StatusNoticeCode.PAYOUT_ACCOUNT_NOT_LINKED,
]);
/**
 * Mã notice khóa (Story 7.4-b): Sự kiện đang mở trên trang (`EventDetail.lock`, `organizationLocked`) và danh sách Sự
 * kiện phải theo kịp khi các mã này xuất hiện hay mất.
 */
const LOCK_CODES: ReadonlySet<StatusNoticeCode> = new Set([
  StatusNoticeCode.ORGANIZATION_LOCKED,
  StatusNoticeCode.EVENT_LOCKED,
]);
const pollInterval = () => STATUS_NOTICES_POLL_MS;

/** Khóa so sánh của các notice có mã trong `codes` (theo `code`, Sự kiện, `version`); `undefined` khi chưa tải. */
const noticeSetKey = (orgId: string, notices: StatusNotice[] | undefined, codes: ReadonlySet<StatusNoticeCode>) =>
  notices
    ?.filter((n) => codes.has(n.code))
    .map((n) => statusNoticeDismissKey(orgId, n))
    .join('|');

/**
 * Gọi `onChange` khi `key` đổi so với lần trước (bỏ lần có dữ liệu đầu tiên) trong lúc chưa có SSE: polling không có
 * `onSignal`, nên tài nguyên khác theo kịp banner qua đây.
 */
function useNoticeSetChange(key: string | undefined, connected: boolean, onChange: () => void) {
  const last = useRef(key);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (key === undefined) return;
    const previous = last.current;
    last.current = key;
    if (!connected && previous !== undefined && previous !== key) onChangeRef.current();
  }, [key, connected]);
}

function NoticeBanner({ notice, onDismiss }: { notice: StatusNotice; onDismiss: (notice: StatusNotice) => void }) {
  const organization = useCurrentOrganization();
  const content = statusNoticeContent(notice.code, organization.viewer, notice.data);
  const link = content.action ? statusNoticeLinkFor(content.action, notice, organization) : null;
  return (
    <StatusBanner
      tone={notice.severity}
      title={content.title}
      description={content.description}
      action={
        link ? (
          <Button asChild variant="link" size="sm">
            {link.external ? (
              <TingeeLink href={link.href}>{link.label}</TingeeLink>
            ) : (
              <Link href={link.href}>{link.label}</Link>
            )}
          </Button>
        ) : undefined
      }
      onDismiss={notice.dismissible ? () => onDismiss(notice) : undefined}
    />
  );
}

/**
 * Dải `status-banner` đầu vùng nội dung dashboard một BTC (UX-DR8, AD-34): dữ liệu từ `GET /v1/orgs/:orgId/notices`
 * (đã lọc theo quyền và sắp theo ưu tiên ở api), web chỉ ánh xạ `code` (+ người xem) sang nội dung và nút (link trong
 * app, hoặc liên kết ngoài mở tab mới). Thành viên Sự kiện (Story 10.5) thấy ba nhóm banner cấp BTC đang chặn việc bằng
 * câu "Nhờ Owner…", không nút; "Kết nối lại" chỉ có khi họ có khối `sheets` của Sự kiện đó. Hiện tối đa `STATUS_BANNER_LIMIT` banner, còn lại gộp "+N thông báo" mở `Sheet`.
 * Banner `dismissible` đóng được và ẩn theo BTC + `code` + `version` tới hết phiên trình duyệt. Thay đổi được đọc qua
 * `aria-live="polite"` (vùng luôn có trong DOM). Lỗi tải thì không hiện gì: 401 và bị xóa khỏi BTC do khung
 * dashboard / `Providers` xử lý. Nội dung có thể đọc `notice.data` (vd. tên Sự kiện của banner mất quyền Google Sheets,
 * nút "Kết nối lại" tới tab Cài đặt của Sự kiện đó, Story 6.6).
 *
 * Tự cập nhật (Story 4.2-b, AD-17): `useLiveResource` + stream cấp BTC `GET /v1/orgs/:orgId/live`; mỗi tín hiệu
 * (`org_status_changed`, `org_review_items_changed`, `resync`) tải lại `notices`, tổng quan Tài khoản nhận tiền (khối
 * "Dịch vụ thanh toán", chỉ khi trang đó đang mở), trạng thái bán của Sự kiện (badge "Tạm ngừng bán" ở trang chủ BTC và
 * tab Tổng quan, Story 4.2-c), số mục, hàng, chi tiết Cần xử lý (badge ở sidebar và tab bar, trang Cần xử lý; Story
 * 4.3), mục Google Sheets ở tab Cài đặt Sự kiện (Story 6.6), và Sự kiện đang mở cùng danh sách Sự kiện (khóa/mở khóa,
 * Story 7.4-b: trang Sự kiện chuyển chỉ đọc mà không tải lại trang). Đây là EventSource cấp BTC duy nhất của khung: nơi
 * khác không mở stream thứ hai mà đọc `onConnectedChange` (qua `OrganizationLiveProvider`) để chỉ polling khi chưa có
 * stream. Không có SSE thì polling `notices` 10 giây; banner về điều kiện bán Vé có phí (dịch vụ thanh toán, Closed
 * Beta, tài khoản nhận tiền) đổi giữa hai lần polling thì hai tài nguyên kia cũng tải lại; notice khóa
 * (`ORGANIZATION_LOCKED`, `EVENT_LOCKED`) xuất hiện hay mất thì Sự kiện, danh sách Sự kiện và trạng thái bán tải lại.
 */
export function StatusBannerStack({
  orgId,
  onConnectedChange,
}: {
  orgId: string;
  /** Stream cấp BTC vừa kết nối hoặc mất kết nối. */
  onConnectedChange?: (connected: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const refreshPaymentServiceViews = () => {
    void queryClient.invalidateQueries({ queryKey: payoutAccountQueryKey(orgId), exact: true });
    void refreshEventSaleStatus(queryClient, orgId);
  };
  /** Story 7.4-b: khóa/mở khóa đổi `EventDetail` (`lock`, `organizationLocked`) của mọi Sự kiện đang có trong cache. */
  const reloadEvents = () => {
    void queryClient.invalidateQueries({ queryKey: eventDetailsQueryPrefix(orgId) });
    void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
  };
  const refreshOnSignal = () => {
    refreshPaymentServiceViews();
    reloadEvents();
    // Tín hiệu là lời nhắc chung (stream không nói topic nào): badge, hàng và chi tiết Cần xử lý cùng tải lại.
    void queryClient.invalidateQueries({ queryKey: reviewQueueQueryPrefix(orgId) });
    // Story 6.6: kết nối Google Sheets vừa mất quyền, được kết nối lại hay bị ngắt ở nơi khác → mục Google Sheets ở tab Cài
    // đặt (nếu đang mở) theo kịp banner.
    void queryClient.invalidateQueries({ queryKey: googleSheetsQueryPrefix(orgId) });
  };
  const { query: notices, connected } = useLiveResource({
    queryKey: statusNoticesQueryKey(orgId),
    queryFn: (signal) => fetchStatusNotices(orgId, signal),
    livePath: organizationLiveApiPath(orgId),
    pollInterval,
    onSignal: refreshOnSignal,
  });
  const onConnectedChangeRef = useRef(onConnectedChange);
  onConnectedChangeRef.current = onConnectedChange;
  useEffect(() => {
    onConnectedChangeRef.current?.(connected);
  }, [connected]);

  // Polling (không có SSE nên không có `onSignal`): khối "Dịch vụ thanh toán" và badge trạng thái bán theo kịp banner khi
  // điều kiện bán Vé có phí đổi; Sự kiện đang mở theo kịp khi notice khóa xuất hiện hay mất (Story 7.4-b).
  useNoticeSetChange(noticeSetKey(orgId, notices.data, PAID_SALES_CODES), connected, refreshPaymentServiceViews);
  useNoticeSetChange(noticeSetKey(orgId, notices.data, LOCK_CODES), connected, () => {
    reloadEvents();
    void refreshEventSaleStatus(queryClient, orgId);
  });
  /** Đã đóng ở lần render này của trang (sessionStorage giữ cho lần tải sau). */
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [sheetOpen, setSheetOpen] = useState(false);

  const visible = (notices.data ?? []).filter(
    (n) =>
      // Mục Google Sheets đang tạm ẩn: banner "Mất quyền ghi Google Sheets" dẫn về mục đó nên ẩn theo.
      (GOOGLE_SHEETS_SECTION_VISIBLE || n.code !== StatusNoticeCode.SHEETS_AUTH_REVOKED) &&
      !(n.dismissible && (dismissed.has(statusNoticeDismissKey(orgId, n)) || isStatusNoticeDismissed(orgId, n))),
  );
  const shown = visible.slice(0, STATUS_BANNER_LIMIT);
  const rest = visible.slice(STATUS_BANNER_LIMIT);
  // Đóng hết thông báo trong Sheet thì Sheet cũng đóng (chỉnh state lúc render, không cần effect).
  if (sheetOpen && rest.length === 0) setSheetOpen(false);

  const dismiss = (notice: StatusNotice) => {
    saveStatusNoticeDismissed(orgId, notice);
    setDismissed((prev) => new Set(prev).add(statusNoticeDismissKey(orgId, notice)));
  };

  return (
    <div
      aria-live="polite"
      data-slot="status-banner-stack"
      className="flex flex-col gap-2 [&:not(:empty)]:pt-2 [&:not(:empty)]:pb-4"
    >
      {shown.map((notice) => (
        <NoticeBanner key={statusNoticeDismissKey(orgId, notice)} notice={notice} onDismiss={dismiss} />
      ))}
      {rest.length > 0 ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="secondary" size="sm" className="self-start">
              +{rest.length} thông báo
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" data-slot="status-banner-sheet">
            <SheetHeader>
              <SheetTitle>Thông báo khác</SheetTitle>
              <SheetDescription>{`${rest.length} thông báo khác của BTC.`}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-2">
              {rest.map((notice) => (
                <NoticeBanner key={statusNoticeDismissKey(orgId, notice)} notice={notice} onDismiss={dismiss} />
              ))}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
