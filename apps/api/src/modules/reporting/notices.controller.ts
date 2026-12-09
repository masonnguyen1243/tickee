import { Controller, Get, Inject } from '@nestjs/common';
import { DASHBOARD_EVENT_PERMISSIONS, type StatusNotice } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { NoticesService } from './notices.service.js';

/**
 * Thông báo trạng thái của một BTC cho dải `status-banner` đầu dashboard. Owner thấy mọi thông báo; Thành viên Sự kiện có
 * quyền dashboard thấy thông báo gắn một Sự kiện khi có quyền thông báo đó khai báo ở đúng Sự kiện ấy, và ba nhóm thông báo
 * cấp BTC đang chặn việc (BTC bị khóa, dịch vụ thanh toán tạm ngưng, chưa liên kết tài khoản nhận tiền; Story 10.5).
 */
@Controller('orgs/:orgId')
export class NoticesController {
  constructor(@Inject(NoticesService) private readonly notices: NoticesService) {}

  @Get('notices')
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  list(@Access() ctx: AccessContext): Promise<StatusNotice[]> {
    return this.notices.notices(ctx);
  }
}
