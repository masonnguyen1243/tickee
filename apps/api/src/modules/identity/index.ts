// Mô-đun `identity`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
/*
 * Hàm ghi tài khoản `attachEmail`, `setLoginPhone`, `lockLoginPhone`, `revokeOtherSessions`: CHỈ `organizer` được gọi
 * (đổi số liên hệ đồng thời là đổi số đăng nhập của Owner; nhận lời mời qua email gắn email của lời mời). Giữ hàm tự do vì
 * chúng chạy trong transaction của người gọi cùng khóa dòng của BTC, nên không qua cổng (cổng sẽ phải đi qua DI chỉ để
 * bọc một lời gọi). Người gọi được khóa bằng test trong `test/dependency-rules.test.ts` (dependency-cruiser chỉ nhìn
 * được file, không nhìn được tên import). Thêm người gọi mới phải sửa test đó và cân nhắc lại thứ tự khóa (xem
 * `lockLoginPhone`).
 */
export {
  attachEmail,
  createAccount,
  findAccountByIdentifier,
  lockLoginPhone,
  revokeAllSessions,
  revokeOtherSessions,
  setLoginPhone,
  setPassword,
  setPasswordWithDefaultHash,
  verifyPassword,
  type CreateAccountInput,
} from './accounts.js';
export type { Auth } from './auth.js';
export { realEmailOf } from './internal-email.js';
export { clearSignInLockouts, clearSignInLockoutsOfUser } from './sign-in-rate-limit.js';
// Lệnh vòng đời Tài khoản Thành viên (Story 11.2): chỉ `flows/member-accounts.flow.ts` gọi, trong `tx` đã kiểm Owner và
// khóa theo thứ tự toàn cục. Phần cần Better Auth hay khóa bí mật đi qua `MemberAccountPort`.
export {
  createMemberAccountRow,
  disableMemberAccount,
  enableMemberAccount,
  markMemberAccountDeleted,
  memberAccountByIdempotencyKey,
  memberAccountUsernamesOf,
  resetMemberAccountPassword,
  type CreatedMemberAccount,
  type MemberAccountRow,
  type MemberAccountRows,
} from './member-account-commands.js';
export { MemberAccountPort } from './member-account-port.js';
// Tài khoản Thành viên (Story 11.1, AD-13, AD-30): scope cho mọi đọc/ghi trong request, khóa dòng cho lệnh ghi ở `flows`,
// read model trạng thái cho `event-access.effectivePermissions`, loại tài khoản cho `flows.acceptOwnershipTransfer`.
// Story 11.3: khóa theo tên đăng nhập (gán), ô chọn tài khoản và hồ sơ chủ dòng `event_members` cho `flows`.
export {
  accountKindOf,
  lockMemberAccount,
  lockMemberAccountByUsername,
  memberAccountNotFound,
  memberAccountProfilesOf,
  memberAccountScope,
  memberAccountsForAssignment,
  memberAccountStatesOf,
  type AssignableMemberAccount,
  type LockedMemberAccount,
  type MemberAccountProfile,
  type MemberAccountState,
} from './member-accounts.js';
export { IdentityRegistrationPort, IdentityRegistrationPortModule } from './registration-port.js';
export { ConsentExempt } from './consent.guard.js';
export { forwardSetCookies } from './cookies.js';
export { IdentityJanitorModule } from './identity-janitor.js';
export { IdentityModule } from './identity.module.js';
export type { IdentityConfig } from './identity.config.js';
export {
  assertReauth,
  assertReauthGroup,
  consumeReauth,
  reauthProof,
  type ReauthProof,
  type SessionRequest,
} from './reauth.service.js';
export { findOrCreateUserByEmail, findUserIdByEmail, findUserIdByPhone, setPlatformAdmin, userContacts, type UserContact } from './user-directory.js';
/**
 * Route không bắt buộc đăng nhập (`SessionGuard` vẫn tra session): ẩn danh vẫn qua; có session thì gắn `req.user`, và
 * guard đồng ý NĐ 13 vẫn áp. Xuất lại ở đây vì nơi khác không được import Better Auth (AD-19).
 */
export { AllowAnonymous, OptionalAuth } from '@thallesp/nestjs-better-auth';
