import type { IncomingHttpHeaders } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { AccountKind, ErrorCode, parseSignInIdentifier, type Me, type SignInIdentifier } from '@tickee/contracts';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import type { Auth, AuthSession } from './auth.js';
import {
  createAccount,
  credentialHashOf,
  findAccountByIdentifier,
  type CreateAccountInput,
  type SignInAccount,
} from './accounts.js';
import { realEmailOf } from './internal-email.js';
import { sessions, users } from './schema.js';
import { SignInRateLimiter, signInLimiterKey, type SignInAttempt, type SignInBranch } from './sign-in-rate-limit.js';

/** Tài khoản chỉ được cấp phiên "vừa đăng ký" trong chừng này giây sau khi dòng mật khẩu được tạo. */
export const NEW_ACCOUNT_SESSION_WINDOW_SECONDS = 60;

export interface SignInResult {
  consentRequired: boolean;
  /** Header `set-cookie` của session mới, controller chuyển tiếp cho trình duyệt. */
  headers: Headers;
}

/** Luồng đăng nhập bằng mật khẩu bọc quanh `auth.api.*` (web không gọi thẳng endpoint của Better Auth). */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(SignInRateLimiter) private readonly signInLimiter: SignInRateLimiter,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  /**
   * Đăng nhập bằng số điện thoại, email hoặc tên đăng nhập và mật khẩu (AD-19). Mọi thất bại (không có tài khoản, không
   * có mật khẩu, sai mật khẩu, sai nhánh — `member_account` qua email/SĐT hay tài khoản khác qua tên đăng nhập —, tài
   * khoản đã khóa hay đã xóa) là cùng một `INVALID_CREDENTIALS` và đều chạy đúng một lần băm; tài khoản sai nhánh, đã khóa
   * hay đã xóa bị từ chối TRƯỚC khi so mật khẩu. Mọi lượt thử (kể cả `identifier` không tồn tại) được đếm vào khóa theo
   * `identifier` và IP của nhánh trước khi tra; tra ra tài khoản thì đếm thêm khóa `user:<id>`. Địa chỉ nội bộ không bao
   * giờ khớp. Session do `signInEmail` của Better Auth cấp (gọi phía server, không qua HTTP).
   */
  async signInWithPassword(
    identifier: string,
    password: string,
    ip: string,
    requestHeaders: Headers,
  ): Promise<SignInResult> {
    const parsed = parseSignInIdentifier(identifier);
    const branch: SignInBranch = parsed?.kind === 'username' ? 'username' : 'contact';
    // Khóa theo dạng đã chuẩn hóa (`0912…` và `+84 912…` là một); identifier sai dạng khóa theo chuỗi gõ vào.
    const limiterKey = parsed ? signInLimiterKey(parsed.kind, parsed.value) : `raw:${identifier.trim().toLowerCase()}`;
    const attempt: SignInAttempt = { identifier: limiterKey, ip, branch };
    await this.signInLimiter.reserve(attempt);

    const account = parsed ? await findAccountByIdentifier(this.db.orm, parsed) : null;
    if (account) {
      attempt.userId = account.userId;
      await this.signInLimiter.reserveUser(account.userId);
    }
    if (!parsed || !account || !signInAllowed(parsed, account)) {
      // Chạy một lần băm để thời gian phản hồi không lộ việc tài khoản có tồn tại, đã khóa hay đã xóa.
      await (await this.auth.instance.$context).password.hash(password);
      throw await this.invalidCredentials(attempt);
    }
    // Mật khẩu hiện tại TRƯỚC khi `signInEmail` kiểm và tạo phiên; dùng để phát hiện đặt lại mật khẩu chen vào giữa.
    const hashBefore = await credentialHashOf(this.db.orm, account.userId);
    try {
      const { headers, response } = await this.auth.api.signInEmail({
        body: { email: account.email, password },
        headers: requestHeaders,
        returnHeaders: true,
      });
      // Đua với đặt lại/đổi mật khẩu, khóa hay xóa tài khoản: kiểm mật khẩu cũ xong, lệnh kia commit (đổi mật khẩu hay
      // trạng thái, xóa mọi phiên), rồi dòng phiên mới được ghi sau đó, nên không bị xóa. Các lệnh đó khóa dòng `users`
      // FOR UPDATE; ở đây lấy FOR SHARE (chờ lệnh đang chạy xong) rồi đọc lại: đổi so với trước khi kiểm thì hủy phiên
      // vừa cấp. Lệnh chưa bắt đầu thì xóa phiên này sau khi chạy (phiên đã commit). Hai nhánh đó phủ kín mọi thứ tự.
      if (!(await this.credentialUnchanged(account.userId, hashBefore, parsed))) {
        await this.db.orm.delete(sessions).where(eq(sessions.token, response.token ?? ''));
        throw invalidCredentialsError();
      }
      // "Đăng nhập gần nhất" (Story 11.2): mọi loại tài khoản, chỉ ở nhánh thành công. Không đụng `updated_at`.
      await this.db.orm.update(users).set({ lastSignedInAt: sql`now()` }).where(eq(users.id, account.userId));
      await this.signInLimiter.clear(attempt);
      const user = response.user as typeof response.user & Pick<AuthSession['user'], 'consentedAt'>;
      return { consentRequired: !user.consentedAt, headers };
    } catch (err) {
      // `signInEmail` tự băm khi tài khoản không có mật khẩu; mọi lỗi nghiệp vụ của nó (sai mật khẩu, quá dài) là sai thông tin.
      if (isAPIError(err)) throw await this.invalidCredentials(attempt);
      throw err;
    }
  }

  /** Tạo tài khoản đăng nhập được trong transaction `tx` của người gọi (đăng ký ở `flows`; Better Auth không rời `identity`). */
  createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }> {
    return createAccount(tx, this.auth.instance, input);
  }

  /**
   * Cấp session cho tài khoản VỪA tạo bằng `createAccount` (đã commit), qua `signInEmail` phía server với đúng mật khẩu
   * vừa đặt. Không đếm vào khóa đăng nhập: người gọi đã qua giới hạn đăng ký, nên hàm này TỰ giới hạn phạm vi: chỉ cấp khi
   * dòng `accounts` `credential` của tài khoản được tạo trong `NEW_ACCOUNT_SESSION_WINDOW_SECONDS` giây gần đây VÀ tài
   * khoản chưa có session nào. Nhờ vậy nó không dùng được để thử mật khẩu hay mở phiên cho tài khoản có sẵn. Không đủ
   * điều kiện → ném lỗi thường (lỗi lập trình, không phải thông tin sai).
   */
  async issueSessionForNewAccount(
    userId: string,
    password: string,
    requestHeaders: IncomingHttpHeaders,
  ): Promise<{ headers: Headers }> {
    const { rows } = await this.db.orm.execute<{ email: string }>(sql`
      SELECT u.email FROM users u
      WHERE u.id = ${userId}
        AND EXISTS (
          SELECT 1 FROM accounts a
          WHERE a.user_id = u.id AND a.provider_id = 'credential'
            AND a.created_at > now() - make_interval(secs => ${NEW_ACCOUNT_SESSION_WINDOW_SECONDS})
        )
        AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)`);
    const row = rows[0];
    if (!row) throw new Error('Không có tài khoản mới để cấp phiên');
    const { headers } = await this.auth.api.signInEmail({
      body: { email: row.email, password },
      headers: fromNodeHeaders(requestHeaders),
      returnHeaders: true,
    });
    return { headers };
  }

  /**
   * Mật khẩu của tài khoản còn y như `expected`, `identifier` đã dùng để tra còn là số điện thoại / email / tên đăng nhập
   * hiện tại của tài khoản, VÀ tài khoản vẫn đăng nhập được (chưa khóa, chưa xóa), đọc dưới khóa `FOR SHARE` của dòng
   * `users` (xem `signInWithPassword`). Đổi số đăng nhập (Owner đổi số liên hệ) giữa lúc kiểm mật khẩu và cấp phiên không
   * đổi mật khẩu, nên chỉ so mật khẩu thì phiên vẫn sống: lệch → sai thông tin.
   */
  private credentialUnchanged(userId: string, expected: string | null, identifier: SignInIdentifier): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          email: users.email,
          phone: users.phone,
          username: users.username,
          disabledAt: users.disabledAt,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .for('share');
      if (!row || row.disabledAt !== null || row.deletedAt !== null) return false;
      const current = identifier.kind === 'email' ? row.email : identifier.kind === 'phone' ? row.phone : row.username;
      if (current !== identifier.value) return false;
      return (await credentialHashOf(tx, userId)) === expected;
    });
  }

  private async invalidCredentials(attempt: SignInAttempt): Promise<AppError> {
    return (await this.signInLimiter.lockedAfterFailure(attempt)) ?? invalidCredentialsError();
  }

  async signOut(requestHeaders: Headers): Promise<Headers> {
    const { headers } = await this.auth.api.signOut({ headers: requestHeaders, returnHeaders: true });
    return headers;
  }

  /** Ghi thời điểm đồng ý NĐ 13 (`consent_basis = 'self'`); gọi lại khi đã đồng ý thì giữ thời điểm cũ. */
  async recordConsent(session: AuthSession): Promise<Me> {
    await this.db.orm
      .update(users)
      .set({ consentedAt: sql`now()`, consentBasis: 'self', updatedAt: sql`now()` })
      .where(and(eq(users.id, session.user.id), isNull(users.consentedAt)));
    const [user] = await this.db.orm.select(meColumns).from(users).where(eq(users.id, session.user.id));
    if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');
    return meOf(user);
  }

  toMe(session: AuthSession): Me {
    const user = session.user;
    return meOf({
      id: user.id,
      email: user.email,
      phone: user.phone ?? null,
      name: user.name,
      consentedAt: user.consentedAt ? new Date(user.consentedAt) : null,
      kind: (user.kind ?? AccountKind.OWNER_ACCOUNT) as AccountKind,
      username: user.username ?? null,
      displayName: user.displayName ?? null,
      organizationId: user.organizationId ?? null,
    });
  }
}

const invalidCredentialsError = (): AppError =>
  new AppError(ErrorCode.INVALID_CREDENTIALS, 'SĐT, email, tên đăng nhập hoặc mật khẩu chưa đúng.');

/**
 * `member_account` chỉ đăng nhập qua nhánh tên đăng nhập và ngược lại (AD-19); tài khoản đã khóa hay đã xóa không đăng
 * nhập được. Xét TRƯỚC khi so mật khẩu.
 */
function signInAllowed(identifier: SignInIdentifier, account: SignInAccount): boolean {
  if (account.disabled || account.deleted) return false;
  return (identifier.kind === 'username') === (account.kind === AccountKind.MEMBER_ACCOUNT);
}

const meColumns = {
  id: users.id,
  email: users.email,
  phone: users.phone,
  name: users.name,
  consentedAt: users.consentedAt,
  kind: users.kind,
  username: users.username,
  displayName: users.displayName,
  organizationId: users.organizationId,
};

interface MeRow {
  id: string;
  email: string;
  phone: string | null;
  name: string;
  consentedAt: Date | null;
  kind: AccountKind;
  username: string | null;
  displayName: string | null;
  organizationId: string | null;
}

/**
 * `Me` của một dòng `users`. Tài khoản Thành viên: kèm tên đăng nhập, tên hiển thị, BTC; email (địa chỉ nội bộ) và số điện
 * thoại luôn `null`.
 */
function meOf(row: MeRow): Me {
  const base = {
    id: row.id,
    email: realEmailOf(row.email),
    phone: row.phone,
    name: row.name,
    consentedAt: row.consentedAt?.toISOString() ?? null,
  };
  if (row.kind === AccountKind.MEMBER_ACCOUNT && row.organizationId) {
    return {
      ...base,
      email: null,
      phone: null,
      kind: AccountKind.MEMBER_ACCOUNT,
      username: row.username ?? '',
      displayName: row.displayName ?? '',
      organizationId: row.organizationId,
    };
  }
  return { ...base, kind: row.kind === AccountKind.BUYER_RECORD ? AccountKind.BUYER_RECORD : AccountKind.OWNER_ACCOUNT };
}
