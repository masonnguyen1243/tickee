import type { IncomingHttpHeaders } from 'node:http';
import { Global, Inject, Injectable, Module, type DynamicModule } from '@nestjs/common';
import type { Tx } from '../../platform/db/index.js';
import type { CreateAccountInput } from './accounts.js';
import { IdentityService } from './identity.service.js';
import { RegisterRateLimiter } from './register-rate-limit.js';

/**
 * Cổng đăng ký của `identity` cho `flows` (spec 6.2, 6.4): phần DUY NHẤT của `IdentityService` mà nơi khác được gọi.
 * `IdentityModule` không toàn cục (nếu không, mọi provider tiêm được cả `IdentityService`); chỉ cổng này toàn cục:
 * tạo tài khoản trong transaction của người gọi, cấp phiên cho tài khoản VỪA tạo (tự giới hạn, xem
 * `issueSessionForNewAccount`) và bộ đếm giới hạn IP của đăng ký.
 */
export abstract class IdentityRegistrationPort {
  /** Bộ đếm giới hạn IP của đăng ký (thành công và thất bại). */
  abstract readonly limiter: RegisterRateLimiter;

  /** Tạo tài khoản đăng nhập được trong `tx` của người gọi (xem `createAccount`). */
  abstract createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }>;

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
    @Inject(RegisterRateLimiter) readonly limiter: RegisterRateLimiter,
  ) {
    super();
  }

  createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }> {
    return this.identity.createAccount(tx, input);
  }

  issueSession(userId: string, password: string, requestHeaders: IncomingHttpHeaders): Promise<{ headers: Headers }> {
    return this.identity.issueSessionForNewAccount(userId, password, requestHeaders);
  }
}

/**
 * Mở `IdentityRegistrationPort` cho toàn bộ ứng dụng (mẫu của `CheckinModule`, `TingeeModule`). Nhận chính `DynamicModule`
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
      ],
      exports: [IdentityRegistrationPort],
    };
  }
}
