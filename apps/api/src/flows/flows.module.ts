import { Module } from '@nestjs/common';
import { EventModule } from '../modules/event/index.js';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { EventPayoutQueues } from '../modules/organizer/index.js';
import { EventCancelledQueues, EventChangeEmailQueues } from '../modules/ordering/index.js';
import { SheetRowChangedQueues } from '../modules/ticketing/index.js';
import { CheckerInviteAcceptanceController } from './checker-invite.controller.js';
import { CheckersListController } from './checkers.controller.js';
import { CheckinLookupController } from './checkin-lookup.controller.js';
import { CheckinScanController } from './checkin-scan.controller.js';
import { EventCancelController } from './event-cancel.controller.js';
import { EventEditController } from './event-edit.controller.js';
import { EventPayoutController } from './event-payout.controller.js';
import { MemberRemovalController } from './member-removal.controller.js';
import { ModerationController } from './moderation.controller.js';
import { RegistrationController } from './registration.controller.js';
import { TicketTypesController } from './ticket-types.controller.js';

/**
 * Tầng flows (AD-25): controller của luồng ghi chạm từ hai mô-đun trở lên. Cần `DbModule` và `JobsModule` (toàn cục) ở
 * gốc DI; guard quyền (`@RequirePermission`) là guard toàn cục của `OrganizerModule`. Import `EventModule` để dùng
 * chung `PublicPageQueues` (revalidate trang Sự kiện công khai khi Hạng vé hoặc thông tin Sự kiện đổi). `EventChangeEmailQueues`
 * tạo queue email báo Người mua đổi giờ/địa điểm (Story 3.10) mà lệnh sửa Sự kiện enqueue vào. Xem trước và nhận lời mời
 * CTV (Story 5.2) ghép `checkin`, `event` và `organizer`. Quét Mã QR vé (Story 5.3) ghép `ticketing` (check-in, khóa QR
 * toàn cục `TICKET_QR_KEYS`), `identity` và `organizer` (tên, vai người quét trước). Tra tay và check-in tay (Story 5.5)
 * ghép `ordering` (Đơn khớp SĐT/email), `ticketing` và bộ đếm tra tay của `checkin` (`CheckinLookupRateLimiter`, toàn
 * cục từ `CheckinLookupLimitModule`). Danh sách CTV của Sự kiện (Story 5.6) ghép `checkin`, `event` và `identity` (tên,
 * email). Đăng ký (`POST /v1/identity/register`) ghép `identity` (tài khoản, session, giới hạn IP) và `organizer` (BTC,
 * merchant con). `SheetRowChangedQueues` tạo queue `sheet_row_changed` (Story 6.5) mà hai luồng check-in enqueue vào. Xóa Admin
 * (Story 6.6) ghép `organizer`, `checkin` (thu hồi CTV) và `integration` (kết nối Google Sheets người đó cấp chuyển mất
 * quyền); `SheetRevocationQueues` tạo queue email mất quyền mà luồng này enqueue vào. Hủy Sự kiện (Story 7.1) ghép `event`,
 * `ordering` và `ticketing`; `EventCancelledQueues` tạo queue job gốc `ordering.event-cancelled` mà lệnh hủy enqueue vào.
 * Khóa/mở khóa Sự kiện hoặc BTC của Quản trị Tingee (Story 7.4) ghép `event`/`organizer` (cột khóa), `admin` (nhật ký) và
 * revalidate trang công khai; route dưới `/v1/admin` nên giới hạn IP của `AdminModule` vẫn áp (khớp theo đường dẫn).
 * Đổi tài khoản nhận tiền của Sự kiện (Owner, có xác nhận lại) ghép `identity` (xác nhận lại), `organizer` (kiểm tài khoản,
 * email cảnh báo qua `EventPayoutQueues`) và `event` (cột `payout_account_id`).
 */
@Module({
  imports: [EventModule],
  controllers: [
    TicketTypesController,
    EventEditController,
    EventPayoutController,
    EventCancelController,
    CheckerInviteAcceptanceController,
    CheckersListController,
    CheckinScanController,
    CheckinLookupController,
    MemberRemovalController,
    ModerationController,
    RegistrationController,
  ],
  providers: [
    EventChangeEmailQueues,
    EventCancelledQueues,
    EventPayoutQueues,
    SheetRowChangedQueues,
    SheetRevocationQueues,
  ],
})
export class FlowsModule {}
