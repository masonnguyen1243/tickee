import {
  AccountKind,
  ErrorCode,
  maskEmail,
  organizationNameConfirmed,
  type AcceptedOwnershipTransfer,
  type InviteOwnershipTransferRequest,
  type OwnershipTransferEmailMismatchDetails,
  type OwnershipTransferPreview,
  type OwnershipTransferResponse,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  deleteMembersOfUser,
  lockMembersOfUser,
  revokePendingEventInvitationsOf,
} from '../modules/event-access/index.js';
import { accountKindOf, consumeReauth, userContacts, type ReauthProof } from '../modules/identity/index.js';
import { revokeSheetConnectionsOfGrantor } from '../modules/integration/index.js';
import {
  assertOwnershipTransferQuota,
  createOwnershipTransfer,
  enqueueOwnershipTransferred,
  isOwnerOf,
  lockOrganizationRow,
  lockOwnerRow,
  lockOrganizationRowById,
  markOwnershipTransferAccepted,
  organizationLockOf,
  organizationNameOf,
  ownershipTransferByToken,
  pendingOwnershipTransferOf,
  replaceOwner,
  resendOwnershipTransferEmail,
  revokePendingOwnershipTransfers,
  type OwnershipTransferStatus,
} from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { realtime } from '../platform/realtime/index.js';

/*
 * Chuyển quyền Owner theo email người nhận (Story 10.5-a, FR-4, AD-26). Ở flows vì ghép `organizer` (lời mời, dòng Owner,
 * khóa BTC), `identity` (xác nhận lại, email của tài khoản), `event-access` (xóa dòng Thành viên Sự kiện của Owner mới)
 * và `integration` (kết nối Google Sheets do Owner cũ cấp), mà `organizer` không được gọi hai mô-đun sau. Token chỉ được
 * `organizer` băm để tìm lời mời; không vào log hay audit. Email người nhận không vào audit hay log. Không đổi tài khoản
 * nhận tiền, key Tingee, Token, số điện thoại liên hệ của BTC hay phiên đăng nhập của ai.
 */

export interface OwnershipTransferDeps {
  db: Database;
  boss: PgBoss;
}

/** Email thật (chữ thường) của tài khoản `userId`; tài khoản chỉ có số điện thoại, hoặc không còn → `null`. */
async function accountEmailOf(db: DbExecutor, userId: string): Promise<string | null> {
  const contact = (await userContacts(db, [userId])).get(userId);
  return contact?.email?.toLowerCase() ?? null;
}

/** Bốn lỗi về link, mỗi trường hợp một mã và một câu; không câu nào nêu tên BTC hay email. */
const LINK_ERRORS: Record<Exclude<OwnershipTransferStatus, 'usable'>, () => AppError> = {
  expired: () =>
    new AppError(
      ErrorCode.OWNERSHIP_TRANSFER_EXPIRED,
      'Lời mời nhận quyền Owner đã hết hạn. Liên hệ người mời để nhận lời mời mới.',
    ),
  used: () => new AppError(ErrorCode.OWNERSHIP_TRANSFER_USED, 'Lời mời nhận quyền Owner này đã được dùng.'),
  cancelled: () =>
    new AppError(ErrorCode.OWNERSHIP_TRANSFER_CANCELLED, 'Lời mời nhận quyền Owner này đã bị hủy.'),
};

const transferInvalid = () =>
  new AppError(ErrorCode.OWNERSHIP_TRANSFER_INVALID, 'Link nhận quyền Owner không đúng. Mở lại link trong email.');

/**
 * BTC đang bị Quản trị Tingee khóa (Story 7.4) không đổi Owner được (Mason, 08/12/2026): mời và nhận trả `409
 * ORGANIZATION_LOCKED`, không ghi gì. Gọi sau khi đã khóa dòng BTC. Hủy lời mời vẫn được; xem trước vẫn được.
 */
async function assertOrganizationNotLocked(tx: Tx, scope: Pick<AccessContext, 'organizationId'>): Promise<void> {
  if ((await organizationLockOf(tx, scope)) !== null) {
    throw new AppError(
      ErrorCode.ORGANIZATION_LOCKED,
      'BTC đang bị Tingee khóa, không chuyển quyền Owner được. Liên hệ Tingee.',
    );
  }
}

/**
 * Guard kiểm Owner trước khi lệnh lấy khóa dòng BTC: một request đã qua guard rồi chờ khóa trong lúc một lần nhận quyền
 * commit sẽ chạy với tư cách Owner cũ. Kiểm lại ngay sau khi có khóa → `403 NOT_A_MEMBER`, không ghi gì.
 */
async function assertStillOwner(tx: Tx, ctx: AccessContext): Promise<void> {
  if (!(await isOwnerOf(tx, ctx.userId, ctx.organizationId))) {
    throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');
  }
}

/** `GET …/ownership-transfer`: lời mời đang chờ còn hạn của BTC, không có thì `null`. */
export async function getOwnershipTransfer(db: Database, ctx: AccessContext): Promise<OwnershipTransferResponse> {
  return { transfer: await pendingOwnershipTransferOf(db.orm, ctx) };
}

/**
 * `POST …/ownership-transfer`: một transaction, theo thứ tự:
 * 1. khóa dòng BTC `FOR UPDATE` (các lần mời, hủy và nhận của một BTC chạy tuần tự); người gọi không còn là Owner (vừa
 *    có người nhận quyền) → `403 NOT_A_MEMBER`; BTC đang bị Tingee khóa → `409 ORGANIZATION_LOCKED`;
 * 2. tên BTC gõ lại không khớp tên hiện tại → `422 OWNERSHIP_TRANSFER_NAME_MISMATCH`;
 * 3. email là của chính Owner → `409 OWNERSHIP_TRANSFER_SELF`;
 * 4. quá hạn mức 24 giờ → `429 OWNERSHIP_TRANSFER_LIMIT_REACHED`;
 * 5. tiêu lần xác nhận lại (`403 REAUTH_REQUIRED`): sau các kiểm trên nên lỗi ở bước 2–4 không tốn lần xác nhận;
 * 6. `organizer.createOwnershipTransfer`: thu hồi lời mời đang chờ, chèn, audit, enqueue email bằng chính `tx`.
 * Mời được email chưa có tài khoản (không lộ email đó có tài khoản hay không). Owner vẫn là Owner tới khi người kia nhận.
 * Người gọi đã `ready()` queue email mời và queue báo Owner trước transaction.
 */
export async function inviteOwnershipTransfer(
  deps: OwnershipTransferDeps,
  ctx: AccessContext,
  input: InviteOwnershipTransferRequest,
  reauth: ReauthProof,
): Promise<OwnershipTransferResponse> {
  return deps.db.transaction(async (tx) => {
    await lockOrganizationRow(tx, ctx);
    await assertStillOwner(tx, ctx);
    await assertOrganizationNotLocked(tx, ctx);
    const organizationName = await organizationNameOf(tx, ctx);
    if (organizationName === null || !organizationNameConfirmed(input.organizationName, organizationName)) {
      throw new AppError(ErrorCode.OWNERSHIP_TRANSFER_NAME_MISMATCH, 'Tên BTC gõ lại chưa đúng.');
    }
    if ((await accountEmailOf(tx, ctx.userId)) === input.email) {
      throw new AppError(ErrorCode.OWNERSHIP_TRANSFER_SELF, 'Email này là của bạn. Bạn đang là Owner của BTC.');
    }
    await assertOwnershipTransferQuota(tx, ctx);
    await consumeReauth(tx, { userId: ctx.userId, ...reauth });
    return { transfer: await createOwnershipTransfer(tx, deps.boss, ctx, input.email) };
  });
}

/**
 * `POST …/ownership-transfer/cancel`: khóa dòng BTC rồi thu hồi lời mời đang chờ (audit `ownership_transfer.cancelled`);
 * link trong email hết dùng. Không có lời mời đang chờ → không ghi gì. Người gọi không còn là Owner → `403 NOT_A_MEMBER`.
 * BTC đang bị Tingee khóa vẫn hủy được.
 */
export async function cancelOwnershipTransfer(db: Database, ctx: AccessContext): Promise<void> {
  await db.transaction(async (tx) => {
    await lockOrganizationRow(tx, ctx);
    await assertStillOwner(tx, ctx);
    await revokePendingOwnershipTransfers(tx, ctx, ctx.userId);
  });
}

/**
 * `POST …/ownership-transfer/:transferId/resend` (Story 10.5-c): khóa dòng BTC (như mời và hủy; người gọi không còn là
 * Owner → `403 NOT_A_MEMBER`) rồi `organizer.resendOwnershipTransferEmail`: gửi lại job email của đúng lời mời
 * `transferId` (không phải lời mời đang chờ của BTC → `404 NOT_FOUND`). Không cần xác
 * nhận lại (không đổi người nhận, lời mời đã được xác nhận lúc tạo), không xét tên BTC hay hạn mức. BTC đang bị Tingee
 * khóa vẫn gửi lại được (lệnh nhận mới là nơi chặn). Người gọi đã `ready()` queue email mời trước transaction.
 */
export async function resendOwnershipTransfer(
  deps: OwnershipTransferDeps,
  ctx: AccessContext,
  transferId: string,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await lockOrganizationRow(tx, ctx);
    await assertStillOwner(tx, ctx);
    await resendOwnershipTransferEmail(tx, deps.boss, ctx, transferId);
  });
}

/**
 * Xem trước (`userId` `null` khi ẩn danh): lời mời còn hiệu lực và người mời còn là Owner → tên BTC, email được mời đã
 * che và `emailMatches` (tài khoản đang đăng nhập có đúng email đó; `null` khi ẩn danh). Còn lại → lỗi link tương ứng.
 */
export async function previewOwnershipTransfer(
  db: Database,
  userId: string | null,
  token: string,
): Promise<OwnershipTransferPreview> {
  const transfer = await ownershipTransferByToken(db.orm, token);
  if (!transfer) throw transferInvalid();
  if (transfer.status !== 'usable') throw LINK_ERRORS[transfer.status]();
  const organizationName = await organizationNameOf(db.orm, transfer);
  if (organizationName === null) throw transferInvalid();
  if (!(await isOwnerOf(db.orm, transfer.invitedBy, transfer.organizationId))) throw LINK_ERRORS.cancelled();
  return {
    organizationName,
    maskedEmail: maskEmail(transfer.email),
    emailMatches: userId === null ? null : (await accountEmailOf(db.orm, userId)) === transfer.email,
  };
}

/**
 * Nhận quyền Owner bằng tài khoản đang đăng nhập, một transaction, theo thứ tự:
 * 0. Tài khoản Thành viên (`kind = member_account`) → `403 FORBIDDEN_ROLE` (Story 11.1);
 * 1. tra lời mời theo token (không khóa) để biết BTC; không có → `404 OWNERSHIP_TRANSFER_INVALID`;
 * 2. khóa dòng Owner và các dòng `event_members` của người nhận, rồi dòng BTC `FOR UPDATE` (hai lần nhận song song, mời
 *    lại và hủy xếp hàng ở đây);
 * 3. đọc lại lời mời `FOR UPDATE`; hết hạn, đã dùng, đã hủy → lỗi link tương ứng;
 * 4. người mời không còn là Owner của BTC → `409 OWNERSHIP_TRANSFER_CANCELLED`; BTC đang bị Tingee khóa → `409
 *    ORGANIZATION_LOCKED`;
 * 5. tài khoản không có đúng email của lời mời (email khác, hoặc không có email) → `409
 *    OWNERSHIP_TRANSFER_EMAIL_MISMATCH` kèm email đã che;
 * 6. xóa dòng Owner cũ, chèn dòng Owner mới (`organizer.replaceOwner`); Owner cũ không nhận dòng nào;
 * 7. xóa mọi dòng `event_members` của Owner mới trong BTC (mọi trạng thái); thu hồi lời mời Sự kiện đang chờ gửi tới
 *    email của Owner mới ở BTC (audit `event_invitation.revoked`, actor là Owner mới);
 * 8. kết nối Google Sheets do Owner cũ cấp ở BTC chuyển `auth_revoked` (`grantor_removed`);
 * 9. đánh dấu lời mời đã nhận, thu hồi mọi lời mời chuyển quyền còn lại của BTC;
 * 10. audit `member.ownership_transferred`, `access_changed` cho Owner cũ và Owner mới, enqueue email báo hai người bằng
 *     chính `tx`.
 * Người gọi đã `SheetRevocationQueues.ready()` và `OwnershipTransferredQueues.ready()` trước transaction.
 */
export async function acceptOwnershipTransfer(
  deps: OwnershipTransferDeps,
  userId: string,
  token: string,
): Promise<AcceptedOwnershipTransfer> {
  return deps.db.transaction(async (tx) => {
    // Tài khoản Thành viên không bao giờ là Owner (Story 11.1, AD-19): guard đã chặn route; flow chặn lần nữa theo `kind`.
    if ((await accountKindOf(tx, userId)) === AccountKind.MEMBER_ACCOUNT) {
      throw new AppError(ErrorCode.FORBIDDEN_ROLE, 'Tài khoản do BTC cấp không nhận quyền Owner được.');
    }
    const found = await ownershipTransferByToken(tx, token);
    if (!found) throw transferInvalid();
    const scope = { organizationId: found.organizationId };
    // Thứ tự khóa như lệnh cấp Google Sheets (dòng quyền `FOR SHARE` → dòng BTC qua khóa ngoại): dòng Owner và các dòng
    // thành viên của người nhận trước, dòng BTC sau. Đảo thứ tự thì hai lệnh chờ nhau (deadlock).
    await lockOwnerRow(tx, scope);
    await lockMembersOfUser(tx, scope, userId);
    if (!(await lockOrganizationRowById(tx, scope.organizationId))) throw transferInvalid();
    const transfer = await ownershipTransferByToken(tx, token, { lock: 'update' });
    if (!transfer) throw transferInvalid();
    if (transfer.status !== 'usable') throw LINK_ERRORS[transfer.status]();
    const previousOwnerUserId = transfer.invitedBy;
    if (!(await isOwnerOf(tx, previousOwnerUserId, scope.organizationId))) throw LINK_ERRORS.cancelled();
    await assertOrganizationNotLocked(tx, scope);

    if ((await accountEmailOf(tx, userId)) !== transfer.email) {
      const details: OwnershipTransferEmailMismatchDetails = { maskedEmail: maskEmail(transfer.email) };
      throw new AppError(ErrorCode.OWNERSHIP_TRANSFER_EMAIL_MISMATCH, 'Lời mời này gửi tới một email khác.', {
        details,
      });
    }
    // Lệnh mời đã chặn email của chính Owner; còn lại là Owner đổi email tài khoản sang email được mời sau khi mời.
    if (userId === previousOwnerUserId) {
      throw new AppError(ErrorCode.OWNERSHIP_TRANSFER_SELF, 'Bạn đang là Owner của BTC này.');
    }

    if (!(await replaceOwner(tx, scope, previousOwnerUserId, userId))) throw LINK_ERRORS.cancelled();
    await deleteMembersOfUser(tx, scope, userId);
    // Lời mời Sự kiện đang chờ gửi tới email của Owner mới ở BTC này không còn nghĩa (Owner có mọi quyền): thu hồi.
    await revokePendingEventInvitationsOf(tx, { ...scope, userId }, null, transfer.email);
    await revokeSheetConnectionsOfGrantor(tx, deps.boss, scope.organizationId, previousOwnerUserId);
    if (!(await markOwnershipTransferAccepted(tx, transfer.id, userId))) throw LINK_ERRORS.used();
    await revokePendingOwnershipTransfers(tx, scope, null);

    await audit.record(tx, {
      actorUserId: userId,
      organizationId: scope.organizationId,
      action: 'member.ownership_transferred',
      target: { type: 'user', id: userId },
      changedFields: ['role'],
    });
    // Quyền của cả hai người ở BTC vừa đổi: stream SSE của họ đóng khi `tx` commit (Story 11.1, AD-17).
    await realtime.accessChanged(tx, { userId: previousOwnerUserId, organizationId: scope.organizationId });
    await realtime.accessChanged(tx, { userId, organizationId: scope.organizationId });
    await enqueueOwnershipTransferred(deps.boss, tx, {
      organizationId: scope.organizationId,
      previousOwnerUserId,
      newOwnerUserId: userId,
    });
    return { organizationId: scope.organizationId };
  });
}
