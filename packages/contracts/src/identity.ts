import { z } from 'zod';
import {
  ContactAddress,
  ContactEmail,
  ContactPhone,
  OrganizationName,
  isInternalEmailAddress,
} from './organizer/organization.js';
import { eventPermissionsSchema } from './organizer/roles.js';
import { AccountKind, MemberDisplayName, USERNAME, UsernameName, UsernamePrefix } from './member-accounts.js';

/** Thông số mã email (đặt lại mật khẩu) dùng chung web và api (AD-19). */
export const OTP_LENGTH = 6;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_AFTER_SECONDS = 60;
/** Quá số lần nhập sai này trong 24 giờ (cộng dồn qua các mã) thì email bị khóa gửi và xác minh. */
export const OTP_DAILY_FAILURE_LIMIT = 15;
export const OTP_FAILURE_WINDOW_SECONDS = 24 * 60 * 60;

/** Email chuẩn hóa: bỏ khoảng trắng hai đầu, chữ thường. */
export const EmailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .refine((email) => !isInternalEmailAddress(email), 'Email không hợp lệ.');

export const OtpCode = z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`));

/** Kết quả xin mã (đặt lại mật khẩu): chờ chừng này giây mới xin được mã mới. */
const OtpResendResponse = z.object({ resendAfterSeconds: z.number().int().positive() });

// ---------------------------------------------------------------------------------------------------------------
// Mật khẩu và đăng nhập bằng mật khẩu
// ---------------------------------------------------------------------------------------------------------------

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** Thông báo hiện cho người dùng khi mật khẩu mới không đạt quy tắc. */
export const PASSWORD_RULE_MESSAGE = `Mật khẩu từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự, có ít nhất một chữ in hoa và một ký tự đặc biệt.`;

/**
 * Quy tắc mật khẩu MỚI (đăng ký, đặt lại, đổi): 8 đến 128 ký tự, ít nhất một chữ in hoa và một ký tự đặc biệt (không
 * phải chữ, số hay khoảng trắng). Đăng nhập và xác nhận lại KHÔNG áp quy tắc này lên mật khẩu nhập vào.
 */
export const Password = z
  .string()
  .min(PASSWORD_MIN, PASSWORD_RULE_MESSAGE)
  .max(PASSWORD_MAX, PASSWORD_RULE_MESSAGE)
  .regex(/\p{Lu}/u, PASSWORD_RULE_MESSAGE)
  .regex(/[^\p{L}\p{N}\s]/u, PASSWORD_RULE_MESSAGE);

/**
 * `POST /v1/identity/sign-in` — `identifier` là số điện thoại, email hoặc tên đăng nhập. Mật khẩu không bị cắt hay chuẩn
 * hóa.
 */
export const SignInRequest = z.object({
  identifier: z.string().min(1).max(254),
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type SignInRequest = z.input<typeof SignInRequest>;

export const SignInResponse = z.object({ consentRequired: z.boolean() });
export type SignInResponse = z.infer<typeof SignInResponse>;

/** Dạng của một `identifier` đăng nhập đã phân loại. */
export type SignInIdentifier =
  | { kind: 'email'; value: string }
  | { kind: 'phone'; value: string }
  | { kind: 'username'; value: string };

/**
 * Phân loại `identifier` (AD-19): bỏ khoảng trắng hai đầu, chữ thường, rồi theo thứ tự — có `@` → email (chuẩn hóa như
 * `EmailAddress`, miền nội bộ bị loại); khớp `ContactPhone` → số điện thoại; khớp `USERNAME` → tên đăng nhập; còn lại →
 * `null`. `member_account` chỉ đăng nhập qua nhánh `username`, tài khoản loại khác chỉ qua hai nhánh kia.
 */
export function parseSignInIdentifier(raw: string): SignInIdentifier | null {
  const value = raw.trim().toLowerCase();
  if (value.includes('@')) {
    const email = EmailAddress.safeParse(value);
    return email.success ? { kind: 'email', value: email.data } : null;
  }
  const phone = ContactPhone.safeParse(value);
  if (phone.success) return { kind: 'phone', value: phone.data };
  return USERNAME.test(value) ? { kind: 'username', value } : null;
}

/**
 * `POST /v1/identity/register`: tạo tài khoản, BTC (Owner) và merchant con trong một bước. `phone` là số đăng nhập và
 * cũng là số liên hệ của BTC; `email` tùy chọn; `consent` bắt buộc là `true` (đồng ý NĐ 13).
 */
export const RegisterRequest = z.object({
  name: OrganizationName,
  phone: ContactPhone,
  email: z
    .union([z.string().regex(/^\s*$/).transform(() => null), ContactEmail])
    .nullish()
    .transform((v) => v ?? null),
  address: z
    .union([z.string().regex(/^\s*$/).transform(() => null), ContactAddress])
    .nullish()
    .transform((v) => v ?? null),
  password: Password,
  consent: z.literal(true),
});
export type RegisterRequest = z.input<typeof RegisterRequest>;

export const RegisterResponse = z.object({ organizationId: z.uuid() });
export type RegisterResponse = z.infer<typeof RegisterResponse>;

/** Tên người được mời: bỏ khoảng trắng hai đầu, 1–100 ký tự. */
export const INVITED_NAME_MAX = 100;
const InvitedName = z.string().trim().min(1).max(INVITED_NAME_MAX);

const InvitedEmail = z
  .union([z.string().regex(/^\s*$/).transform(() => null), ContactEmail])
  .nullish()
  .transform((v) => v ?? null);

const InviteToken = z.string().min(1).max(256);

/**
 * `POST /v1/identity/register-invited`: người mở link mời tạo tài khoản ngay trên trang lời mời, không tạo BTC. Hai
 * dạng, phân biệt bằng trường token (phải có đúng một trong hai):
 * - `checkerInviteToken`: link soát vé chung; `email` tùy chọn.
 * - `eventInvitationToken`: lời mời Sự kiện qua email (Story 10.2); KHÔNG gửi `email` (tài khoản tạo với email của lời
 *   mời). Email đó đã có tài khoản → `409 EMAIL_IN_USE`.
 * Một object phẳng (không phải union) để lỗi của từng ô giữ đúng `path` của ô đó.
 */
export const RegisterInvitedRequest = z
  .strictObject({
    checkerInviteToken: InviteToken.optional(),
    eventInvitationToken: InviteToken.optional(),
    name: InvitedName,
    phone: ContactPhone,
    email: InvitedEmail,
    password: Password,
    consent: z.literal(true),
  })
  .superRefine((value, ctx) => {
    if ((value.checkerInviteToken === undefined) === (value.eventInvitationToken === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [value.checkerInviteToken === undefined ? 'checkerInviteToken' : 'eventInvitationToken'],
        message: 'Cần đúng một trong hai: checkerInviteToken hoặc eventInvitationToken.',
      });
    }
    if (value.eventInvitationToken !== undefined && value.email !== null) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Lời mời Sự kiện dùng email của lời mời.' });
    }
  });
export type RegisterInvitedRequest = z.input<typeof RegisterInvitedRequest>;

/**
 * Kết quả `register-invited` (201): Sự kiện vừa vào. `eventInvitation` có khi đăng ký bằng `eventInvitationToken`
 * (hình dạng `AcceptedEventInvitation`: tên Sự kiện, BTC, tập quyền).
 */
export const RegisterInvitedResponse = z.object({
  eventId: z.uuid(),
  eventInvitation: z
    .object({
      eventId: z.uuid(),
      eventName: z.string(),
      organizationId: z.uuid(),
      organizationName: z.string(),
      permissions: eventPermissionsSchema,
    })
    .optional(),
});
export type RegisterInvitedResponse = z.infer<typeof RegisterInvitedResponse>;

/** `details` của lỗi `REGISTER_RATE_LIMITED`. */
export const RegisterRateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type RegisterRateLimitedDetails = z.infer<typeof RegisterRateLimitedDetails>;

/**
 * `details` của lỗi `EMAIL_IN_USE` CHỈ khi đăng ký theo lời mời gắn email (người gọi đã chứng minh sở hữu token của
 * lời mời nên gợi ý không lộ thêm gì; đăng ký bằng `eventInvitationToken`, Story 10.2): `sign_in` = email có tài khoản đăng nhập được, hãy đăng nhập; `reset_password` =
 * tài khoản cũ chưa có mật khẩu, hãy dùng "Quên mật khẩu". `POST /v1/identity/register` công khai không bao giờ kèm.
 */
export const EmailInUseDetails = z.strictObject({ resolution: z.enum(['sign_in', 'reset_password']) });
export type EmailInUseDetails = z.infer<typeof EmailInUseDetails>;

/**
 * Phạm vi của một lần tạm khóa đăng nhập: `account` — theo tài khoản (`identifier` hoặc user đã tra ra; Owner gỡ được cho
 * Tài khoản Thành viên); `ip` — theo mạng, không ai gỡ được.
 */
export const SignInLockScope = { ACCOUNT: 'account', IP: 'ip' } as const;
export type SignInLockScope = (typeof SignInLockScope)[keyof typeof SignInLockScope];

/** `details` của lỗi `SIGN_IN_LOCKED`. */
export const SignInLockedDetails = z.object({
  retryAfterSeconds: z.number().int().positive(),
  scope: z.enum(SignInLockScope),
});
export type SignInLockedDetails = z.infer<typeof SignInLockedDetails>;

const MeBase = {
  id: z.uuid(),
  /** `null` với tài khoản đăng ký không có email, và luôn `null` với Tài khoản Thành viên. */
  email: z.email().nullable(),
  /** Số điện thoại đăng nhập (10 số, bắt đầu `0`); `null` với tài khoản cũ chưa có số và với Tài khoản Thành viên. */
  phone: z.string().nullable(),
  name: z.string(),
  /** Thời điểm đồng ý NĐ 13 (ISO 8601); `null` = chưa đồng ý. */
  consentedAt: z.iso.datetime().nullable(),
};

/**
 * `GET /v1/identity/me`, cũng là kết quả của `POST /v1/identity/consent`. `kind` (AD-19): Tài khoản Thành viên
 * (`member_account`) có thêm tên đăng nhập, tên hiển thị và BTC sở hữu; `email` và `phone` luôn `null`.
 */
export const Me = z.discriminatedUnion('kind', [
  z.object({ ...MeBase, kind: z.enum([AccountKind.OWNER_ACCOUNT, AccountKind.BUYER_RECORD]) }),
  z.object({
    ...MeBase,
    kind: z.literal(AccountKind.MEMBER_ACCOUNT),
    username: z.string(),
    displayName: z.string(),
    organizationId: z.uuid(),
  }),
]);
export type Me = z.infer<typeof Me>;
/** `Me` của Tài khoản Thành viên. */
export type MemberAccountMe = Extract<Me, { kind: typeof AccountKind.MEMBER_ACCOUNT }>;
export const isMemberAccountMe = (me: Me): me is MemberAccountMe => me.kind === AccountKind.MEMBER_ACCOUNT;

/** `details` của lỗi `OTP_RATE_LIMITED`. */
export const OtpRateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type OtpRateLimitedDetails = z.infer<typeof OtpRateLimitedDetails>;

/** `details` của lỗi `OTP_LOCKED`. */
export const OtpLockedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type OtpLockedDetails = z.infer<typeof OtpLockedDetails>;

/** `details` của lỗi `OTP_INVALID`. */
export const OtpInvalidDetails = z.object({ remainingAttempts: z.number().int().min(1) });
export type OtpInvalidDetails = z.infer<typeof OtpInvalidDetails>;

/** Trang mặc định sau đăng nhập hoặc khi `returnTo` không hợp lệ. */
export const DEFAULT_RETURN_TO = '/';
/** Màn đăng nhập của web. */
export const LOGIN_PATH = '/dang-nhap';
/** Màn đồng ý NĐ 13 của web. */
export const CONSENT_PATH = '/dong-y';
/** Màn đăng ký BTC của web. */
export const REGISTER_PATH = '/dang-ky';
/** Lối vào của BTC: tài khoản chưa thuộc BTC nào (hoặc chưa biết BTC nào) thì ở đây, có BTC thì chuyển tới BTC đầu tiên. */
export const ORGANIZATIONS_PATH = '/btc';
/** Màn quên mật khẩu của web. */
export const FORGOT_PASSWORD_PATH = '/quen-mat-khau';

// Ký tự điều khiển, khoảng trắng và dấu `\`: trình duyệt bỏ qua hoặc đổi `\` thành `/`, có thể biến `/\t/x` thành `//x`.
const UNSAFE_RETURN_TO_CHARS = /[\u0000- \u007f\\]/;
const PROBE_ORIGIN = 'http://tickee.invalid';
/** Không quay về chính các màn trong luồng đăng nhập (tránh vòng lặp). */
const FLOW_PATHS = [LOGIN_PATH, CONSENT_PATH, REGISTER_PATH, FORGOT_PASSWORD_PATH];

/**
 * `returnTo` chỉ nhận đường dẫn nội bộ (chống open redirect): bắt đầu bằng `/`, không bắt đầu bằng `//` hoặc `/\`,
 * không có scheme, và khi phân giải vẫn ở cùng origin. Sai hoặc thiếu → `/`. Hợp lệ thì trả dạng đã chuẩn hóa
 * (`pathname + search + hash`): `/..//evil.com` chuẩn hóa thành `//evil.com` nên bị từ chối. Mọi đường dẫn dưới
 * màn đăng nhập/đồng ý (kể cả `/dang-nhap/`) không làm đích quay về để tránh vòng lặp.
 * Dùng chung web và api.
 */
export function safeReturnTo(raw: unknown): string {
  if (typeof raw !== 'string' || raw === '') return DEFAULT_RETURN_TO;
  if (!raw.startsWith('/') || raw.startsWith('//') || UNSAFE_RETURN_TO_CHARS.test(raw)) return DEFAULT_RETURN_TO;
  let url: URL;
  try {
    url = new URL(raw, PROBE_ORIGIN);
  } catch {
    return DEFAULT_RETURN_TO;
  }
  if (url.origin !== PROBE_ORIGIN || url.pathname.startsWith('//')) return DEFAULT_RETURN_TO;
  if (FLOW_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return DEFAULT_RETURN_TO;
  return `${url.pathname}${url.search}${url.hash}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Xác nhận lại trước thao tác nhạy cảm (Story 2.13): đổi nơi nhận tiền, đổi key Tingee, chuyển quyền Owner
// ---------------------------------------------------------------------------------------------------------------

/**
 * Header mang lần xác nhận lại (`ReauthGrant.reauthToken`) ở request thao tác nhạy cảm. Thiếu hay không còn hiệu lực →
 * 403 `REAUTH_REQUIRED`.
 */
export const REAUTH_HEADER = 'x-reauth-token';

/** Lần xác nhận lại hiệu lực chừng này giây và dùng một lần. */
export const REAUTH_TTL_SECONDS = 300;

/** Cách xác nhận lại: nhập mật khẩu của tài khoản. */
export const ReauthMethod = {
  PASSWORD: 'password',
} as const;
export type ReauthMethod = (typeof ReauthMethod)[keyof typeof ReauthMethod];

/** `details` của lỗi `REAUTH_REQUIRED`. */
export const ReauthRequiredDetails = z.object({ method: z.enum(ReauthMethod) });
export type ReauthRequiredDetails = z.infer<typeof ReauthRequiredDetails>;

/**
 * `POST /v1/identity/reauth`: mật khẩu hiện tại của tài khoản. Không áp quy tắc `Password` (mật khẩu cũ có thể không đạt
 * quy tắc mới); chỉ chặn chuỗi rỗng và quá dài.
 */
export const ReauthRequest = z.object({
  password: z.string().min(1).max(PASSWORD_MAX),
  /**
   * Thiếu: lần xác nhận dùng một lần như cũ. `member_accounts`: grant nhóm Tài khoản Thành viên (Story 11.2, AD-26) dùng
   * được nhiều lần trong `REAUTH_TTL_SECONDS` giây, cùng session, chỉ cho tạo, đặt lại mật khẩu và mở khóa Tài khoản
   * Thành viên; thao tác nhạy cảm khác không nhận grant này.
   */
  scope: z.enum(['member_accounts']).optional(),
});
export type ReauthRequest = z.input<typeof ReauthRequest>;

/**
 * Lần xác nhận lại: gửi `reauthToken` trong header `REAUTH_HEADER` của đúng một thao tác nhạy cảm trong cùng session,
 * trước `expiresAt` (`REAUTH_TTL_SECONDS` giây). Thao tác lỗi (vd. 404) thì lần xác nhận vẫn còn dùng được.
 */
export const ReauthGrant = z.object({
  reauthToken: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export type ReauthGrant = z.infer<typeof ReauthGrant>;

/** Phạm vi của grant nhóm (`ReauthRequest.scope`). */
export const ReauthScope = { MEMBER_ACCOUNTS: 'member_accounts' } as const;
export type ReauthScope = (typeof ReauthScope)[keyof typeof ReauthScope];

/** Xác nhận lại sai quá 5 lần liên tiếp: khóa xác nhận lại và đổi mật khẩu của tài khoản chừng này giây. */
export const REAUTH_LOCK_SECONDS = 15 * 60;
/** Số lần sai liên tiếp tới khi khóa. */
export const REAUTH_MAX_FAILURES = 5;

/** `details` của lỗi `REAUTH_LOCKED`. */
export const ReauthLockedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type ReauthLockedDetails = z.infer<typeof ReauthLockedDetails>;

// ---------------------------------------------------------------------------------------------------------------
// Đặt lại và đổi mật khẩu
// ---------------------------------------------------------------------------------------------------------------

/** Mã đặt lại mật khẩu: 6 số (`OTP_LENGTH`), hết hạn sau chừng này giây, tối đa `OTP_MAX_ATTEMPTS` lần nhập sai. */
export const PASSWORD_RESET_TTL_SECONDS = 300;

/** `POST /v1/identity/password-reset`: luôn 200 `PasswordResetResponse` dù email có tài khoản hay không. */
export const PasswordResetRequest = z.object({ email: EmailAddress });
export type PasswordResetRequest = z.input<typeof PasswordResetRequest>;
export const PasswordResetResponse = OtpResendResponse;
export type PasswordResetResponse = z.infer<typeof PasswordResetResponse>;

/** `POST /v1/identity/password-reset/confirm` (204). Mật khẩu mới được kiểm trước khi mã bị tiêu. */
export const PasswordResetConfirmRequest = z.object({ email: EmailAddress, code: OtpCode, newPassword: Password });
export type PasswordResetConfirmRequest = z.input<typeof PasswordResetConfirmRequest>;

/** `POST /v1/identity/password` (204): đổi mật khẩu khi đã đăng nhập. */
export const ChangePasswordRequest = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX),
  newPassword: Password,
});
export type ChangePasswordRequest = z.input<typeof ChangePasswordRequest>;

// ---------------------------------------------------------------------------------------------------------------
// Owner quản lý Tài khoản Thành viên (Story 11.2). Ở đây (không ở `member-accounts.ts`) vì cần `Password`.
// ---------------------------------------------------------------------------------------------------------------

/**
 * `POST /v1/orgs/:orgId/member-accounts` (kèm `Idempotency-Key`, grant nhóm `member_accounts`): tên đăng nhập
 * `<tiền tố>.<name>`. `prefix` bắt buộc khi BTC chưa có tiền tố; đã có thì bỏ trống hoặc gửi đúng tiền tố đó.
 * `ownerAttested`: Owner xác nhận đã báo người dùng tài khoản rằng BTC lưu tên của họ (NĐ 13).
 */
export const CreateMemberAccountRequest = z.object({
  name: UsernameName,
  prefix: UsernamePrefix.optional(),
  displayName: MemberDisplayName,
  password: Password,
  ownerAttested: z.literal(true),
});
export type CreateMemberAccountRequest = z.input<typeof CreateMemberAccountRequest>;

/** `POST /v1/orgs/:orgId/member-accounts/:accountId/reset-password` (grant nhóm `member_accounts`). */
export const ResetMemberAccountPasswordRequest = z.object({ password: Password });
export type ResetMemberAccountPasswordRequest = z.input<typeof ResetMemberAccountPasswordRequest>;
