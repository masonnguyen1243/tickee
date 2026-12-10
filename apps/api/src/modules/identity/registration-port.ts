import type { IncomingHttpHeaders } from 'node:http';
import { Global, Inject, Injectable, Module, type DynamicModule } from '@nestjs/common';
import type { Tx } from '../../platform/db/index.js';
import { sealNewAccount, type CreateAccountInput } from './accounts.js';
import { AppError } from '../../platform/http/index.js';
import { IdentityService } from './identity.service.js';
import { MemberAccountAdapter, MemberAccountPort } from './member-account-port.js';
import { RegisterRateLimiter } from './register-rate-limit.js';

/** Lần thất bại tính vào hạn mức thất bại của IP: mọi lỗi 4xx của nghiệp vụ (trùng số/email, lỗi lời mời…). */
const countsAsFailure = (err: unknown): boolean => err instanceof AppError && err.status >= 400 && err.status < 500;

/**
 * Cổng đăng ký của `identity` cho `flows` (spec 6.2, 6.4): phần DUY NHẤT của `IdentityService` mà nơi khác được gọi.
 * `IdentityModule` không toàn cục (nếu không, mọi provider tiêm được cả `IdentityService`); chỉ cổng này toàn cục:
 * tạo tài khoản trong transaction của người gọi, cấp phiên cho tài khoản VỪA tạo (tự giới hạn, xem
 * `issueSessionForNewAccount`) và giới hạn IP của đăng ký (`withinLimits`: chỉ chạy `work` dưới hạn mức, không lộ bộ
 * đếm, HMAC hay lớp `RegisterRateLimiter`).
 */
export abstract class IdentityRegistrationPort {
  /**
   * Chạy `work` dưới giới hạn IP của đăng ký: giữ một chỗ thành công TRƯỚC (quá hạn mức thành công hay thất bại →
   * `REGISTER_RATE_LIMITED`); `work` ném lỗi thì nhả chỗ và, nếu là lỗi nghiệp vụ 4xx, ghi một lần thất bại vào hạn mức
   * thất bại (chặn dò số/email/token không giới hạn). Lỗi của `work` được ném lại nguyên vẹn.
   */
  abstract withinLimits<T>(ip: string, work: () => Promise<T>): Promise<T>;

  /** Tạo tài khoản đăng nhập được trong `tx` của người gọi (xem `createAccount`). */
  abstract createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }>;

  /**
   * Đóng dấu "vừa tạo" ở cuối transaction đăng ký (sau mọi bước có thể chờ khóa) để cửa sổ cấp phiên tính từ lúc commit.
   * Bắt buộc gọi trước khi `issueSession` cho tài khoản mới.
   */
  abstract sealNewAccount(tx: Tx, userId: string): Promise<void>;

  /** Cấp phiên cho tài khoản vừa tạo và chưa có phiên; từ chối mọi trường hợp khác. */
  abstract issueSession(
    userId: string,
    password: string,
    requestHeaders: IncomingHttpHeaders,
  ): Promise<{ headers: Headers }>;
}

/** Hiện thực của cổng, nằm trong `IdentityModule` (nơi có `IdentityService`); `IdentityRegistrationPortModule` chỉ xuất lớp trừu tượng. */
@Injectable()
export class IdentityRegistrationAdapter extends IdentityRegistrationPort {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(RegisterRateLimiter) private readonly rateLimiter: RegisterRateLimiter,
  ) {
    super();
  }

  async withinLimits<T>(ip: string, work: () => Promise<T>): Promise<T> {
    const slot = await this.rateLimiter.consume(ip);
    try {
      return await work();
    } catch (err) {
      await this.rateLimiter.release(slot);
      if (countsAsFailure(err)) await this.rateLimiter.recordFailure(ip);
      throw err;
    }
  }

  createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }> {
    return this.identity.createAccount(tx, input);
  }

  sealNewAccount(tx: Tx, userId: string): Promise<void> {
    return sealNewAccount(tx, userId);
  }

  issueSession(userId: string, password: string, requestHeaders: IncomingHttpHeaders): Promise<{ headers: Headers }> {
    return this.identity.issueSessionForNewAccount(userId, password, requestHeaders);
  }
}

/**
 * Mở `IdentityRegistrationPort` (và `MemberAccountPort`) cho toàn bộ ứng dụng (mẫu của `CheckinModule`, `TingeeModule`). Nhận chính `DynamicModule`
 * của `IdentityModule.forRoot` để dùng đúng một thể hiện của nó (guard toàn cục, bộ đếm) thay vì dựng lại.
 */
@Global()
@Module({})
export class IdentityRegistrationPortModule {
  static of(identity: DynamicModule): DynamicModule {
    return {
      module: IdentityRegistrationPortModule,
      global: true,
      imports: [identity],
      // Nest không cho xuất lại provider của module đã import; dùng provider riêng trỏ tới hiện thực của `identity`.
      providers: [
        { provide: IdentityRegistrationPort, useFactory: (adapter: IdentityRegistrationAdapter) => adapter, inject: [IdentityRegistrationAdapter] },
        // Cổng lệnh Tài khoản Thành viên (Story 11.2) cho `flows`.
        { provide: MemberAccountPort, useFactory: (adapter: MemberAccountAdapter) => adapter, inject: [MemberAccountAdapter] },
      ],
      exports: [IdentityRegistrationPort, MemberAccountPort],
    };
  }
}
