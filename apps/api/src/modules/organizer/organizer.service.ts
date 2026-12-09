import { Inject, Injectable } from '@nestjs/common';
import {
  AccountKind,
  ErrorCode,
  Role,
  type CreatedOrganization,
  type CreateOrganizationRequest,
  type Membership,
  type Organization,
  type SetContactPhoneRequest,
} from '@tickee/contracts';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, uniqueViolation, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { accountKindOf } from '../identity/index.js';
import {
  consumeReauth,
  lockLoginPhone,
  revokeOtherSessions,
  setLoginPhone,
  userContacts,
  type ReauthProof,
} from '../identity/index.js';
import { assertPhoneFree, contactPhoneInUse, READY_PHONE_KEY } from './contact-phone.js';
import { MerchantProvisioner } from './merchant-provisioning.js';
import { members, organizations } from './schema.js';

/** Read model cho mô-đun khác (vd. trang Sự kiện công khai): tên BTC trong `scope`; `null` nếu BTC không còn. */
export async function organizationNameOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<string | null> {
  const [row] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(orgScope(scope)({ organizationId: organizations.id }));
  return row?.name ?? null;
}

/** Read model cho `reporting` (mốc `version` của banner): lúc tạo BTC trong `scope`; `null` nếu BTC không còn. */
export async function organizationCreatedAtOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<Date | null> {
  const [row] = await db
    .select({ createdAt: organizations.createdAt })
    .from(organizations)
    .where(orgScope(scope)({ organizationId: organizations.id }));
  return row?.createdAt ?? null;
}

/**
 * Read model cho Trang Đơn của Người mua (Story 3.7): tên và kênh liên hệ BTC (SĐT, email đã nhập khi tạo BTC; `null`
 * khi không nhập) trong `scope`; BTC không còn → `null`. Kênh liên hệ là PII của BTC: chỉ trả cho Người mua của Đơn,
 * không log.
 */
export async function organizerContactOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<{ name: string; contactPhone: string | null; contactEmail: string | null } | null> {
  const [row] = await db
    .select({ name: organizations.name, contactPhone: organizations.contactPhone, contactEmail: organizations.contactEmail })
    .from(organizations)
    .where(orgScope(scope)({ organizationId: organizations.id }));
  return row ?? null;
}

/**
 * Read model cho nhật ký thao tác (Story 4.4, `reporting`): tên hiển thị của các thành viên *hiện tại* của BTC trong
 * `scope` theo lô id tài khoản, chỉ tên (không email). Tài khoản không có tên (đăng nhập OTP) → chuỗi rỗng; id không
 * phải thành viên BTC này (kể cả thành viên đã bị xóa) không có trong kết quả — bên gọi hiện tên chung. Danh sách rỗng →
 * không chạm DB.
 */
export async function memberNamesOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ userId: members.userId })
    .from(members)
    .where(and(orgScope(scope)(members), inArray(members.userId, ids)));
  const contacts = await userContacts(
    db,
    rows.map((r) => r.userId),
  );
  return new Map(rows.map((r) => [r.userId, contacts.get(r.userId)?.name ?? '']));
}

/**
 * Read model người nhận thông báo cấp BTC, và phần Owner của thông báo về một Sự kiện (Story 10.5, AD-26; email mất quyền
 * Google Sheets của `integration`): `userId` của Owner BTC trong `scope` lúc đọc. Mỗi BTC đúng một Owner (unique index),
 * nên kết quả có tối đa một người; BTC không còn → rỗng.
 */
export async function ownerUserIdsOf(db: DbExecutor, scope: Pick<AccessContext, 'organizationId'>): Promise<string[]> {
  const rows = await db
    .select({ userId: members.userId })
    .from(members)
    .where(and(orgScope(scope)(members), eq(members.role, Role.OWNER)))
    .orderBy(asc(members.createdAt), asc(members.id));
  return rows.map((row) => row.userId);
}

/**
 * `userId` có là Owner của BTC `organizationId` không; `false` khi không (kể cả BTC không tồn tại). Cổng `AccessResolver`
 * (`PermissionGuard`) và luồng không qua guard (nhận link soát vé, Story 5.2: Owner quét không cần lời mời; người cấp
 * Google Sheets) cùng đọc ở đây; nhận `tx` để đọc trong transaction của bên gọi. `lock: 'share'` khóa dòng Owner `FOR
 * SHARE` cho tới hết `tx` (callback OAuth Google Sheets kiểm lại ngay trước khi ghi người cấp, Story 6.6).
 */
export async function isOwnerOf(
  db: DbExecutor,
  userId: string,
  organizationId: string,
  options: { lock?: 'share' } = {},
): Promise<boolean> {
  const query = db
    .select({ id: members.id })
    .from(members)
    .where(and(orgScope({ organizationId })(members), eq(members.userId, userId), eq(members.role, Role.OWNER)));
  const [row] = await (options.lock ? query.for(options.lock) : query);
  return row !== undefined;
}

/** Tên của các BTC trong `organizationIds` (theo id); BTC không còn không có trong kết quả. Rỗng → không chạm DB. */
export async function organizationNamesOf(
  db: DbExecutor,
  organizationIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(organizationIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(inArray(organizations.id, ids));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** BTC mà `userId` là Owner, theo thời điểm tham gia tăng dần (`GET /v1/me/memberships`). Không có kênh liên hệ. */
export function ownedOrganizationsOf(db: DbExecutor, userId: string): Promise<Membership[]> {
  return db
    .select({ organizationId: members.organizationId, name: organizations.name, role: members.role })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(and(eq(members.userId, userId), eq(members.role, Role.OWNER)))
    .orderBy(asc(members.createdAt), asc(members.id))
    .then((rows) => rows.map((row) => ({ ...row, role: Role.OWNER })));
}

/** Body tạo BTC (`CreateOrganizationRequest`) sau khi qua schema (tên đã trim, liên hệ trống → `null`). */
export type CreateOrganizationInput = z.output<typeof CreateOrganizationRequest>;

/**
 * Tạo BTC, thêm `userId` làm Owner và ghi audit `organization.created` trong transaction `tx` của người gọi (đăng ký
 * tạo cả tài khoản trong cùng transaction). Không gọi Tingee: người gọi mở merchant con (`MerchantProvisioner.ensureWithin`)
 * SAU khi commit. SĐT đã thuộc BTC `ready` khác → `CONTACT_PHONE_IN_USE`. Audit chỉ ghi tên trường `name` (không giá trị;
 * kênh liên hệ không bao giờ vào audit).
 */
export async function createOrganizationFor(
  tx: Tx,
  userId: string,
  input: CreateOrganizationInput,
): Promise<CreatedOrganization> {
  // Tài khoản Thành viên không bao giờ là Owner (Story 11.1, AD-19): route đã bị `MemberAccountGuard` chặn; chặn cả ở đây.
  if ((await accountKindOf(tx, userId)) === AccountKind.MEMBER_ACCOUNT) {
    throw new AppError(ErrorCode.FORBIDDEN_ROLE, 'Tài khoản do BTC cấp không tạo BTC được.');
  }
  await assertPhoneFree(tx, { phone: input.contactPhone });
  const [org] = await tx
    .insert(organizations)
    .values({
      name: input.name,
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail,
      contactAddress: input.contactAddress,
    })
    .returning({ id: organizations.id, name: organizations.name });
  if (!org) throw new Error('INSERT organizations không trả về dòng nào');
  await tx.insert(members).values({ organizationId: org.id, userId, role: Role.OWNER });
  await audit.record(tx, {
    actorUserId: userId,
    organizationId: org.id,
    action: 'organization.created',
    target: { type: 'organization', id: org.id },
    changedFields: ['name'],
  });
  return { id: org.id, name: org.name, role: Role.OWNER };
}

@Injectable()
export class OrganizerService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(MerchantProvisioner) private readonly merchants: MerchantProvisioner,
  ) {}

  /**
   * Đổi SĐT liên hệ (Owner). Cùng số → trả nguyên trạng, không audit. Audit chỉ ghi tên trường, không bao giờ ghi số.
   * Số liên hệ cũng là số đăng nhập của Owner: `users.phone` đổi trong cùng transaction (`setLoginPhone`, dưới khóa
   * advisory của số đó nên không đua với một đăng ký bằng số này); số đã là số đăng nhập của tài khoản khác →
   * `PHONE_IN_USE`, không gì đổi. Ngoại lệ: Owner đang giữ nhiều BTC (dữ liệu trước đợt này) chỉ đổi số liên hệ của BTC
   * này, số đăng nhập giữ nguyên.
   *
   * Đổi số đăng nhập là thao tác nhạy cảm như đổi nơi nhận tiền: ngay khi số đăng nhập SẼ đổi thật, transaction tiêu một lần
   * xác nhận lại của session (`consumeReauth`; thiếu → `REAUTH_REQUIRED`, rollback nên không gì đổi và nhà cung cấp không bị
   * gọi), hủy MỌI session khác của Owner (thiết bị khác phải đăng nhập lại bằng số mới) và ghi audit cấp tài khoản
   * `account.login_phone_changed` (chỉ tên trường, không ghi số). Số đăng nhập không đổi (Owner nhiều BTC, cùng số) thì
   * không cần xác nhận lại.
   *
   * Thứ tự khóa toàn cục: số điện thoại → email → dòng. Khóa advisory của số mới được lấy TRƯỚC khi khóa dòng `organizations`
   * (đăng ký người được mời giữ khóa số rồi mới ghi `members`, cần khóa dòng BTC; đi ngược thì deadlock).
   */
  async setContactPhone(ctx: AccessContext, input: SetContactPhoneRequest, reauth: ReauthProof): Promise<Organization> {
    const phone = input.contactPhone;
    // Cần mở lại merchant con sau commit: BTC chưa `ready` (`none`/`conflict`) mà số đã đổi (hoặc nhập lại số khi còn `none`).
    let reprovision = false;
    try {
      await this.db.transaction(async (tx) => {
        await lockLoginPhone(tx, phone);
        const [current] = await tx
          .select({ contactPhone: organizations.contactPhone, state: organizations.tingeeMerchantState })
          .from(organizations)
          .where(orgScope(ctx)({ organizationId: organizations.id }))
          .for('update');
        if (!current) throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');
        if (current.contactPhone === phone) {
          reprovision = current.state === 'none';
          return;
        }
        const [owned] = await tx
          .select({ n: count() })
          .from(members)
          .where(and(eq(members.userId, ctx.userId), eq(members.role, Role.OWNER)));
        if ((owned?.n ?? 0) <= 1) {
          const loginChanged = await setLoginPhone(tx, ctx.userId, phone, () =>
            consumeReauth(tx, { userId: ctx.userId, ...reauth }),
          );
          if (loginChanged) {
            await revokeOtherSessions(tx, ctx.userId, reauth.sessionId);
            await audit.record(tx, {
              actorUserId: ctx.userId,
              organizationId: null,
              action: 'account.login_phone_changed',
              target: { type: 'user', id: ctx.userId },
              changedFields: ['phone'],
            });
          }
        }
        await assertPhoneFree(tx, { phone, exceptOrganizationId: ctx.organizationId });
        // BTC `ready`: chỉ đổi số trong Tickee (merchant đã được chứng minh). Chưa `ready`: merchant cũ gắn với số cũ nên
        // bỏ, về `none` để `ensure` mở theo số mới.
        reprovision = current.state !== 'ready';
        await tx
          .update(organizations)
          .set({
            contactPhone: phone,
            ...(reprovision
              ? {
                  tingeeMerchantId: null,
                  tingeeConflictMerchantId: null,
                  tingeeMerchantClaimUntil: null,
                  tingeeMerchantState: 'none' as const,
                  tingeeMerchantConflictSince: null,
                }
              : {}),
          })
          .where(orgScope(ctx)({ organizationId: organizations.id }));
        await audit.record(tx, {
          actorUserId: ctx.userId,
          organizationId: ctx.organizationId,
          action: 'organization.contact_phone_changed',
          target: { type: 'organization', id: ctx.organizationId },
          changedFields: ['contact_phone'],
        });
      });
    } catch (err) {
      if (uniqueViolation(err) === READY_PHONE_KEY) throw contactPhoneInUse();
      throw err;
    }
    if (reprovision) await this.merchants.ensureWithin(ctx.organizationId);
    return this.getOrganization(ctx);
  }

  async getOrganization(ctx: AccessContext): Promise<Organization> {
    const [org] = await this.db.orm
      .select({
        id: organizations.id,
        name: organizations.name,
        contactPhone: organizations.contactPhone,
        contactEmail: organizations.contactEmail,
        contactAddress: organizations.contactAddress,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .where(orgScope(ctx)({ organizationId: organizations.id }));
    // Guard đã xác nhận Owner (`org.read`); BTC biến mất giữa chừng thì coi như không còn là thành viên.
    if (!org) throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');
    return { ...org, role: Role.OWNER, createdAt: org.createdAt.toISOString() };
  }

  /** `userId` có là Owner của BTC không (cổng `AccessResolver`). */
  isOwner(userId: string, organizationId: string): Promise<boolean> {
    return isOwnerOf(this.db.orm, userId, organizationId);
  }
}
