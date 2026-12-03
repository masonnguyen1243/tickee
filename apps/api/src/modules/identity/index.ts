// Mô-đun `identity`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
export {
  attachEmail,
  createAccount,
  findAccountByIdentifier,
  revokeAllSessions,
  setLoginPhone,
  setPassword,
  setPasswordWithDefaultHash,
  verifyPassword,
  type CreateAccountInput,
} from './accounts.js';
export type { Auth } from './auth.js';
export { realEmailOf } from './internal-email.js';
export { clearSignInLockoutsOfUser } from './sign-in-rate-limit.js';
export { IdentityRegistrationPort, IdentityRegistrationPortModule } from './registration-port.js';
export type { RegisterRateLimiter } from './register-rate-limit.js';
export { ConsentExempt } from './consent.guard.js';
export { forwardSetCookies } from './cookies.js';
export { IdentityJanitorModule } from './identity-janitor.js';
export { IdentityModule } from './identity.module.js';
export type { IdentityConfig } from './identity.config.js';
export {
  assertReauth,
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
