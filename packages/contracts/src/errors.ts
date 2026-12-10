import { z } from 'zod';

/** Mã lỗi miền dùng chung web và api. Luôn `UPPER_SNAKE`. Story sau thêm mã vào đây. */
export const ErrorCode = {
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  /** Endpoint cần đăng nhập nhưng request không có session hợp lệ. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Đã đăng nhập nhưng chưa đồng ý xử lý dữ liệu cá nhân (NĐ 13/2023). */
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  /** Gửi mã OTP quá giới hạn; `details.retryAfterSeconds`. */
  OTP_RATE_LIMITED: 'OTP_RATE_LIMITED',
  /** Mã OTP sai; `details.remainingAttempts`. */
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
  /** Đã sai đủ số lần cho phép hoặc mã không còn hiệu lực: cần gửi mã mới. */
  OTP_ATTEMPTS_EXCEEDED: 'OTP_ATTEMPTS_EXCEEDED',
  /** Email nhập sai mã quá nhiều lần trong 24 giờ: khóa cả gửi lẫn xác minh; `details.retryAfterSeconds`. */
  OTP_LOCKED: 'OTP_LOCKED',
  /** Đăng nhập thất bại (không có tài khoản, không có mật khẩu hoặc sai mật khẩu: cùng một mã và một thông báo). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /**
   * Đăng nhập sai quá nhiều lần (theo tài khoản: `identifier` hoặc user đã tra ra; hoặc theo IP); `details`:
   * `SignInLockedDetails` (`retryAfterSeconds`, `scope`).
   */
  SIGN_IN_LOCKED: 'SIGN_IN_LOCKED',
  /**
   * Nhập sai mật khẩu quá nhiều lần ở bước xác nhận lại hoặc đổi mật khẩu: khóa tài khoản 15 phút;
   * `details.retryAfterSeconds` (`ReauthLockedDetails`).
   */
  REAUTH_LOCKED: 'REAUTH_LOCKED',
  /** Số điện thoại đã là số đăng nhập của tài khoản khác. */
  PHONE_IN_USE: 'PHONE_IN_USE',
  /** Email đã thuộc tài khoản khác. */
  EMAIL_IN_USE: 'EMAIL_IN_USE',
  /** Đăng ký quá nhiều lần từ một IP trong một giờ; `details.retryAfterSeconds`. */
  REGISTER_RATE_LIMITED: 'REGISTER_RATE_LIMITED',
  /**
   * Người gọi không có gì ở BTC hay Sự kiện trong đường dẫn (AD-26). Route chỉ có `:orgId`: không là Owner và không có
   * dòng Thành viên Sự kiện `active` nào trong BTC (kể cả BTC không tồn tại hoặc `orgId` sai dạng). Route có `:eventId`:
   * không là Owner của BTC sở hữu Sự kiện và không có dòng nào ở Sự kiện; Sự kiện không tồn tại, không thuộc `:orgId`,
   * hay `eventId` sai dạng cũng trả mã này với cùng một câu, để không lộ Sự kiện nào có thật.
   */
  NOT_A_MEMBER: 'NOT_A_MEMBER',
  /**
   * Thiếu quyền route yêu cầu (`details.permission`): Thành viên Sự kiện gọi route quyền cấp BTC (chỉ Owner), hoặc gọi
   * route của Sự kiện mình mà tập quyền không có quyền đó. Tên mã giữ từ mô hình vai cũ (trước Story 10.1).
   */
  FORBIDDEN_ROLE: 'FORBIDDEN_ROLE',
  /**
   * Người gọi có dòng Thành viên Sự kiện đã bị thu hồi (`revoked`) ở Sự kiện trong đường dẫn (Story 10.1, AD-26). Không
   * tự vào lại bằng lời mời hay link nào; chỉ "Khôi phục" đưa dòng về `active`. `POST /v1/checkin/invites/accept` cũng
   * trả mã này khi người đã bị thu hồi nhận lại link soát vé, link cũ hay link mới (Story 10.3).
   */
  EVENT_ACCESS_REVOKED: 'EVENT_ACCESS_REVOKED',
  /** Mời email của chính Owner BTC vào Sự kiện (Story 10.2): Owner đã có mọi quyền. Không ghi gì. */
  EVENT_INVITATION_OWNER: 'EVENT_INVITATION_OWNER',
  /**
   * Thao tác cần thành viên `active` mà người đó đang bị thu hồi ở Sự kiện (Story 10.2): mời email của họ, hoặc sửa
   * quyền dòng `revoked`. Không ghi gì; Owner dùng "Khôi phục".
   */
  EVENT_MEMBER_REVOKED: 'EVENT_MEMBER_REVOKED',
  /**
   * Gán một Tài khoản Thành viên đã có dòng ở Sự kiện (Story 11.3): Owner gán khi dòng `active` mang tập quyền khác
   * (`details.memberId`, `EventMemberAssignedDetails`: web mở "Sửa quyền" của dòng đó); người có `checkers.manage` gán
   * tài khoản đã có dòng bất kỳ (`details` là `null`). Không ghi gì.
   */
  EVENT_MEMBER_ASSIGNED: 'EVENT_MEMBER_ASSIGNED',
  /**
   * "Thu hồi"/"Khôi phục" ở route CTV (`…/checkers/:checkerId/*`) trên dòng có tập quyền khác đúng bộ Soát vé (Story
   * 11.3): người có `checkers.manage` chỉ quản lý dòng `scanner`; Owner quản lý dòng khác ở tab Thành viên. Không ghi gì.
   */
  EVENT_MEMBER_NOT_SCANNER: 'EVENT_MEMBER_NOT_SCANNER',
  /** Một Sự kiện đã gửi `EVENT_INVITATION_DAILY_LIMIT` lời mời trong 24 giờ (Story 10.2). Không ghi gì. */
  EVENT_INVITATION_LIMIT_REACHED: 'EVENT_INVITATION_LIMIT_REACHED',
  /**
   * Link lời mời Sự kiện không dùng được (Story 10.2): token sai hoặc sai dạng, lời mời hết hạn, đã nhận, đã thu hồi,
   * hoặc Sự kiện không còn. Một mã và một câu cho mọi trường hợp; không lộ tên Sự kiện, tên BTC hay email.
   */
  EVENT_INVITATION_INVALID: 'EVENT_INVITATION_INVALID',
  /**
   * Nhận lời mời Sự kiện bằng tài khoản có email khác email được mời, hoặc tài khoản không có email (Story 10.2).
   * `details.maskedEmail` (`EventInvitationEmailMismatchDetails`). Không ghi gì.
   */
  EVENT_INVITATION_EMAIL_MISMATCH: 'EVENT_INVITATION_EMAIL_MISMATCH',
  /**
   * "Gửi lại" email của một lời mời đang chờ (vào Sự kiện hoặc chuyển quyền Owner, Story 10.5-c) mà email đã gửi rồi:
   * gửi lại sẽ sinh token mới và làm link trong email trước hết dùng. Không xếp job nào.
   */
  INVITATION_EMAIL_ALREADY_SENT: 'INVITATION_EMAIL_ALREADY_SENT',
  /**
   * Mời chuyển quyền Owner (Story 10.5-a) mà tên BTC gõ lại không khớp tên hiện tại (so sau `trim` + NFC). Không ghi gì;
   * lần xác nhận lại chưa bị tiêu.
   */
  OWNERSHIP_TRANSFER_NAME_MISMATCH: 'OWNERSHIP_TRANSFER_NAME_MISMATCH',
  /** Mời chuyển quyền Owner cho email của chính Owner hiện tại (Story 10.5-a). Không ghi gì. */
  OWNERSHIP_TRANSFER_SELF: 'OWNERSHIP_TRANSFER_SELF',
  /** Một BTC đã gửi `OWNERSHIP_TRANSFER_DAILY_LIMIT` lời mời chuyển quyền trong 24 giờ (Story 10.5-a). Không ghi gì. */
  OWNERSHIP_TRANSFER_LIMIT_REACHED: 'OWNERSHIP_TRANSFER_LIMIT_REACHED',
  /** Link nhận quyền Owner không khớp lời mời nào (token sai hoặc sai dạng, Story 10.5-a). Không lộ gì. */
  OWNERSHIP_TRANSFER_INVALID: 'OWNERSHIP_TRANSFER_INVALID',
  /** Link nhận quyền Owner đã quá hạn (Story 10.5-a). Không đổi gì. */
  OWNERSHIP_TRANSFER_EXPIRED: 'OWNERSHIP_TRANSFER_EXPIRED',
  /** Link nhận quyền Owner đã được dùng (Story 10.5-a), kể cả lần nhận thứ hai của hai request song song. Không đổi gì. */
  OWNERSHIP_TRANSFER_USED: 'OWNERSHIP_TRANSFER_USED',
  /**
   * Link nhận quyền Owner đã bị hủy (Story 10.5-a): Owner bấm "Hủy", bị lời mời mới thay, hoặc người mời không còn là
   * Owner của BTC. Không đổi gì.
   */
  OWNERSHIP_TRANSFER_CANCELLED: 'OWNERSHIP_TRANSFER_CANCELLED',
  /**
   * Nhận quyền Owner bằng tài khoản có email khác email được mời, hoặc tài khoản không có email (Story 10.5-a).
   * `details.maskedEmail` (`OwnershipTransferEmailMismatchDetails`). Không đổi gì.
   */
  OWNERSHIP_TRANSFER_EMAIL_MISMATCH: 'OWNERSHIP_TRANSFER_EMAIL_MISMATCH',
  /**
   * Request tới khu `/v1/admin/*` (Story 4.7-a, FR-4, AD-26) từ IP client nằm ngoài `ADMIN_ALLOWED_CIDRS` của api, kể cả
   * route không tồn tại và request chưa đăng nhập, mọi method trừ preflight CORS `OPTIONS` (lớp CORS trả trước khi kiểm
   * IP, không dữ liệu). Chặn trước mọi guard, không chạm DB, không đổi gì. Response vẫn mang header CORS của web origin.
   * Web `/admin` coi là lỗi chặn cả trang.
   */
  ADMIN_IP_NOT_ALLOWED: 'ADMIN_IP_NOT_ALLOWED',
  /**
   * Quản trị Tingee mở lại dịch vụ thanh toán của một BTC đang `active` (không bị ngắt; kể cả khi một đường mở lại khác
   * vừa thắng). Không đổi gì.
   */
  PAYMENT_SERVICE_NOT_SUSPENDED: 'PAYMENT_SERVICE_NOT_SUSPENDED',
  /**
   * Quản trị Tingee requeue một job không còn trong dead-letter (Story 4.6-d): id không thuộc job `created` nào của một
   * queue `*.dead-letter` (kể cả job thường, job đã được requeue, kể cả khi hai người bấm cùng lúc và bên kia thắng, hay
   * job đã bị pg-boss xóa), hoặc pg-boss không chuyển được job về queue gốc. Không đổi gì, không audit.
   */
  DEAD_LETTER_JOB_GONE: 'DEAD_LETTER_JOB_GONE',
  /**
   * Tingee từ chối API key của BTC: Client ID không tồn tại hoặc bị khóa, Secret Token sai, hoặc key chưa được cấp quyền
   * nhóm dịch vụ cần dùng. Không lưu gì.
   */
  TINGEE_CREDENTIAL_INVALID: 'TINGEE_CREDENTIAL_INVALID',
  /** Ngân hàng của tài khoản chưa được hỗ trợ làm tài khoản nhận tiền (VietinBank, `BLOCKED_BANK_BINS`). */
  BANK_NOT_SUPPORTED: 'BANK_NOT_SUPPORTED',
  /** Tài khoản đã chọn không còn `active` trên Tingee (hoặc credential đã đổi giữa chừng): tải lại danh sách. */
  PAYOUT_ACCOUNT_UNAVAILABLE: 'PAYOUT_ACCOUNT_UNAVAILABLE',
  /**
   * VA này đã là tài khoản nhận tiền hiện hành của BTC; hoặc gửi key Tingee khi BTC đã từng liên kết tài khoản (kể cả
   * đã hủy hết), vì đổi key là luồng riêng có xác nhận lại (`…/credential/replacement`, Story 2.13-b).
   */
  PAYOUT_ACCOUNT_ALREADY_LINKED: 'PAYOUT_ACCOUNT_ALREADY_LINKED',
  /**
   * Đổi key Tingee (`…/credential/replacement`) khi BTC chưa từng liên kết tài khoản nhận tiền nào: dùng form kết nối
   * (`POST …/payout-account/credential`), không cần xác nhận lại. Không đổi gì.
   */
  PAYOUT_ACCOUNT_NOT_LINKED_YET: 'PAYOUT_ACCOUNT_NOT_LINKED_YET',
  /** Tài khoản merchant Tingee của BTC đang bị Tingee tạm khóa. */
  MERCHANT_SUSPENDED: 'MERCHANT_SUSPENDED',
  /**
   * Master Merchant không nhận `merchantId` của BTC (mã 1094, 1095, 1096 của Tingee): merchant con không thuộc Master,
   * đã bị xóa hoặc không còn dùng được. Không tự thử lại; vận hành cần xem lại liên kết merchant của BTC.
   */
  MERCHANT_NOT_UNDER_MASTER: 'MERCHANT_NOT_UNDER_MASTER',
  /**
   * BTC chưa có merchant con dùng được (thiếu số điện thoại, đang mở, hoặc chờ Quản trị duyệt): chưa tạo được phiên liên
   * kết ngân hàng. Không đổi gì; thử lại sau khi BTC có số điện thoại hoặc Quản trị xử lý.
   */
  MERCHANT_NOT_READY: 'MERCHANT_NOT_READY',
  /** Số điện thoại liên hệ đã được một BTC khác (đã có tài khoản nhận tiền) dùng; BTC chọn số khác. */
  CONTACT_PHONE_IN_USE: 'CONTACT_PHONE_IN_USE',
  /** Quản trị duyệt tài khoản nhận tiền của một BTC không ở trạng thái chờ duyệt (đã duyệt rồi hoặc chưa có). */
  MERCHANT_NOT_IN_CONFLICT: 'MERCHANT_NOT_IN_CONFLICT',
  /** Tài khoản nhận tiền chờ duyệt đã thuộc một BTC khác trong Tickee; không duyệt được cho BTC này. */
  MERCHANT_ID_TAKEN: 'MERCHANT_ID_TAKEN',
  /** BTC chờ duyệt nhưng chưa lưu thông tin tài khoản nhận tiền để duyệt (BTC nhập lại số điện thoại để thử lại). */
  MERCHANT_ID_UNKNOWN: 'MERCHANT_ID_UNKNOWN',
  /**
   * Tingee từ chối tài khoản nhận tiền (VA) của BTC: VA chưa được cho phép nhận thanh toán trên Cổng thanh toán, hoặc
   * VA không còn dùng được (Story 3.4). BTC kiểm lại cấu hình trên portal Tingee.
   */
  PAYMENT_ACCOUNT_NOT_ALLOWED: 'PAYMENT_ACCOUNT_NOT_ALLOWED',
  /** Tingee tạm lỗi (timeout, lỗi mạng, lỗi hệ thống hoặc mã lỗi không lường trước): thử lại sau ít phút. */
  PAYMENT_PROVIDER_UNAVAILABLE: 'PAYMENT_PROVIDER_UNAVAILABLE',
  /**
   * Không tìm thấy Sự kiện: id lạ hoặc của BTC khác (route BTC); slug không tồn tại hoặc Sự kiện còn nháp (API công
   * khai, cùng thông điệp để không lộ Sự kiện nháp có tồn tại).
   */
  EVENT_NOT_FOUND: 'EVENT_NOT_FOUND',
  /** Không tìm thấy Hạng vé: id lạ, sai dạng hoặc thuộc Sự kiện khác. */
  TICKET_TYPE_NOT_FOUND: 'TICKET_TYPE_NOT_FOUND',
  /**
   * Số suất mới nhỏ hơn số Vé đã bán + đang Giữ chỗ của Hạng vé. `details.minimum` = đã bán + đang giữ chỗ
   * (`CapacityBelowCommittedDetails`). Không lưu gì.
   */
  CAPACITY_BELOW_COMMITTED: 'CAPACITY_BELOW_COMMITTED',
  /**
   * Sau thay đổi, tổng số suất của các Hạng vé 0đ trong Sự kiện vượt trần suất miễn phí (`FREE_EVENT_TICKET_CAP`), ở mọi
   * trạng thái Sự kiện, kể cả Sự kiện có cả Hạng vé có phí (`details`: `FreeEventCapacityExceededDetails`). Không lưu gì.
   */
  FREE_EVENT_CAPACITY_EXCEEDED: 'FREE_EVENT_CAPACITY_EXCEEDED',
  /**
   * Hạng vé đã có Vé bán ra, đang Giữ chỗ (đã bán + đang giữ chỗ > 0) hoặc đã có dòng Đơn (kể cả Đơn đã hết hạn): không
   * xóa được (không xóa mềm; muốn ngừng bán thì đặt giờ kết thúc bán).
   */
  TICKET_TYPE_IN_USE: 'TICKET_TYPE_IN_USE',
  /**
   * Sự kiện không còn nháp: tạo Hạng vé giá > 0, hoặc sửa Hạng vé mà giá sau khi sửa > 0, khi BTC chưa đủ điều kiện bán
   * Vé có phí (không còn tài khoản nhận tiền). `details.unmet`: mã điều kiện chưa đạt
   * (`PaidTicketTypeNotAllowedDetails`). Sự kiện nháp không bị chặn (điều kiện kiểm lúc mở bán). Không lưu gì.
   */
  PAID_TICKET_TYPE_NOT_ALLOWED: 'PAID_TICKET_TYPE_NOT_ALLOWED',
  /** Xóa Hạng vé cuối cùng của Sự kiện không còn nháp: Sự kiện đã mở bán phải còn ít nhất một Hạng vé. Không xóa gì. */
  LAST_TICKET_TYPE: 'LAST_TICKET_TYPE',
  /** Không tìm thấy câu hỏi của form mua: id lạ, sai dạng hoặc thuộc Sự kiện khác. */
  FORM_QUESTION_NOT_FOUND: 'FORM_QUESTION_NOT_FOUND',
  /**
   * Sự kiện đã có đủ `FORM_QUESTIONS_MAX` câu hỏi riêng (`details`: `FormQuestionLimitReachedDetails`). Không lưu gì.
   */
  FORM_QUESTION_LIMIT_REACHED: 'FORM_QUESTION_LIMIT_REACHED',
  /**
   * Mở bán khi Sự kiện còn điều kiện chưa đạt (server kiểm lại trong transaction). `details.unmet`: mã các điều kiện
   * chưa đạt (`EventNotReadyDetails`). Không đổi gì.
   */
  EVENT_NOT_READY: 'EVENT_NOT_READY',
  /** Mở bán Sự kiện không còn ở trạng thái nháp (đã mở bán, ẩn hoặc hủy; kể cả hai người bấm cùng lúc). */
  EVENT_NOT_DRAFT: 'EVENT_NOT_DRAFT',
  /**
   * Sửa Sự kiện đã hủy: chỉ đọc. Không lưu gì. Story 7.1: cả Hạng vé, câu hỏi form mua, giới hạn Vé/Đơn và "Khôi phục" CTV.
   */
  EVENT_CANCELLED: 'EVENT_CANCELLED',
  /**
   * Ẩn, Hiện lại, Kết thúc hoặc Hủy (Story 7.1) khi Sự kiện không ở trạng thái cho phép (kể cả hai người bấm cùng lúc).
   * `details.status`: trạng thái hiện tại (`EventStatusConflictDetails`). Không đổi gì.
   */
  EVENT_STATUS_CONFLICT: 'EVENT_STATUS_CONFLICT',
  /**
   * Danh sách hoàn tiền, xuất CSV hoàn tiền hay "Đã hoàn tay" một Đơn (Story 7.2) trên Sự kiện chưa hủy: danh sách chỉ có
   * cho Sự kiện `cancelled`. Không đổi gì.
   */
  EVENT_NOT_CANCELLED: 'EVENT_NOT_CANCELLED',
  /**
   * "Đã hoàn tay" một Đơn của danh sách hoàn tiền (Story 7.2, phần 1) khi Đơn không còn khoản tiền của Đơn để hoàn: không
   * `cancelled`, hoặc không có `paid_amount` > 0 (vd. Đơn chỉ có mục Cần xử lý: hoàn ở thao tác của mục). Đơn đã
   * `refunded` thì trả `200` trạng thái hiện tại, không phải mã này. Không đổi gì.
   */
  ORDER_REFUND_NOT_ALLOWED: 'ORDER_REFUND_NOT_ALLOWED',
  /**
   * Sự kiện đã kết thúc (`effective_end_at <= now`: tự động hoặc đã bấm "Kết thúc"): trả cho "Kết thúc" lặp, và cho
   * Ẩn / Hiện lại ("Đã kết thúc" thắng "Ẩn"). Không đổi gì.
   */
  EVENT_ALREADY_ENDED: 'EVENT_ALREADY_ENDED',
  /** "Kết thúc" Sự kiện chưa tới giờ bắt đầu: dùng Ẩn để dừng nhận Đơn. Không đổi gì. */
  EVENT_NOT_STARTED: 'EVENT_NOT_STARTED',
  /**
   * Thao tác nhạy cảm (đặt mặc định, hủy liên kết tài khoản nhận tiền, đổi key Tingee; Story 2.13) cần một lần xác
   * nhận lại còn hiệu lực của chính session trong header `REAUTH_HEADER`: thiếu, sai, đã dùng, hết hạn hoặc của session
   * khác. Luôn sau kiểm quyền (người không phải Owner nhận `FORBIDDEN_ROLE`). `details.method`: cách xác nhận (`ReauthRequiredDetails`).
   * Không đổi gì.
   */
  REAUTH_REQUIRED: 'REAUTH_REQUIRED',
  /**
   * Gửi Đơn: một Hạng vé không còn đủ chỗ (giữ chỗ có điều kiện trả 0 dòng). Không tạo Đơn, không giữ chỗ Hạng vé nào.
   * `details`: `TicketTypeSoldOutDetails` (`ticketTypeId`, `ticketTypeName`).
   */
  TICKET_TYPE_SOLD_OUT: 'TICKET_TYPE_SOLD_OUT',
  /**
   * Gửi Đơn khi Sự kiện không nhận Đơn (ẩn, khóa, hủy, đã kết thúc) hoặc một Hạng vé không bán (tạm ngừng, chưa mở,
   * đã đóng, không còn). Không tạo Đơn. `details`: `NotOnSaleDetails` (`ticketTypeId?`, `reason`).
   */
  NOT_ON_SALE: 'NOT_ON_SALE',
  /**
   * Người mua đang có một Đơn `pending` khác cho cùng Sự kiện. Không tạo Đơn. `details`: `PendingOrderExistsDetails`
   * (`code` của Đơn đang chờ).
   */
  PENDING_ORDER_EXISTS: 'PENDING_ORDER_EXISTS',
  /** Gửi Đơn quá nhanh (theo tài khoản hoặc theo IP, `ORDER_RATE_LIMITS`); `details.retryAfterSeconds`. */
  ORDER_RATE_LIMITED: 'ORDER_RATE_LIMITED',
  /**
   * Đơn tổng 0đ (Story 3.3): số Vé của Người mua trong các Đơn `paid` tổng 0đ của Sự kiện cộng số Vé xin thêm vượt giới
   * hạn Vé/Đơn (Vé có phí không tính). Không tạo Đơn, tồn kho không đổi.
   */
  FREE_TICKET_LIMIT_REACHED: 'FREE_TICKET_LIMIT_REACHED',
  /** Không tìm thấy Đơn: mã sai dạng, không tồn tại, hoặc Đơn của người khác (cùng lỗi để không lộ mã nào có thật). */
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  /**
   * IPN Tingee (Story 3.5) bị từ chối: `x-request-timestamp` thiếu, sai dạng hoặc lệch đồng hồ server quá 10 phút;
   * `x-signature` không khớp secret hiện hành lẫn các credential cũ của BTC sở hữu `ipnKey`; hoặc chỉ khớp secret của
   * một credential cũ mà IPN không thuộc Đơn có link tạo bằng chính credential đó. Không lưu gì.
   */
  IPN_SIGNATURE_INVALID: 'IPN_SIGNATURE_INVALID',
  /**
   * Link chia sẻ Vé không mở được (Story 3.8, AD-29): token sai định dạng hoặc không khớp Vé nào (kể cả link cũ đã bị
   * "Tạo lại link"), Vé đã hủy, Sự kiện đã hủy, hoặc giờ máy chủ đã quá `effective_end_at`. Cùng một mã và câu cho mọi
   * trường hợp để không lộ lý do.
   */
  SHARED_TICKET_NOT_FOUND: 'SHARED_TICKET_NOT_FOUND',
  /**
   * Không tìm thấy Vé của chính Người mua (cùng lỗi để không lộ Vé nào có thật). (Đường tạo lại link chia sẻ và chi tiết Vé
   * theo tài khoản đã bỏ cùng phần Người mua đăng nhập.)
   */
  TICKET_NOT_FOUND: 'TICKET_NOT_FOUND',
  /**
   * Không tìm thấy mục Cần xử lý (`GET /v1/orgs/:orgId/review-items/:itemId`, Story 4.3): id sai dạng, không tồn tại
   * hoặc của BTC khác (cùng lỗi để không lộ mục nào có thật).
   */
  REVIEW_ITEM_NOT_FOUND: 'REVIEW_ITEM_NOT_FOUND',
  /**
   * Thao tác trên mục Cần xử lý (Story 4.4) không được phép ở trạng thái hiện tại của mục và Đơn: mục đã được xử lý theo
   * cách khác, Đơn không còn ở trạng thái thao tác cần (kể cả khi hai thành viên bấm cùng lúc và bên kia thắng), hoặc
   * thao tác không áp cho loại mục này. Không đổi gì.
   */
  REVIEW_ACTION_NOT_ALLOWED: 'REVIEW_ACTION_NOT_ALLOWED',
  /**
   * Sự kiện đang bị Quản trị Tingee khóa (Story 7.4, `events.locked_at`): mọi lệnh ghi của BTC lên Sự kiện (sửa thông tin,
   * Hạng vé, form mua, giới hạn Đơn, mở bán, Ẩn, Hiện lại, Kết thúc, Hủy) bị chặn, kiểm trước `ORGANIZATION_LOCKED`. Sự
   * kiện đã hủy kiểm trước khóa và giữ mã cũ: sửa thông tin, Hạng vé, form, giới hạn Đơn → `EVENT_CANCELLED`; Ẩn, Hiện
   * lại, Kết thúc, Hủy → `EVENT_STATUS_CONFLICT`; Mở bán → `EVENT_NOT_DRAFT`. Cũng là mã của "Duyệt tay phát Vé" hoặc
   * "Ghép với Đơn" (Story 4.4) khi Sự kiện hoặc BTC đang bị khóa. Không đổi gì.
   */
  EVENT_LOCKED: 'EVENT_LOCKED',
  /**
   * BTC đang bị Quản trị Tingee khóa (Story 7.4, `organizations.locked_at`): mọi lệnh ghi của BTC lên Sự kiện (như
   * `EVENT_LOCKED`, kể cả Sự kiện nháp) và tạo Sự kiện mới bị chặn. BTC vẫn xem và xuất Đơn, check-in, tra tay, mời/thu
   * hồi CTV. Không đổi gì; lý do khóa chỉ ở `notices`.
   */
  ORGANIZATION_LOCKED: 'ORGANIZATION_LOCKED',
  /**
   * "Ghép với Đơn" (Story 4.4-b): Đơn được chọn không ghép được — không có, thuộc BTC khác, không còn `expired`/`review`
   * (kể cả khi giao dịch khác vừa ghép vào Đơn đó), hoặc `total_amount` khác số tiền nhận. Một mã cho mọi trường hợp để
   * không dò được mã Đơn của BTC khác. Không đổi gì.
   */
  MATCH_ORDER_NOT_ELIGIBLE: 'MATCH_ORDER_NOT_ELIGIBLE',
  /**
   * Presign ảnh Sự kiện (Story 4.7-d) vượt `EVENT_IMAGE_PRESIGN_LIMITS` theo BTC hoặc theo tài khoản (gộp mọi BTC). Không
   * cấp URL, không đếm. `details`: `EventImageRateLimitedDetails` (`retryAfterSeconds` theo giới hạn chặn lâu nhất).
   */
  EVENT_IMAGE_RATE_LIMITED: 'EVENT_IMAGE_RATE_LIMITED',
  /**
   * Link mời CTV không dùng được (Story 5.2): token sai hoặc sai dạng, link đã hết hạn hoặc bị thu hồi ("Tạo link mới"),
   * Sự kiện đã hủy hoặc đã kết thúc. Một mã và một câu cho mọi trường hợp; không lộ tên Sự kiện, tên BTC hay id. Không
   * ghi gì.
   */
  CHECKER_INVITE_INVALID: 'CHECKER_INVITE_INVALID',
  /**
   * CTV `active` gọi route `/v1/checkin/events/:eventId/…` khi Sự kiện đã kết thúc (Story 5.6, AD-14): đã bấm "Kết thúc",
   * hoặc đồng hồ DB đã tới `effective_end_at`. Quyền Soát vé của người không phải Owner tự hết ở mốc này; tính lại ở mỗi
   * request. Owner không nhận mã này (quét vẫn ra `invalid EVENT_ENDED`).
   */
  EVENT_ENDED: 'EVENT_ENDED',
  /**
   * CTV `active` gọi route `/v1/checkin/events/:eventId/…` khi Sự kiện đã hủy (Story 7.1): hết quyền như Sự kiện đã kết
   * thúc, xét trước `EVENT_ENDED`. Dòng `revoked` nhận `EVENT_ACCESS_REVOKED`; Owner không nhận mã này (quét vẫn ra
   * `invalid CANCELLED`).
   */
  CHECKIN_EVENT_CANCELLED: 'CHECKIN_EVENT_CANCELLED',
  /**
   * Tra tay quá nhanh (Story 5.5): vượt `CHECKIN_LOOKUP_RATE_LIMITS` theo tài khoản hoặc theo IP. Không tra, không đếm.
   * `details`: `CheckinLookupRateLimitedDetails` (`retryAfterSeconds` theo giới hạn chặn lâu nhất).
   */
  CHECKIN_LOOKUP_RATE_LIMITED: 'CHECKIN_LOOKUP_RATE_LIMITED',
  /**
   * "Kết nối Google Sheets" (Story 6.4) khi Sự kiện đã có kết nối (mỗi Sự kiện tối đa một kết nối). Không tạo lượt OAuth
   * nào.
   */
  SHEETS_ALREADY_CONNECTED: 'SHEETS_ALREADY_CONNECTED',
  /** "Ngắt kết nối" Google Sheets (Story 6.4) khi Sự kiện không có kết nối nào (vd. người khác vừa ngắt). */
  SHEETS_NOT_CONNECTED: 'SHEETS_NOT_CONNECTED',
  /**
   * Gửi báo cáo Sự kiện quá nhanh (Story 7.3): vượt `EVENT_REPORT_RATE_LIMITS` theo tài khoản hoặc theo IP. Không ghi gì.
   * `details`: `EventReportRateLimitedDetails` (`retryAfterSeconds` theo giới hạn chặn lâu nhất).
   */
  EVENT_REPORT_RATE_LIMITED: 'EVENT_REPORT_RATE_LIMITED',
  /**
   * Tài khoản Thành viên đã bị Owner khóa (`users.disabled_at`, Story 11.1, AD-26): `MemberAccountGuard` trả mã này và xóa
   * session vừa dùng. Web xóa cache và về màn đăng nhập với "Tài khoản đã bị khóa. Liên hệ BTC."
   */
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  /**
   * Id hay tên đăng nhập không phải Tài khoản Thành viên chưa xóa của BTC trong đường dẫn (`memberAccountScope`, AD-13):
   * tài khoản lạ, của BTC khác, của `owner_account` hay đã xóa — một mã, một câu.
   */
  MEMBER_ACCOUNT_NOT_FOUND: 'MEMBER_ACCOUNT_NOT_FOUND',
  /** Tên đăng nhập đã có, kể cả của tài khoản đã xóa (tên đã xóa không dùng lại, AD-19). Story 11.2. */
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  /** Tiền tố tên đăng nhập đã thuộc BTC khác (kể cả khi vỡ unique lúc commit). Story 11.2. */
  USERNAME_PREFIX_TAKEN: 'USERNAME_PREFIX_TAKEN',
  /** BTC đã chốt tiền tố mà request gửi tiền tố khác. `details.prefix`: tiền tố đã chốt. Story 11.2. */
  USERNAME_PREFIX_LOCKED: 'USERNAME_PREFIX_LOCKED',
  /** BTC đã có `MEMBER_ACCOUNTS_PER_ORG` Tài khoản Thành viên chưa xóa. Story 11.2. */
  MEMBER_ACCOUNT_LIMIT: 'MEMBER_ACCOUNT_LIMIT',
  /**
   * Tạo Tài khoản Thành viên quá nhanh (Story 11.2): vượt `MEMBER_ACCOUNT_CREATE_LIMITS` theo Owner. Không tạo gì. Response
   * mang header `Retry-After`; `details`: `RateLimitedDetails`.
   */
  RATE_LIMITED: 'RATE_LIMITED',
  /**
   * Quyền cấp Sự kiện (ngoài Soát vé) của người không phải Owner đã hết: quá `accessEndsAt` + `MEMBER_GRACE_DAYS`
   * (AD-14, AD-26). `details.permission`. Story 11.4.
   */
  EVENT_ACCESS_EXPIRED: 'EVENT_ACCESS_EXPIRED',
  /** Gán, khôi phục hay thêm một quyền đã hết hạn ở Sự kiện (AD-26). `details.permission`. Story 11.4. */
  EVENT_ACCESS_WINDOW_CLOSED: 'EVENT_ACCESS_WINDOW_CLOSED',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const errorCodeSchema = z.enum(ErrorCode);

/** `details` của lỗi `RATE_LIMITED`: số giây phải chờ (cũng ở header `Retry-After`). */
export const RateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type RateLimitedDetails = z.infer<typeof RateLimitedDetails>;

/** Dạng lỗi HTTP duy nhất: `{ "error": { "code", "message", "details" } }`. */
export const ErrorResponse = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.unknown().nullable(),
  }),
});

export type ErrorResponse = z.infer<typeof ErrorResponse>;
