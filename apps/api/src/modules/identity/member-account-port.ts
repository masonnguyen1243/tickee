import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { hashNewPassword } from './accounts.js';
import type { Auth } from './auth.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { memberAccountsOf, unlockMemberAccountSignIn, type MemberAccountRows } from './member-account-commands.js';
import type { LockedMemberAccount } from './member-accounts.js';

/**
 * Cổng của `identity` cho lệnh vòng đời Tài khoản Thành viên ở `flows` (Story 11.2): phần cần Better Auth (băm mật khẩu)
 * hoặc khóa bí mật của bộ đếm đăng nhập (`BETTER_AUTH_SECRET`), mà `flows` không được chạm. Lệnh chỉ ghi cột `users` là
 * hàm tự do xuất ở `index.ts`.
 */
export abstract class MemberAccountPort {
  /** Băm mật khẩu MỚI (đã qua `Password`) ngoài transaction, để lệnh ghi không giữ khóa trong lúc băm. */
  abstract hashPassword(password: string): Promise<string>;

  /** Danh sách Tài khoản Thành viên chưa xóa của BTC kèm trạng thái "Tạm khóa đăng nhập" (xem `memberAccountsOf`). */
  abstract list(db: DbExecutor, organizationId: string): Promise<MemberAccountRows>;

  /** "Gỡ tạm khóa" (xem `unlockMemberAccountSignIn`): `false` khi tài khoản không bị tạm khóa. */
  abstract unlockSignIn(tx: Tx, account: LockedMemberAccount): Promise<boolean>;
}

@Injectable()
export class MemberAccountAdapter extends MemberAccountPort {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(IDENTITY_CONFIG) private readonly config: IdentityConfig,
  ) {
    super();
  }

  hashPassword(password: string): Promise<string> {
    return hashNewPassword(this.auth.instance, password);
  }

  list(db: DbExecutor, organizationId: string): Promise<MemberAccountRows> {
    return memberAccountsOf(db, this.config.BETTER_AUTH_SECRET, organizationId);
  }

  unlockSignIn(tx: Tx, account: LockedMemberAccount): Promise<boolean> {
    return unlockMemberAccountSignIn(tx, this.config.BETTER_AUTH_SECRET, account);
  }
}
