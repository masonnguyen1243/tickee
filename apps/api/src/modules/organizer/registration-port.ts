import { Global, Inject, Injectable, Module, type DynamicModule } from '@nestjs/common';
import type { AcceptedInvitation, CreatedOrganization } from '@tickee/contracts';
import type { Tx } from '../../platform/db/index.js';
import { invitedEmailOf, acceptInvitationWithin, type SessionUser } from './members.service.js';
import { MerchantProvisioner } from './merchant-provisioning.js';
import { createOrganizationFor, type CreateOrganizationInput } from './organizer.service.js';

/**
 * Cổng đăng ký của `organizer` cho `flows` (spec 6.2, 6.4): phần DUY NHẤT của `organizer` mà luồng đăng ký được gọi.
 * `OrganizerModule` không toàn cục; chỉ cổng này toàn cục: tạo BTC trong transaction của người gọi, nhận lời mời Admin
 * trong transaction của người gọi, và mở merchant con SAU commit (`MerchantProvisioner.ensureWithin`, không bao giờ ném).
 */
export abstract class OrganizerRegistrationPort {
  /** Tạo BTC và Owner trong `tx` (xem `createOrganizationFor`); không gọi nhà cung cấp thanh toán. */
  abstract createOrganizationFor(tx: Tx, userId: string, input: CreateOrganizationInput): Promise<CreatedOrganization>;

  /** Email của lời mời Admin còn dùng được (lỗi lời mời nếu sai, hết hạn, đã dùng, bị thu hồi). */
  abstract invitedEmailOf(tx: Tx, token: string): Promise<string>;

  /** Nhận lời mời Admin cho `user` trong `tx` của người gọi. */
  abstract acceptInvitation(tx: Tx, user: SessionUser, token: string): Promise<AcceptedInvitation>;

  /** Mở merchant con của BTC vừa commit; chờ có hạn, không bao giờ ném. */
  abstract ensureMerchant(organizationId: string): Promise<void>;
}

/** Hiện thực của cổng, nằm trong `OrganizerModule` (nơi có `MerchantProvisioner`); cổng toàn cục chỉ xuất lớp trừu tượng. */
@Injectable()
export class OrganizerRegistrationAdapter extends OrganizerRegistrationPort {
  constructor(@Inject(MerchantProvisioner) private readonly merchants: MerchantProvisioner) {
    super();
  }

  createOrganizationFor(tx: Tx, userId: string, input: CreateOrganizationInput): Promise<CreatedOrganization> {
    return createOrganizationFor(tx, userId, input);
  }

  invitedEmailOf(tx: Tx, token: string): Promise<string> {
    return invitedEmailOf(tx, token);
  }

  acceptInvitation(tx: Tx, user: SessionUser, token: string): Promise<AcceptedInvitation> {
    return acceptInvitationWithin(tx, user, token);
  }

  async ensureMerchant(organizationId: string): Promise<void> {
    await this.merchants.ensureWithin(organizationId);
  }
}

/** Mở `OrganizerRegistrationPort` cho toàn bộ ứng dụng; nhận `DynamicModule` của `OrganizerModule.forRoot` để dùng chung một thể hiện. */
@Global()
@Module({})
export class OrganizerRegistrationPortModule {
  static of(organizer: DynamicModule): DynamicModule {
    return {
      module: OrganizerRegistrationPortModule,
      global: true,
      imports: [organizer],
      // Nest không cho xuất lại provider của module đã import; dùng provider riêng trỏ tới hiện thực của `organizer`.
      providers: [
        {
          provide: OrganizerRegistrationPort,
          useFactory: (adapter: OrganizerRegistrationAdapter) => adapter,
          inject: [OrganizerRegistrationAdapter],
        },
      ],
      exports: [OrganizerRegistrationPort],
    };
  }
}
