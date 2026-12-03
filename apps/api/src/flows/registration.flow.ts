import type { IncomingHttpHeaders } from 'node:http';
import { ErrorCode, type RegisterRequest } from '@tickee/contracts';
import type { z } from 'zod';
import type { IdentityService, RegisterRateLimiter } from '../modules/identity/index.js';
import { createOrganizationFor, READY_PHONE_KEY, type MerchantProvisioner } from '../modules/organizer/index.js';
import { uniqueViolation, type Database } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';

/** Tên chỉ mục duy nhất một phần của `users.phone` (migration 0051). */
const USERS_PHONE_KEY = 'users_phone_key';

export interface RegistrationDeps {
  db: Database;
  identity: IdentityService;
  limiter: RegisterRateLimiter;
  merchants: MerchantProvisioner;
}

/** Thân `POST /v1/identity/register` sau khi qua schema. */
export type RegisterInput = z.output<typeof RegisterRequest>;

export interface RegistrationResult {
  organizationId: string;
  /** Header `set-cookie` của session mới; controller chuyển tiếp cho trình duyệt. */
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
 * Đăng ký (spec 6.2): giới hạn IP → một transaction (tài khoản + BTC + Owner + audit) → commit → cấp session → mở merchant
 * con. Bên thua cuộc đua cùng số nhận `PHONE_IN_USE` và không tạo BTC hay gọi Tingee (mọi thứ nằm trong một transaction
 * nên rollback cùng nhau, và `ensureWithin` chỉ chạy sau commit). Chỉ đăng ký thành công mới được đếm vào giới hạn IP.
 * Merchant lỗi, chậm hay `conflict` không làm hỏng đăng ký (`ensureWithin` không bao giờ ném).
 */
export async function registerOrganizer(
  deps: RegistrationDeps,
  input: RegisterInput,
  ip: string,
  requestHeaders: IncomingHttpHeaders,
): Promise<RegistrationResult> {
  const slot = await deps.limiter.consume(ip);
  let created: { userId: string; organizationId: string };
  try {
    created = await deps.db.transaction(async (tx) => {
      const { userId } = await deps.identity.createAccount(tx, {
        name: input.name,
        phone: input.phone,
        email: input.email,
        password: input.password,
        consented: true,
      });
      const org = await createOrganizationFor(tx, userId, {
        name: input.name,
        contactPhone: input.phone,
        contactEmail: input.email,
        contactAddress: input.address,
      });
      return { userId, organizationId: org.id };
    });
  } catch (err) {
    await deps.limiter.release(slot);
    throw translate(err);
  }
  const { headers } = await deps.identity.issueSessionForNewAccount(created.userId, input.password, requestHeaders);
  await deps.merchants.ensureWithin(created.organizationId);
  return { organizationId: created.organizationId, headers };
}
