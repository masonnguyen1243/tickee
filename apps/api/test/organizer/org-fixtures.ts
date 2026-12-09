import { CreateOrganizationRequest, type CreatedOrganization, type EventPermission } from '@tickee/contracts';
import type { z } from 'zod';
import { OrganizerRegistrationPort } from '../../src/modules/organizer/index.js';
import { uniquePhone } from '../helpers.js';
import type { Harness } from '../identity/harness.js';
import { MANAGER, signUpEventMember } from '../support/event-members.js';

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

const MEMBER_EVENT_DRAFT = {
  name: 'Sự kiện của Thành viên (fixture)',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

/** Tạo một Sự kiện nháp của BTC qua API (Owner gọi). Trả id Sự kiện. */
export async function createDraftEvent(h: Harness, orgId: string, owner: { cookie: string }): Promise<string> {
  const res = await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(MEMBER_EVENT_DRAFT);
  if (res.status !== 201) throw new Error(`createDraftEvent: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { id: string }).id;
}

/**
 * "Người không phải Owner có mặt trong BTC" (Story 10.1, thay cho dòng `members` vai `admin` cũ): đăng ký một tài khoản
 * mới rồi thêm làm Thành viên Sự kiện (mặc định bộ `manager`) của `eventId`; không truyền `eventId` thì tạo một Sự kiện
 * nháp riêng cho người đó. Dùng cho ca "Thành viên bị chặn ở route chỉ Owner" (`403 FORBIDDEN_ROLE`).
 */
export async function signUpOrgMember(
  h: Harness,
  orgId: string,
  owner: { cookie: string },
  options: { eventId?: string; permissions?: readonly EventPermission[] } = {},
): Promise<Awaited<ReturnType<typeof signUpEventMember>> & { eventId: string }> {
  const eventId = options.eventId ?? (await createDraftEvent(h, orgId, owner));
  const member = await signUpEventMember(h, eventId, options.permissions ?? MANAGER);
  return { ...member, eventId };
}
