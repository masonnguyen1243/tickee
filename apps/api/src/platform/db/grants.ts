import type pg from 'pg';

/** Role DML dùng ở vai `api`/`worker`. Tên cố định theo AD-36. */
export const APP_DB_ROLE = 'tickee_app';

/**
 * Bảng chỉ cho INSERT/SELECT với `tickee_app` (`schema.table`). Thu UPDATE/DELETE/TRUNCATE sau khi cấp quyền,
 * nên quyền này vẫn bị chặn sau mỗi lần migrate. `checkout_funnel_events`: phễu mua (Story 3.1). `order_items`,
 * `order_answers`: bản chụp dòng Đơn và câu trả lời form lúc đặt (Story 3.2). `payment_events`: IPN Tingee đã nhận
 * (Story 3.5; `INSERT … ON CONFLICT DO NOTHING` chỉ cần INSERT; riêng cột `order_id` được UPDATE lại qua
 * `UPDATE_PROTECTED_COLUMNS`, Story 4.4-b). `moderation_log`: nhật ký khóa/mở khóa của Quản trị Tingee (Story 7.4).
 */
export const APPEND_ONLY_TABLES = [
  'public.audit_events',
  'public.checkout_funnel_events',
  'public.order_items',
  'public.order_answers',
  'public.payment_events',
  'public.moderation_log',
] as const;

/**
 * Cột `tickee_app` không được UPDATE (`schema.table` → tên cột). Sau mỗi lần migrate, bảng bị thu UPDATE cấp bảng rồi
 * được cấp lại UPDATE theo từng cột còn lại (đọc từ `information_schema.columns`), nên cột mới thêm sau vẫn ghi được.
 * `users.platform_admin`: cờ Quản trị Tingee chỉ đổi bằng CLI chạy role `tickee_migrator` (AD-26). DB chặn mọi UPDATE
 * cột này từ `tickee_app` (kể cả khi tầng ứng dụng có lỗi). INSERT KHÔNG bị chặn theo cột (Drizzle liệt kê mọi cột,
 * giá trị `default`, khi INSERT): `tickee_app` vẫn INSERT được dòng có cờ `true`; điều ngăn việc đó chỉ là Better Auth
 * không khai báo trường này nên không nhận từ input, và không code nào khác INSERT `users`.
 */
export const UPDATE_PROTECTED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  // `organization_id` (Story 11.1, AD-19): BTC của Tài khoản Thành viên không đổi sau khi tạo. `kind` không nằm ở đây vì
  // đăng ký bằng email của dòng người mua chuyển `buyer_record` → `owner_account`; trigger `users_kind_guard` (migration
  // 0060) chặn mọi lần đổi `kind` khác ở DB.
  'public.users': ['platform_admin', 'organization_id'],
  // Bản chụp bất biến của Đơn lúc đặt (Story 3.2): chỉ `status`, `payment_link`, `expires_at`, `updated_at` (và cột thêm
  // sau, vd. `cancel_reason` của Story 4.4) ghi được.
  'public.orders': [
    'id',
    'code',
    'user_id',
    'event_id',
    'organization_id',
    'total_amount',
    'buyer_name',
    'buyer_phone',
    'buyer_email',
    'refund_policy',
    'idempotency_key',
    'funnel_id',
    'created_at',
  ],
  // Vé (Story 3.3, AD-35): chủ thể và bản chụp lúc phát không đổi được. Ghi được: `status`, `cancel_reason`,
  // `checked_in_at`, `qr_key_version`, `updated_at` (và cột thêm sau).
  'public.tickets': [
    'id',
    'order_id',
    'event_id',
    'organization_id',
    'user_id',
    'ticket_type_id',
    'seq',
    'order_ticket_count',
    'holder_name',
    'ticket_type_name',
    'order_code',
    'issued_at',
  ],
  // Mục Cần xử lý (Story 3.6): khoản tiền, Đơn, BTC, loại và lý do cố định từ lúc tạo. Ghi được: `status`, `resolution`,
  // `dismiss_reason` (Story 4.4, và cột thêm sau).
  'public.review_items': ['id', 'organization_id', 'order_id', 'payment_event_id', 'type', 'reason', 'created_at'],
  // Khoản tiền Tingee (Story 3.5): vẫn trong `APPEND_ONLY_TABLES` (DELETE, TRUNCATE bị thu). Vòng cấp theo cột chạy sau
  // lệnh thu của bảng chỉ-thêm, nên chỉ `order_id` được UPDATE lại: "Ghép với Đơn" (Story 4.4-b) gắn khoản tiền của mục
  // `unmatched` vào Đơn. Trigger `payment_events_link_order_once` (migration 0026) chặn đổi `order_id` đã có và đổi cột
  // khác (kể cả cột thêm sau, vốn tự được cấp UPDATE ở đây).
  'public.payment_events': [
    'id',
    'organization_id',
    'kind',
    'status',
    'provider_order_id',
    'provider_transaction_code',
    'amount',
    'paid_amount',
    'paid_at',
    'status_code',
    'payment_method',
    'bill_id',
    'merchant_id',
    'request_id',
    'received_at',
  ],
  // Link mời CTV (Story 5.1): chỉ `revoked_at` ghi được ("Tạo link mới" thu hồi link cũ); token hash, Sự kiện và hạn cố
  // định từ lúc tạo.
  'public.checker_invites': ['id', 'organization_id', 'event_id', 'token_hash', 'expires_at', 'created_at'],
  // Thành viên Sự kiện (Story 10.1): chỉ `permissions`, `status`, `revoked_by`, `revoked_at` ghi được (sửa quyền, thu
  // hồi, khôi phục); BTC, Sự kiện, tài khoản, cách vào, người mời và lúc vào cố định từ lúc vào.
  // `assigned_by` (Story 11.3): người gán ghi lúc chèn; khôi phục bằng lệnh gán không đổi người gán đầu.
  'public.event_members': [
    'id',
    'organization_id',
    'event_id',
    'user_id',
    'invited_via',
    'invited_by',
    'created_at',
    'assigned_by',
  ],
  // Lời mời Sự kiện qua email (Story 10.2): chỉ `token_hash`, `email_sent_at` (worker gửi email), `accepted_at`,
  // `accepted_by` (nhận) và `revoked_at` (thu hồi, mời lại) ghi được; Sự kiện, email, tập quyền, hạn và người mời cố định.
  'public.event_invitations': [
    'id',
    'organization_id',
    'event_id',
    'email',
    'permissions',
    'expires_at',
    'invited_by',
    'created_at',
  ],
  // Lời mời chuyển quyền Owner (Story 10.5-a): chỉ `token_hash`, `email_sent_at` (worker gửi email), `accepted_at`,
  // `accepted_by` (nhận) và `revoked_at` (hủy, mời lại) ghi được; BTC, email, hạn và người mời cố định.
  'public.ownership_transfers': ['id', 'organization_id', 'email', 'expires_at', 'invited_by', 'created_at'],
  // Báo cáo Sự kiện (Story 7.3): chỉ `status`, `closed_at`, `closed_by` ghi được ("Đánh dấu đã xử lý", Story 7.4); Sự kiện,
  // BTC, người báo cáo, HMAC IP, lý do, mô tả và lúc gửi cố định từ lúc tạo.
  'public.event_reports': [
    'id',
    'event_id',
    'organization_id',
    'reporter_user_id',
    'reporter_ip_hmac',
    'reason',
    'description',
    'created_at',
  ],
};

const quoteIdent = (name: string) => `"${name.replaceAll('"', '""')}"`;

async function tableExists(client: pg.PoolClient, schema: string, name: string): Promise<boolean> {
  const { rows } = await client.query<{ exists: boolean }>('SELECT to_regclass($1) IS NOT NULL AS exists', [
    `${quoteIdent(schema)}.${quoteIdent(name)}`,
  ]);
  return rows[0]?.exists === true;
}

/**
 * Cấp quyền DML cho `tickee_app` trên mọi bảng hiện có (schema `public` và `pgboss`).
 * Bảng mới ở story sau tự có quyền nhờ `ALTER DEFAULT PRIVILEGES` trong migration 0000.
 * Idempotent; chạy bằng `tickee_migrator` sau migration. Chạy trong một transaction: GRANT bên dưới cấp lại
 * UPDATE/DELETE cho bảng append-only, nên lỗi giữa chừng không được để lại trạng thái chưa REVOKE.
 */
export async function grantAppRole(pool: pg.Pool, schemas: readonly string[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await grantInTransaction(client, schemas);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function grantInTransaction(client: pg.PoolClient, schemas: readonly string[]): Promise<void> {
  for (const schema of schemas) {
    const s = `"${schema.replaceAll('"', '""')}"`;
    await client.query(`GRANT USAGE ON SCHEMA ${s} TO ${APP_DB_ROLE}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${s} TO ${APP_DB_ROLE}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${s} TO ${APP_DB_ROLE}`);
    await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${s} TO ${APP_DB_ROLE}`);
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA ${s} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_DB_ROLE}`,
    );
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${s} GRANT USAGE, SELECT ON SEQUENCES TO ${APP_DB_ROLE}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${s} GRANT EXECUTE ON FUNCTIONS TO ${APP_DB_ROLE}`);
  }
  // Phải chạy sau GRANT ở trên (GRANT ... ON ALL TABLES cấp lại UPDATE/DELETE cho mọi bảng).
  for (const table of APPEND_ONLY_TABLES) {
    const [schema, name] = table.split('.') as [string, string];
    if (!schemas.includes(schema)) continue;
    if (!(await tableExists(client, schema, name))) continue;
    await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "${schema}"."${name}" FROM ${APP_DB_ROLE}`);
  }
  for (const [table, protectedColumns] of Object.entries(UPDATE_PROTECTED_COLUMNS)) {
    const [schema, name] = table.split('.') as [string, string];
    if (!schemas.includes(schema)) continue;
    if (!(await tableExists(client, schema, name))) continue;
    const { rows } = await client.query<{ column_name: string }>(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position',
      [schema, name],
    );
    const updatable = rows.map((r) => r.column_name).filter((c) => !protectedColumns.includes(c));
    const target = `${quoteIdent(schema)}.${quoteIdent(name)}`;
    // REVOKE cấp bảng thu luôn UPDATE theo cột đã cấp ở lần migrate trước (cột đã xóa/đổi tên không còn sót).
    await client.query(`REVOKE UPDATE ON TABLE ${target} FROM ${APP_DB_ROLE}`);
    if (updatable.length > 0) {
      await client.query(`GRANT UPDATE (${updatable.map(quoteIdent).join(', ')}) ON TABLE ${target} TO ${APP_DB_ROLE}`);
    }
  }
}
