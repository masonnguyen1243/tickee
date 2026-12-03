import type { IncomingHttpHeaders } from 'node:http';
import {
  ErrorCode,
  type RegisterInvitedRequest,
  type RegisterInvitedResponse,
  type RegisterRequest,
} from '@tickee/contracts';
import type { z } from 'zod';
import type { IdentityRegistrationPort } from '../modules/identity/index.js';
import { READY_PHONE_KEY, type OrganizerRegistrationPort } from '../modules/organizer/index.js';
import { uniqueViolation, type Database } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { acceptCheckerInviteWithin, assertCheckerInviteUsable } from './checker-invite.flow.js';

/** Tên chỉ mục duy nhất một phần của `users.phone` (migration 0051). */
const USERS_PHONE_KEY = 'users_phone_key';

export interface RegistrationDeps {
  db: Database;
  identity: IdentityRegistrationPort;
  organizer: OrganizerRegistrationPort;
}

/** Thân `POST /v1/identity/register` sau khi qua schema. */
export type RegisterInput = z.output<typeof RegisterRequest>;
/** Thân `POST /v1/identity/register-invited` sau khi qua schema (một trong hai dạng token). */
export type RegisterInvitedInput = z.output<typeof RegisterInvitedRequest>;

export interface RegistrationResult {
  organizationId: string;
  /** Header `set-cookie` của session mới; controller chuyển tiếp cho trình duyệt. */
  headers: Headers;
}

export interface InvitedRegistrationResult {
  response: RegisterInvitedResponse;
  headers: Headers;
}

/**
 * Lỗi unique của số điện thoại (chỉ mục `users.phone`, hoặc "mỗi SĐT một BTC `ready`") → `PHONE_IN_USE`; ràng buộc khác
 * → `null`. Lưới an toàn cuối cho cuộc đua mà khóa advisory của `createAccount` đã chặn trước.
 */
export function phoneInUseFromUnique(constraint: string | null): AppError | null {
  return constraint === USERS_PHONE_KEY || constraint === READY_PHONE_KEY ? phoneInUse() : null;
}

const phoneInUse = (): AppError =>
  new AppError(ErrorCode.PHONE_IN_USE, 'Số điện thoại này đã được dùng cho một tài khoản.');

/** Dịch lỗi của bước ghi thành lỗi của đăng ký; lỗi khác giữ nguyên. */
function translate(err: unknown): unknown {
  if (err instanceof AppError && err.code === ErrorCode.CONTACT_PHONE_IN_USE) return phoneInUse();
  return phoneInUseFromUnique(uniqueViolation(err)) ?? err;
}

/**
 * Giới hạn IP dùng chung cho cả hai endpoint đăng ký (`IdentityRegistrationPort.withinLimits`); lỗi của `work` được dịch
 * trước (`translate`) để lần thất bại được tính theo mã lỗi đăng ký. Lỗi đã dịch được ném lại.
 */
const withRegisterLimit = <T>(identity: IdentityRegistrationPort, ip: string, work: () => Promise<T>): Promise<T> =>
  identity.withinLimits(ip, () =>
    work().catch((err: unknown) => {
      throw translate(err);
    }),
  );

/**
 * Đăng ký (spec 6.2): giới hạn IP → một transaction (tài khoản + BTC + Owner + audit) → commit → cấp session → mở merchant
 * con. Bên thua cuộc đua cùng số nhận `PHONE_IN_USE` và không tạo BTC hay gọi nhà cung cấp (mọi thứ nằm trong một
 * transaction nên rollback cùng nhau, và `ensureMerchant` chỉ chạy sau commit). Chỉ đăng ký thành công mới được đếm vào
 * hạn mức thành công. Merchant lỗi, chậm hay `conflict` không làm hỏng đăng ký (`ensureWithin` không bao giờ ném).
 */
export async function registerOrganizer(
  deps: RegistrationDeps,
  input: RegisterInput,
  ip: string,
  requestHeaders: IncomingHttpHeaders,
): Promise<RegistrationResult> {
  const created = await withRegisterLimit(deps.identity, ip, () =>
    deps.db.transaction(async (tx) => {
      const { userId } = await deps.identity.createAccount(tx, {
        name: input.name,
        phone: input.phone,
        email: input.email,
        password: input.password,
        consented: true,
      });
      const org = await deps.organizer.createOrganizationFor(tx, userId, {
        name: input.name,
        contactPhone: input.phone,
        contactEmail: input.email,
        contactAddress: input.address,
      });
      await deps.identity.sealNewAccount(tx, userId);
      return { userId, organizationId: org.id };
    }),
  );
  const { headers } = await deps.identity.issueSession(created.userId, input.password, requestHeaders);
  await deps.organizer.ensureMerchant(created.organizationId);
  return { organizationId: created.organizationId, headers };
}

/**
 * Người được mời tạo tài khoản ngay trên trang lời mời (spec 6.4). MỘT transaction gồm tạo tài khoản và nhận lời mời:
 * lời mời sai, hết hạn, đã dùng hay thu hồi thì không tài khoản nào còn lại. Session cấp SAU commit. Không tạo BTC, không
 * gọi nhà cung cấp thanh toán.
 * - Admin (`invitationToken`): email lấy từ dòng lời mời, không bao giờ từ body. Email đó đã thuộc tài khoản đăng nhập được
 *   hay tài khoản cũ không mật khẩu → `EMAIL_IN_USE`; thuộc dòng người mua → dùng lại dòng (`createAccount`).
 * - CTV (`checkerInviteToken`): link kiểm trước khi băm mật khẩu; `email` tùy chọn theo luật của đăng ký.
 */
export async function registerInvited(
  deps: RegistrationDeps,
  input: RegisterInvitedInput,
  ip: string,
  requestHeaders: IncomingHttpHeaders,
): Promise<InvitedRegistrationResult> {
  const created = await withRegisterLimit(deps.identity, ip, () =>
    deps.db.transaction(async (tx): Promise<{ userId: string; response: RegisterInvitedResponse }> => {
      // Thứ tự khóa CỐ Ý: khóa dòng lời mời (Admin: `invitedEmailOf`) hoặc dòng Sự kiện (CTV: `assertCheckerInviteUsable`)
      // TRƯỚC, khóa advisory (đếm giới hạn, `createAccount`) SAU. Lời mời Admin của BTC cũng khóa dòng BTC rồi mới tới dòng
      // lời mời (`MembersService.invite`, `FOR NO KEY UPDATE` để không chặn kiểm khóa ngoại khi chèn `members`): đừng đảo thứ tự.
      if ('invitationToken' in input) {
        const email = await deps.organizer.invitedEmailOf(tx, input.invitationToken);
        const { userId } = await deps.identity.createAccount(tx, {
          name: input.name,
          phone: input.phone,
          email,
          password: input.password,
          consented: true,
          // Người gọi đã chứng minh có token lời mời của email này: gợi ý đăng nhập hay quên mật khẩu không lộ thêm gì.
          explainEmailInUse: true,
        });
        const accepted = await deps.organizer.acceptInvitation(tx, { id: userId, email }, input.invitationToken);
        await deps.identity.sealNewAccount(tx, userId);
        return { userId, response: { organizationId: accepted.organizationId } };
      }
      await assertCheckerInviteUsable(tx, input.checkerInviteToken);
      const { userId } = await deps.identity.createAccount(tx, {
        name: input.name,
        phone: input.phone,
        email: input.email,
        password: input.password,
        consented: true,
      });
      const accepted = await acceptCheckerInviteWithin(tx, userId, input.checkerInviteToken);
      await deps.identity.sealNewAccount(tx, userId);
      return { userId, response: { eventId: accepted.eventId } };
    }),
  );
  const { headers } = await deps.identity.issueSession(created.userId, input.password, requestHeaders);
  return { response: created.response, headers };
}
