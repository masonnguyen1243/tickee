import { CreateOrganizationRequest, type CreatedOrganization } from '@tickee/contracts';
import type { z } from 'zod';
import { OrganizerRegistrationPort } from '../../src/modules/organizer/index.js';
import { uniquePhone } from '../helpers.js';
import type { Harness } from '../identity/harness.js';

/*
 * Tạo BTC cho test. `POST /v1/orgs` đã gỡ (BTC chỉ ra đời cùng tài khoản qua `POST /v1/identity/register`), nên test
 * cần một BTC của tài khoản có sẵn gọi thẳng `createOrganizationFor` (cổng `OrganizerRegistrationPort`) trong một
 * transaction rồi mở merchant con SAU commit (`MerchantProvisioner.ensureWithin`): đúng hai bước mà `POST /v1/orgs` từng
 * làm, và đúng các bước mà đăng ký gọi.
 */

export type CreateOrgInput = Partial<z.input<typeof CreateOrganizationRequest>>;

/**
 * Tạo BTC với `user` làm Owner. `input` đi qua `CreateOrganizationRequest` như body HTTP cũ (cắt khoảng trắng, chuẩn hóa
 * số điện thoại, chuỗi rỗng thành `null`), nên lỗi dữ liệu ném `ZodError` thay vì tạo BTC. Mặc định: tên "BTC test" và một
 * số điện thoại duy nhất cho từng lần gọi.
 */
export async function createOrg(
  h: Harness,
  user: { userId: string },
  input: CreateOrgInput = {},
): Promise<CreatedOrganization> {
  const parsed = CreateOrganizationRequest.parse({ name: 'BTC test', contactPhone: uniquePhone(), ...input });
  const port = h.app.get(OrganizerRegistrationPort);
  const created = await h.db.transaction((tx) => port.createOrganizationFor(tx, user.userId, parsed));
  await port.ensureMerchant(created.id);
  return created;
}
