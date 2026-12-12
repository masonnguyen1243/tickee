import { and, asc, eq, inArray } from 'drizzle-orm';
import type { DbExecutor, Tx } from '../db/index.js';
import { auditEvents } from './schema.js';

/** Hành động audit: `<đối tượng>.<động từ>`. Story sau thêm vào union này. */
export type AuditAction =
  | 'organization.created'
  /** Owner đổi SĐT liên hệ của BTC (`changedFields: ['contact_phone']`, không bao giờ ghi số). */
  | 'organization.contact_phone_changed'
  /**
   * BTC vào trạng thái `conflict` (actor: hệ thống; `changedFields: ['tingee_merchant_state']`): nhà cung cấp trả về một
   * tài khoản nhận tiền có sẵn thay vì tạo mới, hoặc không xác minh được. Không ghi số điện thoại hay id.
   */
  | 'organization.merchant_conflict'
  /** Quản trị duyệt tài khoản nhận tiền của BTC `conflict` → `ready` (actor: Quản trị; `changedFields: ['tingee_merchant_state']`). */
  | 'organization.merchant_accepted'
  /** Mô hình cũ (đã gỡ ở Story 10.1), giữ để đọc nhật ký đã ghi: Owner mời một email vào BTC (đối tượng: lời mời; không ghi email). */
  | 'member.invited'
  /** Mô hình cũ, giữ để đọc nhật ký đã ghi: lời mời vào BTC còn treo bị thu hồi (Owner bấm "Thu hồi" hoặc mời lại cùng email). */
  | 'member.invitation_revoked'
  /** Mô hình cũ, giữ để đọc nhật ký đã ghi: người được mời nhận lời mời và thành thành viên cấp BTC (đối tượng: tài khoản). */
  | 'member.joined'
  /** Mô hình cũ, giữ để đọc nhật ký đã ghi: Owner xóa một thành viên cấp BTC (đối tượng: tài khoản bị xóa). */
  | 'member.removed'
  /**
   * Quyền Owner của BTC chuyển sang tài khoản khác (Story 10.5-a): người được mời nhận lời mời chuyển quyền; Owner cũ
   * không còn dòng nào ở BTC (đối tượng: tài khoản Owner mới; actor: chính Owner mới, người bấm "Nhận quyền Owner";
   * `changedFields: ['role']`). Người mời (Owner cũ) nằm ở dòng `ownership_transfer.invited` của lời mời. Dòng cũ của
   * Story 2.14 (chuyển cho một thành viên cấp BTC của mô hình cũ; actor: Owner cũ) cũng mang action này.
   */
  | 'member.ownership_transferred'
  /**
   * Owner mời một email nhận quyền Owner của BTC (Story 10.5-a; đối tượng: `{ type: 'ownership_transfer', id }`). Không
   * ghi email (kể cả dạng đã che), token hay hash: email nằm ở dòng lời mời.
   */
  | 'ownership_transfer.invited'
  /**
   * Lời mời chuyển quyền Owner đang chờ bị thu hồi (Story 10.5-a; đối tượng: `{ type: 'ownership_transfer', id }`): Owner
   * bấm "Hủy", hoặc mời lại (cùng transaction với `ownership_transfer.invited` của lời mời mới).
   */
  | 'ownership_transfer.cancelled'
  /**
   * Owner bấm "Gửi lại" cho lời mời chuyển quyền Owner đang chờ mà email chưa gửi được (Story 10.5-c; đối tượng:
   * `{ type: 'ownership_transfer', id }`): xếp lại job gửi email, lời mời không đổi.
   */
  | 'ownership_transfer.email_resent'
  /** CLI cấp cờ Quản trị Tingee (actor: tài khoản `--by`; đối tượng: tài khoản được cấp; không thuộc BTC nào). */
  | 'platform_admin.granted'
  /** CLI thu cờ Quản trị Tingee (actor: tài khoản `--by`; đối tượng: tài khoản bị thu). */
  | 'platform_admin.revoked'
  /**
   * CLI `account:reset-password` đặt mật khẩu tạm cho một tài khoản và hủy mọi session (actor: tài khoản `--by`; đối
   * tượng: tài khoản được đặt lại; `changedFields: ['password']`, không bao giờ ghi mật khẩu).
   */
  | 'account.password_reset'
  /**
   * Owner đổi số đăng nhập của chính mình (qua đổi SĐT liên hệ của BTC duy nhất, đã xác nhận lại bằng mật khẩu; actor và đối
   * tượng: tài khoản đó; `changedFields: ['phone']`, không bao giờ ghi số). Mọi session khác của tài khoản bị hủy cùng
   * transaction. Không thuộc BTC nào (`organizationId: null`, như `account.password_reset`).
   */
  | 'account.login_phone_changed'
  /** Quản trị Tingee đọc dữ liệu nhiều BTC qua `platformAdminScope` (một dòng mỗi request đọc). */
  | 'platform_admin.read'
  /**
   * Quản trị Tingee requeue một job dead-letter của pg-boss về queue gốc (Story 4.6-d, AD-12; không thuộc BTC nào):
   * pg-boss tạo job mới cùng payload ở queue gốc (lượt thử tính lại từ 0) và xóa dòng dead-letter, cùng transaction với
   * dòng audit này. Đối tượng: `{ type: 'dead_letter_job', id: '<queue dead-letter>:<id job dead-letter>' }`. Không ghi
   * payload hay lý do lỗi.
   */
  | 'dead_letter_job.requeued'
  /**
   * Dịch vụ thanh toán của BTC bị ngắt (Story 4.2, AD-32; actor: hệ thống): `create-link` bằng key hiện hành bị Tingee
   * từ chối vì hết Token, merchant bị khóa, key không còn dùng được, key chưa được cấp quyền "Cổng thanh toán", hoặc VA
   * của tài khoản mặc định chưa dùng được với Cổng thanh toán (Story 4.2-d). Đối tượng: lý do (`{ type:
   * 'payment_service_reason', id: 'token' | 'tingee_disabled' | 'credential_invalid' | 'gateway_permission_missing' |
   * 'payout_account_not_allowed' }`; BTC ở `organization_id`).
   */
  | 'organization.payment_service_suspended'
  /**
   * BTC đang bị ngắt và Tingee báo lý do khác ở một lần dò (actor: Owner khi bấm "Kiểm tra lại", `null` với job dò).
   * Đối tượng: lý do mới (như `organization.payment_service_suspended`); mốc bắt đầu ngắt giữ nguyên.
   */
  | 'organization.payment_service_reason_changed'
  /**
   * Dịch vụ thanh toán của BTC mở lại (Story 4.2). Đối tượng: đường mở lại (`{ type: 'payment_service_resume', id:
   * 'probe' | 'owner_check' | 'platform_admin' | 'new_key' | 'default_changed' }`; BTC ở `organization_id`); actor:
   * Owner bấm "Kiểm tra lại", lưu key mới hoặc đổi/hủy tài khoản nhận tiền mặc định (`default_changed`, Story 4.2-d),
   * Quản trị Tingee mở lại, `null` với job dò.
   */
  | 'organization.payment_service_resumed'
  /**
   * Owner đặt, đổi hoặc tắt ngưỡng cảnh báo Token (Story 4.5-b; actor: Owner; đối tượng: `{ type: 'organization', id }`).
   * `changedFields`: `['token_alert_threshold']`, thêm `token_below_threshold_since` khi tắt cảnh báo xóa mốc dưới
   * ngưỡng. Không ghi ngưỡng hay số Token.
   */
  | 'organization.token_alert_threshold_update'
  /**
   * Owner kết nối API key Tingee của BTC (Tingee đã chấp nhận key): credential mới thành hiện hành; credential cũ (nếu
   * có, "Dùng key khác") chuyển `retired_at`. Không ghi Client ID hay Secret Token.
   */
  | 'tingee_credential.connected'
  /**
   * Owner đổi key Tingee sau khi BTC đã từng liên kết tài khoản nhận tiền (Story 2.13-b, đã xác nhận lại; đối tượng:
   * credential mới): credential mới thành hiện hành, credential cũ chuyển `retired_at` (giữ ciphertext). Cùng
   * transaction có `payout_account.unlinked` cho từng tài khoản hiện hành cũ, `payout_account.linked` và
   * `payout_account.default_changed` cho tài khoản mới. Không ghi Client ID hay Secret Token.
   */
  | 'tingee_credential.replaced'
  /** Owner thêm một tài khoản nhận tiền từ danh sách tài khoản Tingee (tài khoản đầu tiên tự thành mặc định). */
  | 'payout_account.linked'
  /**
   * Owner hủy liên kết một tài khoản nhận tiền, hoặc đổi key Tingee (mọi tài khoản hiện hành): dòng chuyển `retired_at`
   * (không xóa, không gọi Tingee). Tickee chỉ ngừng dùng tài khoản; VA trên Tingee giữ nguyên.
   */
  | 'payout_account.unlinked'
  /**
   * Tài khoản mặc định của BTC đổi (đối tượng: tài khoản thành mặc định): Owner bấm "Đặt làm mặc định", hủy tài khoản
   * mặc định khiến tài khoản liên kết sớm nhất còn lại thành mặc định, hoặc đổi key Tingee (tài khoản đã chọn).
   */
  | 'payout_account.default_changed'
  /** Owner tạo Sự kiện nháp (Story 2.7). */
  | 'event.created'
  /** Owner/Thành viên Sự kiện có quyền sửa Sự kiện (`changedFields`: tên trường trong `EVENT_DRAFT_FIELDS` đã đổi, hoặc
   * `['maxTicketsPerOrder']` khi đổi giới hạn Vé/Đơn; không ghi giá trị). */
  | 'event.updated'
  /** Owner đặt hoặc bỏ tài khoản nhận tiền riêng của Sự kiện (`changedFields: ['payout_account_id']`, không ghi giá trị). */
  | 'event.payout_account_changed'
  /** Owner/Thành viên Sự kiện có quyền mở bán Sự kiện (Story 2.10): `draft` → `published` sau khi đủ điều kiện mở bán. */
  | 'event.published'
  /** Owner/Thành viên Sự kiện có quyền ẩn Sự kiện (Story 2.12): `published` → `hidden`; link vẫn mở được nhưng không nhận Đơn mới. */
  | 'event.hidden'
  /** Owner/Thành viên Sự kiện có quyền hiện lại Sự kiện đã ẩn (Story 2.12): `hidden` → `published`. */
  | 'event.unhidden'
  /** Owner/Thành viên Sự kiện có quyền bấm "Kết thúc" (Story 2.12): `ended_manually_at` = `effective_end_at` = lúc bấm; status giữ nguyên. */
  | 'event.ended'
  /**
   * Hủy Sự kiện: `published`/`hidden` → `cancelled`, cùng transaction với hủy Đơn và Vé (`changedFields: ['status']`). Actor
   * là Owner/Thành viên Sự kiện có quyền (Story 7.1, `flows.cancelEvent`) hoặc Quản trị Tingee hủy Sự kiện đang bị khóa
   * (Story 7.5, `flows.cancelLockedEvent`; `organizationId` là BTC của Sự kiện, lý do ở nhật ký khóa). Người hủy chỉ lưu
   * ở dòng này (không có cột `cancelled_by`); lúc hủy ở `events.cancelled_at`, cờ Tingee hủy ở `cancelled_by_platform`.
   */
  | 'event.cancelled'
  /**
   * Quản trị Tingee khóa Sự kiện (Story 7.4, `flows.lockEvent`; đối tượng: `{ type: 'event', id }`; `organizationId`: BTC
   * của Sự kiện; `changedFields`: `locked_at`, `locked_by`, `lock_reason`). Lý do chỉ ở nhật ký khóa của `admin`. Khóa lặp không
   * ghi.
   */
  | 'event.locked'
  /** Quản trị Tingee mở khóa Sự kiện (Story 7.4, `flows.unlockEvent`; như `event.locked`). Mở khóa lặp không ghi. */
  | 'event.unlocked'
  /**
   * Quản trị Tingee khóa BTC (Story 7.4, `flows.lockOrganization`; đối tượng: `{ type: 'organization', id }`;
   * `changedFields`: `locked_at`, `locked_by`, `lock_reason`). Lý do chỉ ở nhật ký khóa của `admin`. Khóa lặp không ghi.
   */
  | 'organization.locked'
  /** Quản trị Tingee mở khóa BTC (Story 7.4, `flows.unlockOrganization`; như `organization.locked`). */
  | 'organization.unlocked'
  /**
   * Quản trị Tingee "Đánh dấu đã xử lý" nhóm báo cáo của một Sự kiện (Story 7.4): một dòng mỗi báo cáo `open` được đóng
   * (đối tượng: `{ type: 'event_report', id }`; `organizationId`: BTC của Sự kiện; `changedFields`: `status`, `closed_at`,
   * `closed_by`). Không ghi lý do, mô tả hay người báo cáo.
   */
  | 'event_report.closed'
  /** Owner/Thành viên Sự kiện có quyền thêm Hạng vé (kèm dòng tồn kho) cho Sự kiện (Story 2.8). */
  | 'ticket_type.created'
  /** Owner/Thành viên Sự kiện có quyền sửa Hạng vé (`changedFields`: tên trường trong `TICKET_TYPE_FIELDS` đã đổi, không ghi giá trị). */
  | 'ticket_type.updated'
  /** Owner/Thành viên Sự kiện có quyền xóa Hạng vé chưa bán và chưa giữ chỗ (kèm dòng tồn kho). */
  | 'ticket_type.deleted'
  /** Owner/Thành viên Sự kiện có quyền thêm câu hỏi riêng vào form mua của Sự kiện (Story 2.9; đối tượng: câu hỏi; không ghi nhãn). */
  | 'event_form.question_added'
  /**
   * Owner/Thành viên Sự kiện có quyền sửa câu hỏi riêng (`changedFields`: tên trường trong `FORM_QUESTION_FIELDS` đã đổi — `label`, `kind`,
   * `required`, `options`; không ghi nhãn hay phương án).
   */
  | 'event_form.question_updated'
  /** Owner/Thành viên Sự kiện có quyền xóa câu hỏi riêng (Đơn đã đặt vẫn giữ câu trả lời đã chụp). */
  | 'event_form.question_removed'
  /** Owner/Thành viên Sự kiện có quyền đổi thứ tự câu hỏi riêng (đối tượng: Sự kiện). */
  | 'event_form.reordered'
  /**
   * Đơn chuyển `paid` và Vé được phát (`ordering.markPaid`, Story 3.3; đối tượng: Đơn). Một dòng cho mỗi lần chuyển
   * thành công, cùng transaction với phát Vé. Actor: hệ thống (`null`), trừ nguồn `manual` (Story 4.4: thành viên BTC
   * bấm "Duyệt tay phát Vé").
   */
  | 'order.paid'
  /**
   * BTC "Từ chối" khoản tiền của Đơn trên mục Cần xử lý (Story 4.4; actor: thành viên BTC; đối tượng: Đơn): `review` →
   * `cancelled`, `cancel_reason` `rejected`.
   */
  | 'order.rejected'
  /**
   * BTC bấm "Đã hoàn tay" trên mục của Đơn đã từ chối (Story 4.4), hoặc trên dòng phần 1 của danh sách hoàn tiền của Sự
   * kiện đã hủy (Story 7.2; Đơn có `paid_amount` > 0); actor: thành viên BTC; đối tượng: Đơn: `cancelled` → `refunded`.
   * Người và lúc hoàn chỉ lưu ở dòng này (không có cột `refunded_by`/`refunded_at`).
   */
  | 'order.refunded'
  /**
   * Thao tác trên mục Cần xử lý (Story 4.4; actor: thành viên BTC; đối tượng: `{ type: 'review_item', id }`), cùng
   * transaction với thay đổi; nhật ký của `Sheet` dựng từ các dòng này. Không ghi số tiền, lý do hay tên.
   * - `approve`: duyệt tay phát Vé (Đơn `paid`, mục `approved`);
   * - `approve_sold_out`: duyệt tay không thành vì hết chỗ (Đơn giữ `review`, mục vẫn `open`);
   * - `reject`: từ chối (Đơn `cancelled`, mục vẫn `open`);
   * - `refund`: đã hoàn tay (mục `refunded`; Đơn đã từ chối → `refunded`);
   * - `dismiss`: bỏ qua (mục `dismissed`, lý do lưu ở `review_items.dismiss_reason`).
   */
  | 'review_item.approve'
  | 'review_item.approve_sold_out'
  | 'review_item.reject'
  | 'review_item.refund'
  | 'review_item.dismiss'
  /**
   * "Ghép với Đơn" trên mục `unmatched` (Story 4.4-b; actor: thành viên BTC; đối tượng: mục), cùng transaction với thay
   * đổi; nhật ký của `Sheet` dựng từ các dòng này (mã Đơn đọc qua liên kết giao dịch → Đơn, không ghi trong audit):
   * - `match`: đã ghép (Đơn `paid`, mục `approved`; cùng `tx` có `order.paid` và `payment_event.match`);
   * - `match_sold_out`: ghép không thành vì hết chỗ (Đơn giữ nguyên trạng thái, mục vẫn `open`).
   */
  | 'review_item.match'
  | 'review_item.match_sold_out'
  /**
   * Khoản tiền chưa khớp được gắn vào Đơn khi "Ghép với Đơn" (Story 4.4-b; actor: thành viên BTC; đối tượng: `{ type:
   * 'payment_event', id }`; `changedFields` `['order_id']`). Không ghi mã Đơn hay số tiền.
   */
  | 'payment_event.match'
  /**
   * Chủ Vé bấm "Tạo lại link" chia sẻ Vé (Story 3.8, AD-29; actor: chủ Vé; đối tượng: Vé). KHÔNG còn code nào ghi (đường
   * này đã gỡ cùng phiên của người mua); giữ trong union vì dòng cũ trong `audit_events` còn mang giá trị này.
   */
  | 'ticket.share_link_regenerated'
  /**
   * TÊN LỊCH SỬ (Story 11.5): link soát vé chung (Story 5.1) đã gỡ. KHÔNG còn code nào ghi; giữ trong union vì
   * `audit_events` chỉ cho INSERT nên dòng cũ còn mang các giá trị này (đối tượng cũ: `checker_invite`).
   */
  | 'checker_invite.created'
  | 'checker_invite.revoked'
  /**
   * TÊN LỊCH SỬ (Story 11.5): nhận link soát vé hoặc lời mời email vào Sự kiện (Story 10.1, 10.2; đối tượng cũ:
   * `event_member`). KHÔNG còn code nào ghi; giữ trong union cho dòng cũ của `audit_events`.
   */
  | 'event_member.joined'
  /**
   * Owner (hoặc người có `checkers.manage`, chỉ bộ Soát vé) gán một Tài khoản Thành viên vào Sự kiện lần đầu (Story 11.3;
   * đối tượng: `{ type: 'event_member', id }`; `changedFields: ['permissions']`). Gán tài khoản có dòng `revoked` ghi
   * `event_member.restored`; gán lại cùng tập không ghi. Không ghi tên đăng nhập.
   */
  | 'event_member.assigned'
  /**
   * "Thu hồi" một Thành viên Sự kiện `active` (Story 5.6, 10.1; đối tượng: `{ type: 'event_member', id }`;
   * `changedFields: ['status']`). Thu hồi lặp (dòng đã `revoked`) không ghi.
   */
  | 'event_member.revoked'
  /**
   * TÊN LỊCH SỬ (Story 11.5): "Rời Sự kiện" (Story 10.5) đã gỡ; thu hồi nào cũng ghi `event_member.revoked`. KHÔNG còn
   * code nào ghi; giữ trong union cho dòng cũ của `audit_events`.
   */
  | 'event_member.left'
  /**
   * "Khôi phục" một Thành viên Sự kiện đã bị thu hồi khi Sự kiện chưa kết thúc (Story 5.6, 10.1; đối tượng: `{ type:
   * 'event_member', id }`; `changedFields: ['status']`). Người và lúc thu hồi trước đó chỉ còn ở dòng
   * `event_member.revoked`.
   */
  | 'event_member.restored'
  /**
   * TÊN LỊCH SỬ (Story 11.5): lời mời email vào Sự kiện (Story 10.2) đã gỡ. KHÔNG còn code nào ghi; giữ trong union cho
   * dòng cũ của `audit_events`.
   */
  | 'event_member.invited'
  /**
   * Tập quyền của một Thành viên Sự kiện `active` đổi (Story 10.2; đối tượng: `{ type: 'event_member', id }`;
   * `changedFields: ['permissions']`): Owner "Sửa quyền" (actor: Owner). Tập quyền không đổi thì không ghi. (Trước Story
   * 11.5 còn ghi khi người đó nhận thêm một lời mời email; đường đó đã gỡ.)
   */
  | 'event_member.permissions_changed'
  /**
   * TÊN LỊCH SỬ (Story 11.5): thu hồi lời mời email vào Sự kiện (Story 10.2) đã gỡ. KHÔNG còn code nào ghi; giữ trong
   * union cho dòng cũ của `audit_events` (đối tượng cũ: `event_invitation`).
   */
  | 'event_invitation.revoked'
  /**
   * TÊN LỊCH SỬ (Story 11.5): "Gửi lại" email lời mời vào Sự kiện (Story 10.5-c; đối tượng cũ: `event_invitation`).
   * KHÔNG còn code nào ghi; giữ trong union cho dòng cũ của `audit_events`.
   */
  | 'event_invitation.email_resent'
  /**
   * Tên cũ của ba action trên (Story 5.2, 5.6; đối tượng `{ type: 'checker', id }`, cùng id với dòng `event_members` chép
   * sang ở migration 0056). KHÔNG còn code nào ghi; giữ trong union vì dòng cũ trong `audit_events` còn mang giá trị này.
   */
  | 'checker.joined'
  | 'checker.revoked'
  | 'checker.restored'
  /**
   * Owner/Thành viên Sự kiện có quyền xuất CSV danh sách Đơn của Sự kiện (Story 6.3, FR-31; đối tượng: `{ type: 'event', id }`), một dòng mỗi
   * lần xuất, trong transaction riêng, trước byte đầu tiên của file. `changedFields` ghi bộ lọc: `status:<chip>`
   * (`EventOrderFilter`) và `q:<code|email|phone>` (loại giá trị tìm); không bao giờ ghi giá trị tìm.
   */
  | 'event_orders.exported'
  /**
   * Owner/Thành viên Sự kiện có quyền xuất CSV danh sách hoàn tiền của Sự kiện đã hủy (Story 7.2, FR-33; đối tượng: `{ type: 'event', id }`),
   * một dòng mỗi lần xuất, trong transaction riêng, trước byte đầu tiên của file. Không có bộ lọc, không ghi giá trị.
   */
  | 'event_refunds.exported'
  /**
   * Owner/Thành viên Sự kiện có quyền kết nối Google Sheets cho Sự kiện (Story 6.4, FR-32; actor: người cấp OAuth; đối tượng: `{ type: 'event',
   * id }`), cùng transaction tạo kết nối và enqueue lần đẩy đầu, ở callback OAuth. Không ghi token, `code` hay `state`.
   */
  | 'sheet_connection.created'
  /**
   * Owner/Thành viên Sự kiện có quyền ngắt kết nối Google Sheets của Sự kiện (Story 6.4; đối tượng: `{ type: 'event', id }`): xóa kết nối cùng
   * refresh token, dừng đồng bộ; Sheet giữ nguyên trong Drive. Không gọi Google.
   */
  | 'sheet_connection.deleted'
  /**
   * Owner/Thành viên Sự kiện có quyền "Kết nối lại" Google Sheets cho kết nối `auth_revoked` của Sự kiện (Story 6.6; actor: người kết nối lại,
   * nay là người cấp OAuth; đối tượng: `{ type: 'event', id }`), cùng transaction thay refresh token và xóa mốc mất quyền,
   * ở callback OAuth. `changedFields`: `granted_by_user_id`, `refresh_token`, `status`, thêm `spreadsheet_id` khi phải tạo
   * Sheet mới (lần đẩy đầu chạy lại). Không ghi token, `code` hay `state`.
   */
  | 'sheet_connection.reconnected'
  /**
   * Vòng đời Tài khoản Thành viên do Owner thực hiện (Story 11.2; actor: Owner; đối tượng: `{ type: 'member_account', id
   * }`; `organizationId`: BTC của tài khoản). Không bao giờ ghi tên đăng nhập, tên hiển thị hay mật khẩu:
   * - `created`: tạo tài khoản (`changedFields: []`);
   * - `disabled` / `enabled`: "Khóa" / "Mở khóa" (`changedFields: ['disabled_at']`);
   * - `password_reset`: "Đặt lại mật khẩu" (`changedFields: ['password']`);
   * - `sign_in_unlocked`: "Gỡ tạm khóa" đăng nhập (`changedFields: []`);
   * - `deleted`: "Xóa" (`changedFields: ['deleted_at']`), cùng transaction với `event_member.revoked` của từng Sự kiện.
   * - `event_assigned` / `event_permissions_changed`: Owner gán tài khoản vào Sự kiện (kể cả khôi phục dòng đã thu hồi với
   *   tập mới) hoặc "Sửa quyền", khi tập quyền sau lệnh có quyền ngoài bộ Soát vé (`changedFields: ['permissions']`; ghi
   *   thêm, cạnh `event_member.*`, chỉ để vào email tóm tắt; 11/12/2026). Lệnh chỉ trong bộ Soát vé không ghi.
   * Các hành động `created`, `password_reset`, `enabled`, `event_assigned`, `event_permissions_changed` vào email tóm tắt
   * cho Owner (`organizer`, AD-12).
   */
  | 'member_account.created'
  | 'member_account.disabled'
  | 'member_account.enabled'
  | 'member_account.deleted'
  | 'member_account.password_reset'
  | 'member_account.sign_in_unlocked'
  | 'member_account.event_assigned'
  | 'member_account.event_permissions_changed';

export interface AuditEvent {
  /** `null` = hệ thống. */
  actorUserId: string | null;
  /** `null` = thao tác nền tảng (không thuộc BTC nào). */
  organizationId: string | null;
  action: AuditAction;
  target: { type: string; id: string };
  /** Tên trường đổi — không bao giờ là giá trị. */
  changedFields?: readonly string[];
}

/** Một dòng audit đã ghi, đọc lại theo đối tượng (`audit.trailOf`). */
export interface AuditTrailEntry {
  action: AuditAction;
  actorUserId: string | null;
  /** Lúc ghi (`now()` của transaction đã ghi). */
  at: Date;
}

/**
 * Ghi audit trong cùng transaction với thay đổi (`tx`): thay đổi rollback thì audit cũng rollback.
 */
export const audit = {
  async record(tx: Tx, event: AuditEvent): Promise<void> {
    await tx.insert(auditEvents).values({
      actorUserId: event.actorUserId,
      organizationId: event.organizationId,
      action: event.action,
      targetType: event.target.type,
      targetId: event.target.id,
      changedFields: [...(event.changedFields ?? [])],
    });
  },

  /**
   * Các dòng audit của đối tượng `target` thuộc BTC `organizationId`, chỉ các `actions` cho trước, cũ trước (lúc ghi rồi
   * id; index `audit_events_target_idx`). Dùng cho nhật ký thao tác hiện cho thành viên BTC (Story 4.4): chỉ hành động,
   * người làm và lúc làm — audit không bao giờ chứa giá trị.
   */
  async trailOf(
    db: DbExecutor,
    query: { organizationId: string; target: { type: string; id: string }; actions: readonly AuditAction[] },
  ): Promise<AuditTrailEntry[]> {
    if (query.actions.length === 0) return [];
    const rows = await db
      .select({ action: auditEvents.action, actorUserId: auditEvents.actorUserId, at: auditEvents.createdAt })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.targetType, query.target.type),
          eq(auditEvents.targetId, query.target.id),
          eq(auditEvents.organizationId, query.organizationId),
          inArray(auditEvents.action, [...query.actions]),
        ),
      )
      .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id));
    return rows.map((row) => ({ ...row, action: row.action as AuditAction }));
  },
};
