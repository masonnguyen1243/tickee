import { EventInvitation, type EventPermission } from '@tickee/contracts';
import { sendEventInvitation } from '../../src/modules/event-access/invitation-jobs.js';
import { TEST_WEB_ORIGIN } from '../helpers.js';
import { FakeEmailTransport, type Harness } from '../identity/harness.js';
import { MANAGER } from './event-members.js';

/*
 * Lời mời Sự kiện qua email cho test (Story 10.2). Token chỉ ra đời trong worker lúc gửi email, nên test cần link phải
 * chạy đúng handler của job (`sendEventInvitation`) với transport giả rồi đọc token từ nội dung email, như người nhận.
 */

/** Link trong email: `{WEB_ORIGIN}/loi-moi-su-kien#<token>`. */
export const EVENT_INVITATION_LINK = /\/loi-moi-su-kien#([A-Za-z0-9_-]+)/;

export const tokenInEmail = (text: string | undefined): string | undefined => text?.match(EVENT_INVITATION_LINK)?.[1];

export interface InviteInput {
  orgId: string;
  eventId: string;
  owner: { cookie: string };
  email: string;
  permissions?: readonly EventPermission[];
}

/** Owner mời `email` qua API (mặc định bộ `manager`); lỗi → ném kèm body. */
export async function inviteByEmail(h: Harness, input: InviteInput): Promise<EventInvitation> {
  const res = await h.http
    .post(`/v1/orgs/${input.orgId}/events/${input.eventId}/invitations`)
    .set('cookie', input.owner.cookie)
    .send({ email: input.email, permissions: input.permissions ?? MANAGER });
  if (res.status !== 201) throw new Error(`inviteByEmail: ${res.status} ${JSON.stringify(res.body)}`);
  return EventInvitation.parse(res.body);
}

/** Chạy handler của job cho lời mời `invitationId` với transport giả; trả token trong email vừa gửi. */
export async function deliverInvitation(
  h: Harness,
  invitationId: string,
  organizationName = 'BTC test',
): Promise<string> {
  const email = new FakeEmailTransport();
  const outcome = await sendEventInvitation({ db: h.db, email, webOrigin: TEST_WEB_ORIGIN }, { invitationId, organizationName });
  const token = tokenInEmail(email.sent[0]?.text);
  if (outcome !== 'sent' || !token) throw new Error(`deliverInvitation: ${outcome}, không thấy link trong email`);
  return token;
}

/** Mời rồi "gửi email": lời mời kèm token của link. */
export async function inviteWithToken(h: Harness, input: InviteInput): Promise<{ invitation: EventInvitation; token: string }> {
  const invitation = await inviteByEmail(h, input);
  return { invitation, token: await deliverInvitation(h, invitation.id) };
}
