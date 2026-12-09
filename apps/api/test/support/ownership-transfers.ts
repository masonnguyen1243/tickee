import { OwnershipTransferResponse, REAUTH_HEADER, type PendingOwnershipTransfer } from '@tickee/contracts';
import { sendOwnershipTransferInvitation } from '../../src/modules/organizer/ownership-transfer-jobs.js';
import { TEST_WEB_ORIGIN } from '../helpers.js';
import { FakeEmailTransport, reauthToken, type Harness } from '../identity/harness.js';

/*
 * Lời mời chuyển quyền Owner cho test (Story 10.5-a). Token chỉ ra đời trong worker lúc gửi email, nên test cần link phải
 * chạy đúng handler của job (`sendOwnershipTransferInvitation`) với transport giả rồi đọc token từ nội dung email.
 */

/** Link trong email: `{WEB_ORIGIN}/nhan-quyen-owner#<token>`. */
export const OWNERSHIP_TRANSFER_LINK = /\/nhan-quyen-owner#([A-Za-z0-9_-]+)/;

export const transferTokenInEmail = (text: string | undefined): string | undefined =>
  text?.match(OWNERSHIP_TRANSFER_LINK)?.[1];

export interface TransferInviteInput {
  orgId: string;
  organizationName: string;
  owner: { cookie: string };
  email: string;
}

/** Owner mời `email` qua API (xác nhận lại bằng mật khẩu test, gõ đúng tên BTC); lỗi → ném kèm body. */
export async function inviteOwnershipTransfer(h: Harness, input: TransferInviteInput): Promise<PendingOwnershipTransfer> {
  // Lấy lần xác nhận trước khi dựng request (supertest gắn request vào server ngay lúc tạo).
  const reauth = await reauthToken(h, input.owner);
  const res = await h.http
    .post(`/v1/orgs/${input.orgId}/ownership-transfer`)
    .set('cookie', input.owner.cookie)
    .set(REAUTH_HEADER, reauth)
    .send({ email: input.email, organizationName: input.organizationName });
  if (res.status !== 201) throw new Error(`inviteOwnershipTransfer: ${res.status} ${JSON.stringify(res.body)}`);
  return OwnershipTransferResponse.parse(res.body).transfer!;
}

/** Chạy handler của job cho lời mời `transferId` với transport giả; trả token trong email vừa gửi. */
export async function deliverOwnershipTransfer(h: Harness, transferId: string): Promise<string> {
  const email = new FakeEmailTransport();
  const outcome = await sendOwnershipTransferInvitation({ db: h.db, email, webOrigin: TEST_WEB_ORIGIN }, { transferId });
  const token = transferTokenInEmail(email.sent[0]?.text);
  if (outcome !== 'sent' || !token) throw new Error(`deliverOwnershipTransfer: ${outcome}, không thấy link trong email`);
  return token;
}

/** Mời rồi "gửi email": lời mời kèm token của link. */
export async function inviteOwnershipTransferWithToken(
  h: Harness,
  input: TransferInviteInput,
): Promise<{ transfer: PendingOwnershipTransfer; token: string }> {
  const transfer = await inviteOwnershipTransfer(h, input);
  return { transfer, token: await deliverOwnershipTransfer(h, transfer.id) };
}
