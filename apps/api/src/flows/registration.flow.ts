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
import { acceptEventInvitationWithin, invitedEmailOf } from './event-invitation.flow.js';

/** Tên chỉ mục duy nhất một phần của `users.phone` (migration 0051). */
const USERS_PHONE_KEY = 'users_phone_key';

export interface RegistrationDeps {
  db: Database;
  identity: IdentityRegistrationPort;
  organizer: OrganizerRegistrationPort;
}

/** Thân `POST /v1/identity/register` sau khi qua schema. */
export type RegisterInput = z.output<typeof RegisterRequest>;
/** Thân `POST /v1/identity/register-invited` sau khi qua schema. */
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
 * Người mở link mời tạo tài khoản ngay trên trang lời mời (spec 6.4, Story 10.2). MỘT transaction gồm tạo tài khoản và
 * nhận lời mời: link sai, hết hạn hay bị thu hồi thì không tài khoản nào còn lại. Session cấp SAU commit. Không tạo BTC,
 * không gọi nhà cung cấp thanh toán. Link kiểm trước khi băm mật khẩu. Hai dạng:
 * - `checkerInviteToken` (link soát vé chung): `email` tùy chọn theo luật của đăng ký;
 * - `eventInvitationToken` (lời mời Sự kiện qua email): tài khoản tạo với email CỦA LỜI MỜI (người dùng không nhập), nên
 *   bước nhận luôn khớp email. Email đó đã có tài khoản → `409 EMAIL_IN_USE` kèm gợi ý (token chứng minh người gọi có
 *   quyền với email đó, nên gợi ý không lộ thêm gì).
 */
export async function registerInvited(
  deps: RegistrationDeps,
  input: RegisterInvitedInput,
  ip: string,
  requestHeaders: IncomingHttpHeaders,
): Promise<InvitedRegistrationResult> {
  const created = await withRegisterLimit(deps.identity, ip, () =>
    deps.db.transaction(async (tx): Promise<{ userId: string; response: RegisterInvitedResponse }> => {
      // Thứ tự khóa CỐ Ý: khóa dòng Sự kiện (`assertCheckerInviteUsable`, `invitedEmailOf`) TRƯỚC, khóa advisory (đếm giới
      // hạn, `createAccount`) SAU: đừng đảo thứ tự.
      const { checkerInviteToken, eventInvitationToken } = input;
      if (eventInvitationToken !== undefined) {
        const email = await invitedEmailOf(tx, eventInvitationToken);
        const { userId } = await deps.identity.createAccount(tx, {
          name: input.name,
          phone: input.phone,
          email,
          password: input.password,
          consented: true,
          explainEmailInUse: true,
        });
        const accepted = await acceptEventInvitationWithin(tx, userId, eventInvitationToken);
        await deps.identity.sealNewAccount(tx, userId);
        return { userId, response: { eventId: accepted.eventId, eventInvitation: accepted } };
      }
      // Schema bảo đảm có đúng một trong hai token.
      if (checkerInviteToken === undefined) throw new Error('registerInvited: thiếu token lời mời');
      await assertCheckerInviteUsable(tx, checkerInviteToken);
      const { userId } = await deps.identity.createAccount(tx, {
        name: input.name,
        phone: input.phone,
        email: input.email,
        password: input.password,
        consented: true,
      });
      const accepted = await acceptCheckerInviteWithin(tx, userId, checkerInviteToken);
      await deps.identity.sealNewAccount(tx, userId);
      return { userId, response: { eventId: accepted.eventId } };
    }),
  );
  const { headers } = await deps.identity.issueSession(created.userId, input.password, requestHeaders);
  return { response: created.response, headers };
}
