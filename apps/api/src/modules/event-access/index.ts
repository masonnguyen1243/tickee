// Mô-đun `event-access`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
// Một hàm quyền duy nhất (Story 11.1, AD-30): mọi đọc quyền của người không phải Owner đi qua đây.
export {
  effectivePermissions,
  type EffectiveAccess,
  type EffectiveEventWindow,
  type EventMemberRowState,
} from './effective-permissions.js';
export { EventAccessModule } from './event-access.module.js';
// Cổng quyền và đường ghi cần dòng thô của một người ở Sự kiện.
export { memberRowOf, memberStatusOf, type EventMemberState } from './event-members.js';
// Danh sách, thu hồi, khôi phục người Soát vé của Sự kiện (Story 5.6; Story 11.3 chuyển lệnh ghi sang
// `flows/checkers.flow.ts`): `flows` ghép tên của `identity`, kiểm lại người thực hiện và khóa tài khoản chủ dòng.
export {
  checkerNotFound,
  eventMemberNotScanner,
  isScannerSet,
  scannersOf,
  setScannerStatus,
  type ScannerRow,
  type ScannerStatusChange,
} from './event-members.js';
// `GET /v1/me/memberships` (`flows.listMemberships`): Sự kiện mà một người là thành viên `active`.
export { activeMembershipsOfUser, type ActiveMembershipRow } from './event-members.js';
// Tên trong lịch sử của Tài khoản Thành viên của BTC, kể cả bị thu hồi, khóa hay xóa (`reporting`, `integration`).
export { eventMemberNamesOf } from './event-members.js';
// Người cấp Google Sheets (`integration`): Owner hoặc thành viên có `event.edit`, đọc bằng `memberStatusOf` ở trên.
// Khóa và xóa mọi dòng của một người trong BTC (`flows.acceptOwnershipTransfer`, Story 10.5-a).
export { deleteMembersOfUser, lockMembersOfUser } from './event-members.js';
// Tab Thành viên của Owner (Story 10.2): `flows/event-members.flow.ts`.
// Story 11.3: gán Tài khoản Thành viên, đọc dòng trước khi khóa, chặn tự sửa.
// Story 11.4: không mở lại quyền đã hết (gán, khôi phục, sửa quyền).
export {
  assertAccessWindowOpen,
  eventAccessWindowClosed,
  firstExpiredPermission,
  memberAccessWindowOf,
  type AccessWindowEvent,
} from './event-members.js';
export {
  assignMember,
  eventMemberAssigned,
  eventMemberOf,
  eventMemberUserIdsOf,
  selfMemberChangeForbidden,
  type AssignMemberResult,
} from './event-members.js';
export {
  eventMemberNotFound,
  eventMemberRevoked,
  eventMembersOf,
  eventMembersOfOrganization,
  eventMemberUserOf,
  restoreEventMember,
  revokeMemberOfEvent,
  setEventMemberPermissions,
  type EventMemberRow,
  type OrganizationEventMemberRow,
  type PermissionChange,
} from './event-members.js';
