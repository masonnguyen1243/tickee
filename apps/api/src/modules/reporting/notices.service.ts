import { Inject, Injectable } from '@nestjs/common';
import {
  DASHBOARD_EVENT_PERMISSIONS,
  ErrorCode,
  isEventPermission,
  MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES,
  NOTIFICATION_CATALOG,
  PAYMENT_SERVICE_NOTICE_CODES,
  PaymentServiceReason,
  PaymentServiceStatus,
  Permission,
  sortStatusNotices,
  StatusNoticeCode,
  StatusNoticeScope,
  StatusNoticeSeverity,
  type StatusNotice,
} from '@tickee/contracts';
import { inEventScope, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { lockedEventsOfOrganization, ticketEventsByIds, type LockedEventOfOrganization } from '../event/index.js';
import { revokedSheetConnectionsOf, type RevokedSheetConnection } from '../integration/index.js';
import {
  organizationCreatedAtOf,
  organizationLockOf,
  paymentServiceStateOf,
  payoutAccountStatusOf,
  tokenAlertStateOf,
  type OrganizationLock,
  type PaymentServiceRow,
  type PayoutAccountState,
  type TokenAlertRow,
} from '../organizer/index.js';

/** Token DI của cấu hình `notices`. */
export const NOTICES_SETTINGS = Symbol('NOTICES_SETTINGS');

export interface NoticesSettings {
  /**
   * Portal Tingee ứng với `TINGEE_BASE_URL` (link "Mua thêm Token" của banner hết Token, Story 4.2, và banner Token dưới
   * ngưỡng, Story 4.5-b).
   */
  tingeePortalUrl: string;
}

/** Phạm vi của người xem: BTC, và các Sự kiện họ thấy được (`eventScope`; Owner thấy mọi thứ). */
export type OrganizationNoticeScope = Pick<AccessContext, 'organizationId' | 'isOwner' | 'eventPermissions'>;

/*
 * Mỗi thông báo khai báo quyền cần để thấy (`permissions`, đủ một; Story 10.5, AD-26). Owner có mọi quyền. Người không
 * phải Owner (`visibleTo`): thông báo gắn một Sự kiện cần quyền đó ở đúng Sự kiện ấy; thông báo cấp BTC khai báo quyền cấp
 * BTC nên họ không thấy, trừ ba nhóm đang chặn việc (`MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES`).
 */

/** BTC bị khóa: Owner đọc BTC. */
const ORGANIZATION_LOCK_PERMISSIONS: Permission[] = [Permission.ORG_READ];
/** Sự kiện bị khóa: một quyền dashboard bất kỳ ở Sự kiện đó. */
const EVENT_LOCK_PERMISSIONS: Permission[] = [...DASHBOARD_EVENT_PERMISSIONS];
/** Tài khoản nhận tiền và dịch vụ thanh toán: việc của người quản lý tài khoản nhận tiền (Owner). */
const PAYOUT_PERMISSIONS: Permission[] = [Permission.PAYOUT_ACCOUNT_MANAGE];

/** Sự kiện mà thông báo gắn vào (`data.eventId`); thông báo cấp BTC → `null`. */
const eventIdOf = (notice: StatusNotice): string | null =>
  typeof notice.data.eventId === 'string' ? notice.data.eventId : null;

/**
 * Thông báo khóa (Story 7.4): BTC bị khóa → `ORGANIZATION_LOCKED` (`data.reason`); mỗi Sự kiện bị khóa còn bán được nếu
 * mở khóa (chưa hủy, chưa kết thúc; Quyết định 7) → một `EVENT_LOCKED` (`data = { eventId, eventName, reason }`, khóa
 * trước đứng trước). Danger, chặn bán, không đóng được; khóa BTC: Owner, và thành viên có quyền dashboard (câu dành cho
 * thành viên); khóa Sự kiện: Owner và thành viên có một quyền dashboard ở Sự kiện đó; `version` = lúc khóa (khóa lại sau khi mở là lần mới). Lý do chỉ ở đây (trang công khai, Người mua và
 * `EventDetail` không có); người khóa và nhật ký không bao giờ ra bề mặt BTC.
 */
function lockNotices(
  organizationLock: OrganizationLock | null,
  lockedEvents: readonly LockedEventOfOrganization[],
): StatusNotice[] {
  const notices: StatusNotice[] = [];
  if (organizationLock) {
    notices.push({
      code: StatusNoticeCode.ORGANIZATION_LOCKED,
      severity: StatusNoticeSeverity.DANGER,
      blocking: true,
      dismissible: false,
      scope: StatusNoticeScope.ORGANIZATION,
      permissions: ORGANIZATION_LOCK_PERMISSIONS,
      data: { reason: organizationLock.reason },
      version: organizationLock.lockedAt.toISOString(),
    });
  }
  for (const event of lockedEvents) {
    notices.push({
      code: StatusNoticeCode.EVENT_LOCKED,
      severity: StatusNoticeSeverity.DANGER,
      blocking: true,
      dismissible: false,
      scope: StatusNoticeScope.EVENT,
      permissions: EVENT_LOCK_PERMISSIONS,
      data: { eventId: event.id, eventName: event.name, reason: event.lock.reason },
      version: event.lock.lockedAt.toISOString(),
    });
  }
  return notices;
}

/**
 * Thông báo của trục tài khoản nhận tiền: BTC không có tài khoản nhận tiền hiện hành nào (chưa kết nối Tingee, kết nối
 * rồi nhưng chưa chọn tài khoản, hoặc đã hủy liên kết hết) → `PAYOUT_ACCOUNT_NOT_LINKED` (danger, chặn bán Vé có phí);
 * có ít nhất một → không có. `version` là lúc tài khoản cuối cùng bị hủy (chưa từng có tài khoản thì là lúc tạo BTC).
 * Web chọn câu theo người xem (Owner có nút "Liên kết ngay"; thành viên thấy câu "Nhờ Owner…", không nút).
 */
function payoutNotices(state: PayoutAccountState, organizationCreatedAt: Date): StatusNotice[] {
  if (state.status === 'linked') return [];
  return [
    {
      code: StatusNoticeCode.PAYOUT_ACCOUNT_NOT_LINKED,
      severity: StatusNoticeSeverity.DANGER,
      blocking: true,
      dismissible: false,
      scope: StatusNoticeScope.ORGANIZATION,
      permissions: PAYOUT_PERMISSIONS,
      data: {},
      version: (state.changedAt ?? organizationCreatedAt).toISOString(),
    },
  ];
}

/**
 * Thông báo của trục dịch vụ thanh toán (Story 4.2, AD-32): BTC `suspended` → đúng một mã theo lý do
 * (`PAYMENT_SERVICE_NOTICE_CODES`; danger, chặn bán, không đóng được; Owner, và thành viên có quyền dashboard bằng câu dành cho thành viên); `active` → không có. Mã hết Token
 * kèm `data.tingeePortalUrl` (portal Tingee để mua thêm Token). `version` = lúc bắt đầu ngắt kèm lý do: đổi khi trạng
 * thái gốc đổi.
 */
function paymentServiceNotices(state: PaymentServiceRow, tingeePortalUrl: string): StatusNotice[] {
  if (state.status !== PaymentServiceStatus.SUSPENDED || !state.reason || !state.since) return [];
  return [
    {
      code: PAYMENT_SERVICE_NOTICE_CODES[state.reason],
      severity: StatusNoticeSeverity.DANGER,
      blocking: true,
      dismissible: false,
      scope: StatusNoticeScope.ORGANIZATION,
      permissions: PAYOUT_PERMISSIONS,
      data: state.reason === PaymentServiceReason.TOKEN ? { tingeePortalUrl } : {},
      version: `${state.since.toISOString()}:${state.reason}`,
    },
  ];
}

/**
 * Thông báo Token dưới ngưỡng cảnh báo (Story 4.5-b): BTC có mốc vượt ngưỡng (`token_below_threshold_since`) →
 * `TOKEN_BELOW_THRESHOLD` (warning, không chặn bán, đóng được; quyền theo danh mục thông báo: `token.view`, chỉ Owner), `version` =
 * mốc vượt ngưỡng (lần vượt mới thì banner đã đóng hiện lại), `data.tingeePortalUrl` để "Mua thêm Token". BTC đang Tạm
 * ngừng bán vì hết Token → không có (banner danger của 4.2 đã báo).
 */
function tokenAlertNotices(
  alert: TokenAlertRow,
  paymentService: PaymentServiceRow | null,
  tingeePortalUrl: string,
): StatusNotice[] {
  if (!alert.since) return [];
  if (paymentService?.status === PaymentServiceStatus.SUSPENDED && paymentService.reason === PaymentServiceReason.TOKEN) {
    return [];
  }
  const notification = NOTIFICATION_CATALOG.token_below_threshold;
  return [
    {
      code: notification.noticeCode,
      severity: StatusNoticeSeverity.WARNING,
      blocking: false,
      dismissible: true,
      scope: StatusNoticeScope.ORGANIZATION,
      permissions: [notification.permission],
      data: { tingeePortalUrl },
      version: alert.since.toISOString(),
    },
  ];
}

/**
 * Thông báo mất quyền Google Sheets (Story 6.6): mỗi kết nối `auth_revoked` → một `SHEETS_AUTH_REVOKED` (warning, không
 * chặn bán, đóng được; quyền theo danh mục thông báo: `event.edit`, tức Owner và thành viên có quyền Sửa Sự kiện ở Sự kiện
 * đó), `data = { eventId, eventName }` (hành động "Kết
 * nối lại" tới tab Cài đặt của Sự kiện), `version` = lúc mất quyền: mỗi banner một khóa đóng, mất quyền lần mới thì hiện
 * lại. Thứ tự theo lúc mất quyền. Sự kiện không còn (hay của BTC khác) → bỏ qua.
 */
function sheetsAuthRevokedNotices(
  revoked: readonly RevokedSheetConnection[],
  eventNames: ReadonlyMap<string, string>,
): StatusNotice[] {
  const notification = NOTIFICATION_CATALOG.sheets_auth_revoked;
  return revoked.flatMap((connection) => {
    const eventName = eventNames.get(connection.eventId);
    if (eventName === undefined) return [];
    return [
      {
        code: notification.noticeCode,
        severity: StatusNoticeSeverity.WARNING,
        blocking: false,
        dismissible: true,
        scope: StatusNoticeScope.EVENT,
        permissions: [notification.permission],
        data: { eventId: connection.eventId, eventName },
        version: connection.authRevokedAt.toISOString(),
      },
    ];
  });
}

/**
 * Khóa của `data` mà thành viên được nhận ở thông báo cấp BTC (danh sách cho phép): lý do khóa. Mọi khóa khác (vd. link
 * portal Tingee cho nút của Owner, hay khóa thêm về sau) mặc định không trả cho thành viên.
 */
const MEMBER_ORGANIZATION_DATA_KEYS = ['reason'];

/**
 * Thông báo `notice` như người xem `scope` được thấy (Story 10.5, AD-13, AD-26); không được thấy → rỗng.
 * - Owner: mọi thông báo, nguyên vẹn.
 * - Gắn một Sự kiện (`data.eventId`): cần một trong các quyền cấp Sự kiện của thông báo ở đúng Sự kiện đó (`EVENT_LOCKED`:
 *   một quyền dashboard bất kỳ; `SHEETS_AUTH_REVOKED`: `event.edit`); thông báo không khai báo quyền cấp Sự kiện nào thì
 *   chỉ Owner thấy.
 * - Cấp BTC: chỉ ba nhóm đang chặn việc (`MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES`), khi người xem có quyền dashboard ở
 *   ít nhất một Sự kiện của BTC; `data` chỉ giữ các khóa trong `MEMBER_ORGANIZATION_DATA_KEYS` (web hiện câu "Nhờ
 *   Owner…", không nút).
 *   Token dưới ngưỡng không hiện.
 */
function visibleTo(scope: OrganizationNoticeScope, notice: StatusNotice): StatusNotice[] {
  if (scope.isOwner) return [notice];
  const eventId = eventIdOf(notice);
  if (eventId !== null) {
    const eventPermissions = notice.permissions.filter(isEventPermission);
    if (eventPermissions.length === 0) return [];
    return inEventScope(scope, eventPermissions, eventId) ? [notice] : [];
  }
  if (!MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES.includes(notice.code)) return [];
  const hasDashboard = [...scope.eventPermissions.values()].some((held) =>
    held.some((permission) => DASHBOARD_EVENT_PERMISSIONS.includes(permission)),
  );
  if (!hasDashboard) return [];
  const data = Object.fromEntries(Object.entries(notice.data).filter(([key]) => MEMBER_ORGANIZATION_DATA_KEYS.includes(key)));
  return [{ ...notice, data }];
}

/**
 * `reporting.notices(scope)` (AD-34): nguồn duy nhất cho `status-banner` của dashboard. Chỉ đọc qua read model của mô-đun
 * sở hữu (khóa BTC, tài khoản nhận tiền, dịch vụ thanh toán, cảnh báo Token: `organizer`; kết nối Google
 * Sheets mất quyền: `integration`; tên Sự kiện, Sự kiện bị khóa: `event`); Owner nhận mọi thông báo, Thành viên Sự kiện
 * nhận theo `visibleTo`; sắp theo `STATUS_NOTICE_PRIORITY`.
 */
@Injectable()
export class NoticesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(NOTICES_SETTINGS) private readonly settings: NoticesSettings,
  ) {}

  async notices(scope: OrganizationNoticeScope): Promise<StatusNotice[]> {
    const organizationCreatedAt = await organizationCreatedAtOf(this.db.orm, scope);
    // Guard đã xác nhận thành viên; BTC biến mất giữa chừng thì coi như không còn là thành viên.
    if (!organizationCreatedAt) throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');
    const payout = await payoutAccountStatusOf(this.db.orm, scope);
    const paymentService = await paymentServiceStateOf(this.db.orm, scope);
    const tokenAlert = await tokenAlertStateOf(this.db.orm, scope);
    const revokedSheets = await revokedSheetConnectionsOf(this.db.orm, scope);
    const eventNames = await this.eventNamesOf(scope, revokedSheets);
    const organizationLock = await organizationLockOf(this.db.orm, scope);
    const lockedEvents = await lockedEventsOfOrganization(this.db.orm, scope);
    const { tingeePortalUrl } = this.settings;
    const all = [
      ...lockNotices(organizationLock, lockedEvents),
      ...(paymentService ? paymentServiceNotices(paymentService, tingeePortalUrl) : []),
      ...payoutNotices(payout, organizationCreatedAt),
      ...sheetsAuthRevokedNotices(revokedSheets, eventNames),
      ...(tokenAlert ? tokenAlertNotices(tokenAlert, paymentService, tingeePortalUrl) : []),
    ];
    return sortStatusNotices(all.flatMap((notice) => visibleTo(scope, notice)));
  }

  /** Tên Sự kiện của các kết nối mất quyền, chỉ Sự kiện của BTC trong `scope` (một truy vấn; rỗng → không chạm DB). */
  private async eventNamesOf(
    scope: OrganizationNoticeScope,
    revoked: readonly RevokedSheetConnection[],
  ): Promise<Map<string, string>> {
    const events = await ticketEventsByIds(
      this.db.orm,
      revoked.map((connection) => connection.eventId),
    );
    return new Map(
      [...events.values()]
        .filter((event) => event.organizationId === scope.organizationId)
        .map((event) => [event.id, event.name]),
    );
  }
}
