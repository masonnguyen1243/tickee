import type { IncomingHttpHeaders } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { ErrorCode, parseSignInIdentifier, type Me } from '@tickee/contracts';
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
} from './accounts.js';
import { realEmailOf } from './internal-email.js';
import { sessions, users } from './schema.js';
import { SignInRateLimiter, signInLimiterKey } from './sign-in-rate-limit.js';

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
   * Đăng nhập bằng số điện thoại hoặc email và mật khẩu. Mọi thất bại (không có tài khoản, không có mật khẩu, sai mật
   * khẩu) là cùng một `INVALID_CREDENTIALS` và đều chạy đúng một lần băm; mọi lượt thử (kể cả `identifier` không tồn
   * tại) được đếm vào khóa trước khi kiểm mật khẩu. Địa chỉ nội bộ không bao giờ khớp. Session do `signInEmail` của
   * Better Auth cấp (gọi phía server, không qua HTTP).
   */
  async signInWithPassword(
    identifier: string,
    password: string,
    ip: string,
    requestHeaders: Headers,
  ): Promise<SignInResult> {
    const parsed = parseSignInIdentifier(identifier);
    // Khóa theo dạng đã chuẩn hóa (`0912…` và `+84 912…` là một); identifier sai dạng khóa theo chuỗi gõ vào.
    const limiterKey = parsed ? signInLimiterKey(parsed.kind, parsed.value) : `raw:${identifier.trim().toLowerCase()}`;
    await this.signInLimiter.reserve({ identifier: limiterKey, ip });

    const account = parsed ? await findAccountByIdentifier(this.db.orm, parsed) : null;
    if (!account) {
      // Chạy một lần băm để thời gian phản hồi không lộ việc tài khoản có tồn tại hay không.
      await (await this.auth.instance.$context).password.hash(password);
      throw await this.invalidCredentials(limiterKey, ip);
    }
    // Mật khẩu hiện tại TRƯỚC khi `signInEmail` kiểm và tạo phiên; dùng để phát hiện đặt lại mật khẩu chen vào giữa.
    const hashBefore = await credentialHashOf(this.db.orm, account.userId);
    try {
      const { headers, response } = await this.auth.api.signInEmail({
        body: { email: account.email, password },
        headers: requestHeaders,
        returnHeaders: true,
      });
      // Đua với đặt lại/đổi mật khẩu: kiểm mật khẩu cũ xong, lần đặt lại commit (đổi mật khẩu, xóa mọi phiên), rồi dòng
      // phiên mới được ghi sau đó, nên không bị xóa. Đặt lại khóa dòng `users` FOR UPDATE; ở đây lấy FOR SHARE (chờ lần
      // đặt lại đang chạy xong) rồi đọc lại mật khẩu: đổi so với trước khi kiểm thì hủy phiên vừa cấp. Lần đặt lại
      // chưa bắt đầu thì xóa phiên này sau khi chạy (phiên đã commit). Hai nhánh đó phủ kín mọi thứ tự.
      if (!parsed || !(await this.credentialUnchanged(account.userId, hashBefore, parsed))) {
        await this.db.orm.delete(sessions).where(eq(sessions.token, response.token ?? ''));
        throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Số điện thoại, email hoặc mật khẩu chưa đúng.');
      }
      await this.signInLimiter.clear({ identifier: limiterKey, ip });
      const user = response.user as typeof response.user & Pick<AuthSession['user'], 'consentedAt'>;
      return { consentRequired: !user.consentedAt, headers };
    } catch (err) {
      // `signInEmail` tự băm khi tài khoản không có mật khẩu; mọi lỗi nghiệp vụ của nó (sai mật khẩu, quá dài) là sai thông tin.
      if (isAPIError(err)) throw await this.invalidCredentials(limiterKey, ip);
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
   * Mật khẩu của tài khoản còn y như `expected` VÀ `identifier` đã dùng để tra còn là số điện thoại / email hiện tại của
   * tài khoản, đọc dưới khóa `FOR SHARE` của dòng `users` (xem `signInWithPassword`). Đổi số đăng nhập (Owner đổi số liên
   * hệ) giữa lúc kiểm mật khẩu và cấp phiên không đổi mật khẩu, nên chỉ so mật khẩu thì phiên vẫn sống: lệch → sai thông tin.
   */
  private credentialUnchanged(
    userId: string,
    expected: string | null,
    identifier: { kind: 'email' | 'phone'; value: string },
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ email: users.email, phone: users.phone })
        .from(users)
        .where(eq(users.id, userId))
        .for('share');
      if (!row) return false;
      const current = identifier.kind === 'email' ? row.email : row.phone;
      if (current !== identifier.value) return false;
      return (await credentialHashOf(tx, userId)) === expected;
    });
  }

  private async invalidCredentials(limiterKey: string, ip: string): Promise<AppError> {
    return (
      (await this.signInLimiter.lockedAfterFailure({ identifier: limiterKey, ip })) ??
      new AppError(ErrorCode.INVALID_CREDENTIALS, 'Số điện thoại, email hoặc mật khẩu chưa đúng.')
    );
  }

  async signOut(requestHeaders: Headers): Promise<Headers> {
    const { headers } = await this.auth.api.signOut({ headers: requestHeaders, returnHeaders: true });
    return headers;
  }

  /** Ghi thời điểm đồng ý NĐ 13; gọi lại khi đã đồng ý thì giữ thời điểm cũ. */
  async recordConsent(session: AuthSession): Promise<Me> {
    await this.db.orm
      .update(users)
      .set({ consentedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(users.id, session.user.id), isNull(users.consentedAt)));
    const [user] = await this.db.orm
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        name: users.name,
        consentedAt: users.consentedAt,
      })
      .from(users)
      .where(eq(users.id, session.user.id));
    if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');
    return {
      id: user.id,
      email: realEmailOf(user.email),
      phone: user.phone,
      name: user.name,
      consentedAt: user.consentedAt?.toISOString() ?? null,
    };
  }

  toMe(session: AuthSession): Me {
    const consentedAt = session.user.consentedAt;
    return {
      id: session.user.id,
      email: realEmailOf(session.user.email),
      phone: session.user.phone ?? null,
      name: session.user.name,
      consentedAt: consentedAt ? new Date(consentedAt).toISOString() : null,
    };
  }
}
