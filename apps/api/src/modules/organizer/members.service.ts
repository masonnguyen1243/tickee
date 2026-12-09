import { Inject, Injectable } from '@nestjs/common';
import type { MemberList } from '@tickee/contracts';
import { asc } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { userContacts } from '../identity/index.js';
import { members } from './schema.js';

/**
 * Thành viên cấp BTC (FR-4). Vai cấp BTC chỉ có Owner (Story 10.1); người khác vào từng Sự kiện qua Thành viên Sự kiện
 * (`event-access`; bảng "ai đang ở Sự kiện nào" của trang này ghép ở `flows`). Đọc qua `orgScope(ctx)`.
 */
@Injectable()
export class MembersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Thành viên cấp BTC (Owner). */
  async list(ctx: AccessContext): Promise<MemberList> {
    const memberRows = await this.db.orm
      .select({ id: members.id, userId: members.userId, role: members.role, createdAt: members.createdAt })
      .from(members)
      .where(orgScope(ctx)(members))
      .orderBy(asc(members.createdAt), asc(members.id));
    const contacts = await userContacts(
      this.db.orm,
      memberRows.map((m) => m.userId),
    );
    return {
      members: memberRows.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        email: contacts.get(m.userId)?.email ?? '',
        phone: contacts.get(m.userId)?.phone ?? null,
        name: contacts.get(m.userId)?.name ?? '',
        joinedAt: m.createdAt.toISOString(),
      })),
    };
  }
}
