import { z } from 'zod';

/** Tên queue pg-boss (vai `worker`). Tên chỉ gồm chữ, số, `_`, `-`, `.`, `/` (luật của pg-boss). */
export const JobQueue = {
  /** Dọn rác hết hạn của `identity` (bộ đếm giới hạn, verification, session), chạy định kỳ. */
  IDENTITY_PURGE_EXPIRED: 'identity.purge-expired',
  /**
   * Revalidate ngay trang Sự kiện công khai `/e/{slug}` khi BTC sửa phần tĩnh (`event`, Story 2.11-c). Payload chỉ
   * `{ slug }`; worker gọi `POST {WEB_ORIGIN}/api/revalidate` với tag `publicEventTag(slug)`. Enqueue cùng `tx` của thay
   * đổi. Không có dead-letter: hết lượt retry thì cache tự hết hạn sau 30 giây.
   */
  EVENT_REVALIDATE_PUBLIC_PAGE: 'event.revalidate-public-page',
  /**
   * Email cảnh báo tài khoản nhận tiền mặc định của BTC vừa đổi, gửi Owner (`organizer`, Story 2.13-a).
   * Payload chỉ id và mốc giờ (`{ organizationId, previousAccountId, nextAccountId | null, actorUserId, changedAt }`);
   * worker đọc 4 số cuối và email người nhận lúc gửi. Enqueue cùng `tx` của thay đổi.
   */
  ORGANIZER_NOTIFY_DEFAULT_PAYOUT_CHANGED: 'organizer.notify-default-payout-changed',
  /** Dead-letter của `ORGANIZER_NOTIFY_DEFAULT_PAYOUT_CHANGED`: job hết lượt retry được chép sang đây. */
  ORGANIZER_NOTIFY_DEFAULT_PAYOUT_CHANGED_DEAD_LETTER: 'organizer.notify-default-payout-changed.dead-letter',
  /**
   * Email báo tài khoản nhận tiền của một Sự kiện vừa đổi, gửi Owner (`organizer`). Payload chỉ id, mốc
   * giờ và tên Sự kiện; worker đọc nhãn tài khoản và email người nhận lúc gửi. Enqueue cùng `tx` của thay đổi.
   */
  ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED: 'organizer.notify-event-payout-changed',
  /** Dead-letter của `ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED`: job hết lượt retry được chép sang đây. */
  ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED_DEAD_LETTER: 'organizer.notify-event-payout-changed.dead-letter',
  /**
   * Email tóm tắt thao tác Tài khoản Thành viên (tạo, đặt lại mật khẩu, mở khóa) gửi Owner (`organizer`, Story 11.2,
   * AD-12). Enqueue cùng `tx` của thao tác, gom theo BTC trong `MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS`; payload chỉ id BTC
   * (job con thêm id đợt và người nhận). Không bao giờ có mật khẩu.
   */
  ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED: 'organizer.notify-member-account-changed',
  /** Dead-letter của `ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED`. */
  ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED_DEAD_LETTER: 'organizer.notify-member-account-changed.dead-letter',
  /**
   * Email mời một người vào một Sự kiện (`event-access`, Story 10.2). Payload `SendEventInvitationPayload`: id lời mời và
   * tên BTC lúc mời (`event-access` không đọc được `organizer`); không email, không token. Worker sinh token lúc gửi, ghi
   * hash vào lời mời rồi gửi email. Enqueue cùng `tx` của lệnh mời.
   */
  EVENT_ACCESS_SEND_INVITATION: 'event-access.send-invitation',
  /** Dead-letter của `EVENT_ACCESS_SEND_INVITATION`: job hết lượt retry được chép sang đây. */
  EVENT_ACCESS_SEND_INVITATION_DEAD_LETTER: 'event-access.send-invitation.dead-letter',
  /**
   * Email mời nhận quyền Owner của một BTC (`organizer`, Story 10.5-a). Payload `SendOwnershipTransferInvitationPayload`:
   * chỉ id lời mời; không email, không token. Worker sinh token lúc gửi, ghi hash vào lời mời rồi gửi email. Enqueue cùng
   * `tx` của lệnh mời.
   */
  ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION: 'organizer.send-ownership-transfer-invitation',
  /** Dead-letter của `ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION`: job hết lượt retry được chép sang đây. */
  ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION_DEAD_LETTER: 'organizer.send-ownership-transfer-invitation.dead-letter',
  /**
   * Email báo quyền Owner của BTC vừa chuyển, gửi Owner cũ và Owner mới (`organizer`, Story 10.5-a). Payload
   * `OwnershipTransferredPayload` (chỉ id); job gốc tạo mỗi người một job con, job con gửi một email. Enqueue cùng `tx`
   * của lệnh nhận quyền.
   */
  ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED: 'organizer.notify-ownership-transferred',
  /** Dead-letter của `ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED`: job hết lượt retry được chép sang đây. */
  ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED_DEAD_LETTER: 'organizer.notify-ownership-transferred.dead-letter',
  /**
   * Email báo cho chính Owner đang mời rằng một lời mời chuyển quyền Owner vừa được tạo (`organizer`, Story 10.5-a): tài
   * khoản Owner bị lộ thì Owner thật biết ngay và còn hủy được. Payload `OwnershipTransferStartedPayload` (chỉ id lời
   * mời); email người nhận quyền chỉ hiện dạng đã che trong thư. Enqueue cùng `tx` của lệnh mời.
   */
  ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED: 'organizer.notify-ownership-transfer-started',
  /** Dead-letter của `ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED`: job hết lượt retry được chép sang đây. */
  ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED_DEAD_LETTER: 'organizer.notify-ownership-transfer-started.dead-letter',
  /**
   * Hết hạn Giữ chỗ (`ordering`, AD-4). Payload `{ orderId, linked? }`: (a) Đơn chưa có link thanh toán (Story 3.2,
   * `linked` vắng hoặc `false`) — enqueue bằng chính `tx` tạo Đơn (TX1) với `startAfter = expires_at`; (c) Đơn đã có
   * link (Story 3.4, `linked: true`) — enqueue bằng `tx` gắn link (TX2) với `startAfter = expires_at +
   * PAYMENT_LINK_GRACE_SECONDS`. Đơn không đúng loại hoặc không còn `pending` → bỏ qua; chạy sớm → retry.
   */
  ORDERING_EXPIRE_ORDER: 'ordering.expire-order',
  /** Dead-letter của `ORDERING_EXPIRE_ORDER`: job hết lượt retry được chép sang đây. */
  ORDERING_EXPIRE_ORDER_DEAD_LETTER: 'ordering.expire-order.dead-letter',
  /**
   * Email cho Người mua của một Đơn (`ordering`, Story 3.8), payload `SendBuyerEmailPayload` (`{ kind, orderId }`, không
   * email, tên hay token). `tickets`: email Vé, enqueue trong `markPaid` khi Đơn chuyển `paid` (mọi nguồn); `orphan_sold_out`:
   * tiền về muộn mà Hạng vé đã hết, enqueue ở nhánh `sold_out` của IPN; `order_rejected` (Story 4.4); `event_cancelled`
   * (Story 7.1): job gốc `ORDERING_EVENT_CANCELLED` và nhánh Sự kiện đã hủy của `markPaid`. Enqueue bằng chính `tx` của
   * thay đổi; id job suy cố định từ (`kind`, `orderId`) nên enqueue lặp không tạo job thứ hai trong khi dòng job cũ còn
   * trong bảng của pg-boss (job đã xong bị xóa sau `deleteAfterSeconds` của queue, mặc định 7 ngày; sau đó enqueue lại
   * sẽ tạo job mới).
   */
  ORDERING_SEND_BUYER_EMAIL: 'ordering.send-buyer-email',
  /** Dead-letter của `ORDERING_SEND_BUYER_EMAIL`: job hết lượt retry được chép sang đây. */
  ORDERING_SEND_BUYER_EMAIL_DEAD_LETTER: 'ordering.send-buyer-email.dead-letter',
  /**
   * Email báo Người mua khi Sự kiện đổi giờ hoặc địa điểm (`ordering`, Story 3.10), payload `SendEventChangeEmailPayload`
   * (`{ eventId, version, userId? }`, chỉ id). Lệnh sửa Sự kiện (`flows`) enqueue job gốc (không `userId`) bằng chính `tx`
   * của thay đổi, id cố định theo (`eventId`, `version`). Worker chốt danh sách Người mua lúc chạy job gốc rồi tạo mỗi
   * người một job con (`userId`, id suy từ id job gốc); job con gửi đúng một email với giờ và địa điểm lúc gửi.
   */
  ORDERING_SEND_EVENT_CHANGE_EMAIL: 'ordering.send-event-change-email',
  /** Dead-letter của `ORDERING_SEND_EVENT_CHANGE_EMAIL`: job hết lượt retry được chép sang đây. */
  ORDERING_SEND_EVENT_CHANGE_EMAIL_DEAD_LETTER: 'ordering.send-event-change-email.dead-letter',
  /**
   * Job gốc sau khi hủy Sự kiện (`ordering`, Story 7.1), payload `EventCancelledPayload` (chỉ `{ eventId }`). Lệnh hủy
   * (`flows.cancelEvent`) enqueue bằng chính `tx` hủy, id cố định theo Sự kiện (đã có thì không làm gì). Worker liệt kê
   * mọi Đơn `cancel_reason = 'event_cancelled'` của Sự kiện lúc chạy rồi tạo cho mỗi Đơn một job
   * `INTEGRATION_SHEET_ROW_CHANGED` và, nếu Đơn thuộc diện nhận, một email `event_cancelled` của
   * `ORDERING_SEND_BUYER_EMAIL` (id cố định theo Đơn, nên chạy lại không gửi lặp). Không enqueue từng Đơn trong `tx` hủy
   * để không kéo dài khóa của Sự kiện.
   */
  ORDERING_EVENT_CANCELLED: 'ordering.event-cancelled',
  /** Dead-letter của `ORDERING_EVENT_CANCELLED`: job hết lượt retry (lỗi DB) được chép sang đây. */
  ORDERING_EVENT_CANCELLED_DEAD_LETTER: 'ordering.event-cancelled.dead-letter',
  /**
   * Lưới an toàn hết hạn Đơn (`ordering`, Story 4.6-c, AD-4): job cron mỗi phút, chỉ vai worker lên lịch. Không payload,
   * không retry, không dead-letter: lượt kế làm lại. Mỗi lượt cho hết hạn (bằng chính hàm của `ORDERING_EXPIRE_ORDER`,
   * mỗi Đơn một transaction) tối đa 200 Đơn `pending` đã quá mốc hết hạn của loại mình (chưa có link: `expires_at`; có
   * link: `expires_at + PAYMENT_LINK_GRACE_SECONDS`) thêm 120 giây mà job hoãn bỏ sót, báo kênh cảnh báo vận hành
   * (`pending_order_overdue`, mỗi mã Đơn một lần), rồi xóa bộ đếm tạo Đơn cũ hơn `ORDER_RATE_LIMITS.windowSeconds`.
   */
  ORDERING_SAFETY_SWEEP: 'ordering.safety-sweep',
  /**
   * Đối chiếu tồn kho (`ordering`, Story 4.6-c, AD-2): job cron mỗi 10 phút, chỉ vai worker lên lịch. Không payload,
   * không retry, không dead-letter: lượt kế làm lại. Trong một snapshot, so `held` của từng Hạng vé với tổng Vé của Đơn
   * `pending`, `sold` với số Vé đã phát (mọi trạng thái); lệch thì log `error` và báo kênh cảnh báo vận hành
   * (`inventory_drift`), không bao giờ tự sửa tồn kho.
   */
  ORDERING_INVENTORY_CHECK: 'ordering.inventory-check',
  /**
   * Đối soát bù (`payment`, Story 4.1, FR-20, AD-8): tra trạng thái đơn Gateway của một Đơn theo `orderId` (mã Đơn) bằng
   * credential chụp ở `orders.payout_account_id`, rồi đưa kết quả vào cùng đường xử lý IPN (nguồn `reconciliation`).
   * Payload `{ orderId, failures }` (id Đơn, số lần tra lỗi liên tiếp; không credential, không PII). TX2 gắn link enqueue
   * job đầu bằng chính `tx` (queue khai báo ở `ordering` để TX2 enqueue mà không import `payment`); mỗi job xong enqueue
   * mốc kế hoặc dừng. Id job cố định theo (Đơn, mốc, số lần lỗi).
   */
  PAYMENT_RECONCILE_ORDER: 'payment.reconcile-order',
  /** Dead-letter của `PAYMENT_RECONCILE_ORDER`: job hết lượt retry (lỗi DB) được chép sang đây. */
  PAYMENT_RECONCILE_ORDER_DEAD_LETTER: 'payment.reconcile-order.dead-letter',
  /**
   * Dò dịch vụ thanh toán của các BTC đang `suspended` (`organizer`, Story 4.2, AD-32): job cron mỗi
   * `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES` phút, chỉ vai worker lên lịch. Không payload; tuần tự qua các BTC
   * `suspended`. Không dead-letter: lần lỗi được lần chạy kế tiếp làm lại.
   */
  ORGANIZER_PROBE_PAYMENT_SERVICE: 'organizer.probe-payment-service',
  /**
   * Dịch vụ thanh toán của một BTC vừa mở lại (Story 4.2, AD-32): `organizer` enqueue bằng chính `tx` tắt cờ (mọi đường:
   * dò, "Kiểm tra lại", Quản trị Tingee, lưu key mới); `payment` nhận job và enqueue job tra của Đối soát bù
   * (`PAYMENT_RECONCILE_ORDER`) tại đồng hồ DB cho mọi Đơn còn mở của BTC. Payload `PaymentServiceResumedPayload` (chỉ id).
   */
  PAYMENT_SERVICE_RESUMED: 'payment.service-resumed',
  /** Dead-letter của `PAYMENT_SERVICE_RESUMED`: job hết lượt retry (lỗi DB) được chép sang đây. */
  PAYMENT_SERVICE_RESUMED_DEAD_LETTER: 'payment.service-resumed.dead-letter',
  /**
   * Dò Token của các BTC có ngưỡng cảnh báo (`organizer`, Story 4.5-b): job cron `TOKEN_ALERT_SCAN_CRON` (mỗi giờ), chỉ
   * vai worker lên lịch. Không payload, không retry, không dead-letter (lần chạy kế làm lại); tuần tự qua các BTC có
   * ngưỡng và dịch vụ thanh toán `active`, mỗi BTC đọc Token như `GET …/token` rồi đánh giá ngưỡng.
   */
  TOKEN_ALERT_SCAN: 'organizer.token-alert-scan',
  /**
   * Email cảnh báo Token dưới ngưỡng gửi Owner (`organizer`, Story 4.5-b), payload `TokenAlertEmailPayload` (id BTC và
   * mốc vượt ngưỡng; không số dư). Lần đánh giá vừa đặt `token_below_threshold_since` enqueue bằng chính `tx` đó, id
   * job cố định theo (BTC, mốc). Handler bỏ qua khi mốc hiện tại của BTC khác payload (đã về trên ngưỡng, Owner tắt
   * cảnh báo, hay đã vượt lần mới).
   */
  TOKEN_ALERT_EMAIL: 'organizer.token-alert-email',
  /** Dead-letter của `TOKEN_ALERT_EMAIL`: job hết lượt retry được chép sang đây. */
  TOKEN_ALERT_EMAIL_DEAD_LETTER: 'organizer.token-alert-email.dead-letter',
  /**
   * Email cảnh báo vận hành gửi đội vận hành (`platform/alerts`, Story 4.6-b). `raise` enqueue bằng chính `tx` ghi dấu
   * chống lặp, chỉ khi có subject mới. Payload: loại, số subject mới, tối đa 20 subject mới và chi tiết (id, mã, tên
   * queue, số đếm, lý do; không PII, secret, chữ ký hay token). Worker gửi tới `OPS_ALERT_EMAILS`; gửi lỗi thì retry.
   */
  OPS_ALERT: 'platform.ops-alert',
  /**
   * Dead-letter của `OPS_ALERT`: job hết lượt retry được chép sang đây. Job quét cảnh báo chỉ log `error` cho queue
   * này, không gửi email (kênh không tự báo lỗi của chính nó qua chính nó).
   */
  OPS_ALERT_DEAD_LETTER: 'platform.ops-alert.dead-letter',
  /**
   * Quét cảnh báo vận hành (`platform/alerts`, Story 4.6-b): job cron mỗi phút, chỉ vai worker lên lịch, chạy các luật đã
   * đăng ký (hàng đợi pg-boss ùn, job vào dead-letter; luật nghiệp vụ của mô-đun về sau). Không payload, không retry,
   * không dead-letter: lần chạy kế làm lại.
   */
  OPS_ALERT_SCAN: 'platform.ops-alert-scan',
  /**
   * Dọn bộ đếm tra tay (`checkin`, Story 5.5): job cron mỗi 10 phút, chỉ vai worker lên lịch. Không payload, không retry,
   * không dead-letter: lượt kế làm lại. Xóa lượt tra cũ hơn `CHECKIN_LOOKUP_RATE_LIMITS.windowSeconds` (đồng hồ DB).
   */
  CHECKIN_PURGE_LOOKUP_ATTEMPTS: 'checkin.purge-lookup-attempts',
  /**
   * Lần đẩy đầu của một kết nối Google Sheets (`integration`, Story 6.4, AD-23): tạo spreadsheet mới trong Drive của người
   * cấp, ghi hàng tiêu đề và mọi Đơn hiện có, rồi chuyển kết nối sang `active`. Payload `SheetInitialSyncPayload` (chỉ id
   * kết nối; không token). Callback OAuth enqueue bằng chính `tx` tạo kết nối, id job cố định theo kết nối. Google lỗi
   * tạm thời → retry có backoff; mất quyền → `auth_revoked`, không retry.
   */
  INTEGRATION_SHEET_INITIAL_SYNC: 'integration.sheet-initial-sync',
  /** Dead-letter của `INTEGRATION_SHEET_INITIAL_SYNC`: job hết lượt retry được chép sang đây. */
  INTEGRATION_SHEET_INITIAL_SYNC_DEAD_LETTER: 'integration.sheet-initial-sync.dead-letter',
  /**
   * Một Đơn vừa đổi trên Sheet (Story 6.5, AD-23): Đơn chuyển `paid`, `review`, `cancelled`, `refunded`, hoặc một Vé của
   * Đơn được check-in. Payload `SheetRowChangedPayload` (chỉ id Sự kiện và id Đơn). `ordering` và `ticketing` enqueue
   * bằng chính `tx` của lệnh đổi trạng thái (queue khai báo ở `ticketing`, producer thấp nhất, nên không ai import
   * `integration`). Handler của `integration` chỉ đánh dấu dòng bẩn của kết nối rồi hẹn flush; Sự kiện chưa kết nối thì
   * không làm gì.
   */
  INTEGRATION_SHEET_ROW_CHANGED: 'integration.sheet_row_changed',
  /** Dead-letter của `INTEGRATION_SHEET_ROW_CHANGED`: job hết lượt retry (lỗi DB) được chép sang đây. */
  INTEGRATION_SHEET_ROW_CHANGED_DEAD_LETTER: 'integration.sheet_row_changed.dead-letter',
  /**
   * Flush dòng bẩn của một kết nối Google Sheets lên Sheet (Story 6.5, AD-23). Payload `SheetFlushPayload` (chỉ id kết
   * nối). Hẹn bằng debounce theo kết nối (`singletonKey` = id kết nối, cửa sổ 45 giây) và policy `singleton` (không bao
   * giờ hai lượt của cùng kết nối chạy song song). Google lỗi tạm thời → retry có backoff, dòng bẩn giữ nguyên.
   */
  INTEGRATION_SHEET_FLUSH: 'integration.sheet-flush',
  /** Dead-letter của `INTEGRATION_SHEET_FLUSH`: job hết lượt retry được chép sang đây. */
  INTEGRATION_SHEET_FLUSH_DEAD_LETTER: 'integration.sheet-flush.dead-letter',
  /**
   * Email báo Tickee mất quyền ghi Google Sheet của một Sự kiện (`integration`, Story 6.6), payload
   * `SheetsAuthRevokedEmailPayload` (id kết nối và lúc mất quyền; không token, không email). Lệnh chuyển kết nối sang
   * `auth_revoked` (lỗi Google ở lần đẩy đầu/flush, hay xóa người cấp khỏi BTC) enqueue job gốc bằng chính `tx` đó, id
   * cố định theo (kết nối, `auth_revoked_at`). Worker chốt người nhận lúc chạy job gốc (Owner) rồi tạo mỗi
   * người một job con (`recipientUserId`, id suy từ id job gốc); job con gửi đúng một email. Kết nối không còn, hay không
   * còn `auth_revoked` với đúng mốc đó (đã kết nối lại, đã ngắt) → bỏ qua.
   */
  INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL: 'integration.sheets-auth-revoked-email',
  /** Dead-letter của `INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL`: job hết lượt retry được chép sang đây. */
  INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL_DEAD_LETTER: 'integration.sheets-auth-revoked-email.dead-letter',
  /**
   * Job chạy một lần (Story 11.1, AD-23, AD-30): Google Sheets chỉ Owner kết nối (`sheets.manage`), nên mọi kết nối chưa
   * `auth_revoked` do người không phải Owner hiện tại của BTC cấp chuyển `auth_revoked` (`grantor_removed`), refresh token
   * bị xóa trắng trong cùng UPDATE (không xóa dòng). Worker enqueue lúc khởi động với `singletonKey` cố định; chạy lại vô
   * hại. Payload rỗng.
   */
  INTEGRATION_REVOKE_NON_OWNER_SHEET_GRANTS: 'integration.revoke-non-owner-sheet-grants',
} as const;
export type JobQueue = (typeof JobQueue)[keyof typeof JobQueue];

/** Loại email cho Người mua của job `ordering.send-buyer-email`. */
export const BuyerEmailKind = {
  /** Email Vé: mỗi Vé một link chia sẻ, kèm link về Trang Đơn. */
  TICKETS: 'tickets',
  /** Tiền về muộn cho Đơn đã hết hạn mà Hạng vé đã hết (mục `orphan` lý do `sold_out`): BTC sẽ liên hệ hoàn tiền. */
  ORPHAN_SOLD_OUT: 'orphan_sold_out',
  /**
   * BTC "Từ chối" khoản tiền của Đơn trên mục Cần xử lý (Story 4.4, Đơn `review` → `cancelled` `rejected`): BTC đã hủy
   * Đơn, liên hệ BTC để được hoàn tiền.
   */
  ORDER_REJECTED: 'order_rejected',
  /**
   * Sự kiện đã hủy (Story 7.1, Đơn `cancel_reason` `event_cancelled`), cho Đơn từng có Vé (kể cả Đơn 0đ) hoặc có tiền về:
   * tên Sự kiện, mã Đơn, kênh liên hệ BTC; Đơn có `paid_amount` > 0 thêm số tiền đã trả và "BTC sẽ liên hệ hoàn tiền";
   * Đơn có tiền về mà không có `paid_amount` chỉ thêm "BTC sẽ liên hệ hoàn tiền"; Đơn 0đ chỉ báo Vé không còn hiệu lực.
   * Không có link Vé hay Mã QR vé.
   */
  EVENT_CANCELLED: 'event_cancelled',
} as const;
export type BuyerEmailKind = (typeof BuyerEmailKind)[keyof typeof BuyerEmailKind];
export const buyerEmailKindSchema = z.enum(BuyerEmailKind);

/** Payload của job `ordering.send-buyer-email`: chỉ loại email và id Đơn (không PII, không token). */
export const SendBuyerEmailPayload = z.object({ kind: buyerEmailKindSchema, orderId: z.uuid() });
export type SendBuyerEmailPayload = z.infer<typeof SendBuyerEmailPayload>;

/** Payload của job `ordering.send-event-change-email` (Story 3.10): chỉ id và phiên bản, không email hay tên. */
export const SendEventChangeEmailPayload = z.object({
  eventId: z.uuid(),
  /** `events.time_venue_version` ngay sau lệnh sửa: mỗi lệnh đổi giờ/địa điểm là một phiên bản, một lượt email. */
  version: z.number().int().positive(),
  /** Có: job con, gửi đúng một email cho Người mua này. Thiếu: job gốc, tạo job con cho mọi Người mua. */
  userId: z.uuid().optional(),
});
export type SendEventChangeEmailPayload = z.infer<typeof SendEventChangeEmailPayload>;

/** Payload của job gốc `ordering.event-cancelled` (Story 7.1): chỉ id Sự kiện vừa hủy, không PII. */
export const EventCancelledPayload = z.object({ eventId: z.uuid() });
export type EventCancelledPayload = z.infer<typeof EventCancelledPayload>;

/** Payload của job `payment.service-resumed` (Story 4.2): chỉ id BTC vừa được mở lại dịch vụ thanh toán. */
export const PaymentServiceResumedPayload = z.object({ organizationId: z.uuid() });
export type PaymentServiceResumedPayload = z.infer<typeof PaymentServiceResumedPayload>;

/**
 * Payload của job `organizer.token-alert-email` (Story 4.5-b): id BTC và lần vượt ngưỡng (`token_below_threshold_since`,
 * ISO) — cũng là khóa chống gửi lặp của danh mục thông báo. Không số dư, hạn mức hay Token khả dụng.
 */
export const TokenAlertEmailPayload = z.object({
  organizationId: z.uuid(),
  belowThresholdSince: z.iso.datetime(),
});
export type TokenAlertEmailPayload = z.infer<typeof TokenAlertEmailPayload>;

/** Payload của job `integration.sheet-initial-sync` (Story 6.4): chỉ id kết nối Google Sheets, không token, không PII. */
export const SheetInitialSyncPayload = z.object({ connectionId: z.uuid() });
export type SheetInitialSyncPayload = z.infer<typeof SheetInitialSyncPayload>;

/** Payload của job `integration.sheet_row_changed` (Story 6.5): chỉ id Sự kiện và id Đơn, không PII. */
export const SheetRowChangedPayload = z.object({ eventId: z.uuid(), orderId: z.uuid() });
export type SheetRowChangedPayload = z.infer<typeof SheetRowChangedPayload>;

/** Payload của job `integration.sheet-flush` (Story 6.5): chỉ id kết nối Google Sheets, không token, không PII. */
export const SheetFlushPayload = z.object({ connectionId: z.uuid() });
export type SheetFlushPayload = z.infer<typeof SheetFlushPayload>;

/**
 * Payload của job `integration.sheets-auth-revoked-email` (Story 6.6): id kết nối và lúc mất quyền
 * (`auth_revoked_at`, ISO) — cũng là khóa chống gửi lặp của danh mục thông báo. Không token, không email hay SĐT.
 */
export const SheetsAuthRevokedEmailPayload = z.object({
  connectionId: z.uuid(),
  authRevokedAt: z.iso.datetime(),
  /** Có: job con, gửi đúng một email cho người này. Thiếu: job gốc, tính người nhận rồi tạo job con. */
  recipientUserId: z.uuid().optional(),
});
export type SheetsAuthRevokedEmailPayload = z.infer<typeof SheetsAuthRevokedEmailPayload>;

/**
 * Payload của job `event-access.send-invitation` (Story 10.2): id lời mời và tên BTC lúc mời. Không email, không token:
 * email người nhận đọc từ dòng lời mời lúc gửi, token sinh trong worker.
 */
export const SendEventInvitationPayload = z.object({
  invitationId: z.uuid(),
  organizationName: z.string().min(1),
});
export type SendEventInvitationPayload = z.infer<typeof SendEventInvitationPayload>;

/**
 * Payload của job `organizer.send-ownership-transfer-invitation` (Story 10.5-a): chỉ id lời mời. Không email, không
 * token: email người nhận và tên BTC đọc lúc gửi, token sinh trong worker.
 */
export const SendOwnershipTransferInvitationPayload = z.object({ transferId: z.uuid() });
export type SendOwnershipTransferInvitationPayload = z.infer<typeof SendOwnershipTransferInvitationPayload>;

/**
 * Payload của job `organizer.notify-ownership-transferred` (Story 10.5-a): chỉ id, không PII (tên và email đọc lúc gửi).
 */
export const OwnershipTransferredPayload = z.object({
  organizationId: z.uuid(),
  previousOwnerUserId: z.uuid(),
  newOwnerUserId: z.uuid(),
  /** Có: job con, gửi đúng một email cho người này. Thiếu: job gốc, tạo job con cho Owner cũ và Owner mới. */
  recipientUserId: z.uuid().optional(),
});
export type OwnershipTransferredPayload = z.infer<typeof OwnershipTransferredPayload>;

/**
 * Payload của job `organizer.notify-ownership-transfer-started` (Story 10.5-a): chỉ id lời mời. Không email, không token:
 * người mời, email người nhận (che lúc dựng thư), hạn và tên BTC đọc lúc gửi.
 */
export const OwnershipTransferStartedPayload = z.object({ transferId: z.uuid() });
export type OwnershipTransferStartedPayload = z.infer<typeof OwnershipTransferStartedPayload>;
