import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../platform/db/index.js';
import { users } from '../identity/schema.js';

/** BTC (Ban tổ chức). Kênh liên hệ là PII (`PII_COLUMNS.organizer`): log tự che, không bao giờ vào audit. */
export const organizations = pgTable(
  'organizations',
  {
    id: id(),
    name: text('name').notNull(),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    contactAddress: text('contact_address'),
    /** Merchant con của BTC dưới Master Merchant; `null` khi chưa mở. */
    tingeeMerchantId: bigint('tingee_merchant_id', { mode: 'number' }),
    /** `none` chưa mở; `ready` đã có merchant con; `conflict` SĐT đã dính merchant khác, chưa dùng được. */
    tingeeMerchantState: text('tingee_merchant_state', { enum: ['none', 'ready', 'conflict'] })
      .notNull()
      .default('none'),
    tingeeMerchantConflictSince: timestamptz('tingee_merchant_conflict_since'),
    /**
     * Quyền gọi `merchant/create` cho BTC đang được một tiến trình giữ tới mốc này (nhà cung cấp không chống trùng khi hai
     * lời gọi tạo đồng thời). `NULL` hoặc đã qua mốc = chưa ai giữ. Xem `merchant-provisioning.ts`.
     */
    tingeeMerchantClaimUntil: timestamptz('tingee_merchant_claim_until'),
    tingeeShopId: bigint('tingee_shop_id', { mode: 'number' }),
    /**
     * Merchant mà BTC từng chắc chắn sở hữu theo mô hình key riêng của BTC (bằng chứng cũ, gắn với MERCHANT chứ không gắn
     * với SĐT). `ensure` chỉ coi merchant là của BTC khi id nhà cung cấp trả về đúng bằng giá trị này.
     */
    tingeeVerifiedMerchantId: bigint('tingee_verified_merchant_id', { mode: 'number' }),
    /** Merchant nhà cung cấp trả về khi BTC ở `conflict`, chờ Quản trị duyệt. Không unique: nhiều BTC có thể cùng chờ một id. */
    tingeeConflictMerchantId: bigint('tingee_conflict_merchant_id', { mode: 'number' }),
    /**
     * Khóa định tuyến IPN của BTC (AD-7): URL IPN là `{API_PUBLIC_URL}/v1/payments/tingee/ipn/{ipnKey}`. Chuỗi ngẫu
     * nhiên 128 bit (base64url), không phải secret. Sinh khi BTC lưu credential Tingee lần đầu và không đổi khi đổi key
     * (BTC không phải dán lại URL IPN). Đặt ở BTC, không ở credential: "mỗi BTC một chuỗi" (Story 2.6 › Design Notes).
     */
    tingeeIpnKey: text('tingee_ipn_key'),
    /**
     * Dịch vụ thanh toán của BTC (AD-32, Story 4.2, `PaymentServiceStatus`): `suspended` khi `create-link` bằng key hiện
     * hành bị Tingee từ chối vì hết Token (`token`), merchant bị khóa (`tingee_disabled`), key không còn dùng được
     * (`credential_invalid`), key chưa được cấp quyền "Cổng thanh toán" (`gateway_permission_missing`) hoặc VA của tài
     * khoản mặc định chưa dùng được với Cổng thanh toán (`payout_account_not_allowed`, Story 4.2-d); mọi Hạng vé > 0đ
     * "Tạm ngừng bán" (`ordering.sellability`). Bật/tắt bằng compare-and-set (`payment-service-flag.ts`).
     */
    paymentServiceStatus: text('payment_service_status', { enum: ['active', 'suspended'] })
      .notNull()
      .default('active'),
    /** Lý do ngắt (`PaymentServiceReason`); có đúng khi `suspended`. */
    paymentServiceReason: text('payment_service_reason', {
      enum: [
        'token',
        'tingee_disabled',
        'credential_invalid',
        'gateway_permission_missing',
        'payout_account_not_allowed',
      ],
    }),
    /** Lúc bắt đầu ngắt (giữ nguyên khi chỉ đổi lý do); có đúng khi `suspended`. */
    paymentServiceSince: timestamptz('payment_service_since'),
    /** Lần dò gần nhất (job dò hoặc "Kiểm tra lại"); giữ qua các lần bật/tắt cờ, `null` khi chưa dò lần nào. */
    paymentServiceCheckedAt: timestamptz('payment_service_checked_at'),
    /**
     * Ngưỡng cảnh báo Token Owner đặt (Story 4.5-b, `TOKEN_ALERT_THRESHOLD_MIN`…`MAX`); `null`: chưa đặt hoặc đã tắt. Chỉ
     * lưu ngưỡng, không bao giờ lưu số dư, hạn mức hay Token khả dụng.
     */
    tokenAlertThreshold: bigint('token_alert_threshold', { mode: 'number' }),
    /**
     * Lúc Token khả dụng xuống dưới ngưỡng lần gần nhất (đồng hồ DB; `token-alert.ts`, compare-and-set từ `null`); `null`:
     * không dưới ngưỡng. Mỗi giá trị là một lần vượt ngưỡng: khóa chống gửi lặp email và `version` của banner. Chỉ khác
     * `null` khi có ngưỡng.
     */
    tokenBelowThresholdSince: timestamptz('token_below_threshold_since'),
    /**
     * Quản trị Tingee khóa BTC (Story 7.4, AD-27): trục riêng, không đổi trạng thái nào khác. Ba cột cùng có hoặc cùng
     * `NULL` (CHECK). Đặt/xóa bằng `FOR UPDATE` + compare-and-set (`organization-moderation.ts`). Khóa chỉ chặn bán và lệnh
     * ghi của BTC lên Sự kiện; `lock_reason` chỉ Quản trị Tingee và thành viên BTC (`notices`) thấy.
     */
    lockedAt: timestamptz('locked_at'),
    /** Quản trị Tingee khóa BTC. Không FK, như `events.locked_by`. */
    lockedBy: uuid('locked_by'),
    lockReason: text('lock_reason'),
    createdAt: createdAt(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex('organizations_tingee_ipn_key_key').on(t.tingeeIpnKey),
    unique('organizations_tingee_merchant_id_key').on(t.tingeeMerchantId),
    check('organizations_tingee_merchant_state_check', sql`${t.tingeeMerchantState} IN ('none', 'ready', 'conflict')`),
    // `tingee_merchant_id` có đúng khi `ready`; id chờ duyệt chỉ có khi `conflict`: BTC chưa được chứng minh không giữ mã merchant.
    check(
      'organizations_tingee_merchant_consistent_check',
      sql`(${t.tingeeMerchantState} = 'ready') = (${t.tingeeMerchantId} IS NOT NULL) AND (${t.tingeeConflictMerchantId} IS NULL OR ${t.tingeeMerchantState} = 'conflict')`,
    ),
    // Một SĐT chỉ thuộc một BTC đã có merchant con (`ready`).
    uniqueIndex('organizations_ready_contact_phone_key')
      .on(t.contactPhone)
      .where(sql`${t.tingeeMerchantState} = 'ready'`),
    check('organizations_payment_service_status_check', sql`${t.paymentServiceStatus} IN ('active', 'suspended')`),
    // Lý do và mốc bắt đầu có đúng khi `suspended`.
    check(
      'organizations_payment_service_reason_check',
      sql`(${t.paymentServiceStatus} = 'active' AND ${t.paymentServiceReason} IS NULL AND ${t.paymentServiceSince} IS NULL) OR (${t.paymentServiceStatus} = 'suspended' AND ${t.paymentServiceReason} IN ('token', 'tingee_disabled', 'credential_invalid', 'gateway_permission_missing', 'payout_account_not_allowed') AND ${t.paymentServiceSince} IS NOT NULL)`,
    ),
    // Job dò và danh sách của Quản trị Tingee chỉ đọc BTC `suspended` (ít dòng).
    index('organizations_payment_service_suspended_idx')
      .on(t.paymentServiceSince)
      .where(sql`${t.paymentServiceStatus} = 'suspended'`),
    // Ngưỡng cảnh báo Token: số nguyên 1…10^12 (Story 4.5-b).
    check(
      'organizations_token_alert_threshold_check',
      sql`${t.tokenAlertThreshold} IS NULL OR (${t.tokenAlertThreshold} >= 1 AND ${t.tokenAlertThreshold} <= 1000000000000)`,
    ),
    // Chỉ dưới ngưỡng khi đã có ngưỡng.
    check(
      'organizations_token_below_threshold_since_check',
      sql`${t.tokenBelowThresholdSince} IS NULL OR ${t.tokenAlertThreshold} IS NOT NULL`,
    ),
    // Job dò Token mỗi giờ chỉ đọc BTC có ngưỡng.
    index('organizations_token_alert_idx')
      .on(t.id)
      .where(sql`${t.tokenAlertThreshold} IS NOT NULL`),
    // Khóa BTC (Story 7.4): ba cột cùng có hoặc cùng `NULL`.
    check(
      'organizations_lock_check',
      sql`(${t.lockedAt} IS NULL AND ${t.lockedBy} IS NULL AND ${t.lockReason} IS NULL) OR (${t.lockedAt} IS NOT NULL AND ${t.lockedBy} IS NOT NULL AND ${t.lockReason} IS NOT NULL)`,
    ),
  ],
);

/**
 * Thành viên cấp BTC: chỉ có Owner (Story 10.1; CHECK `members_role_check` chỉ nhận `owner` từ migration 0059). Unique
 * index một phần chỉ bảo đảm tối đa một Owner mỗi BTC; "đúng một" do luồng tạo BTC (cùng transaction) giữ, DB không
 * chặn BTC không có Owner.
 */
export const members = pgTable(
  'members',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: text('role', { enum: ['owner'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('members_organization_id_user_id_key').on(t.organizationId, t.userId),
    uniqueIndex('members_one_owner_per_organization_key').on(t.organizationId).where(sql`${t.role} = 'owner'`),
    index('members_user_id_idx').on(t.userId),
    check('members_role_check', sql`${t.role} = 'owner'`),
  ],
);

/**
 * Lời mời chuyển quyền Owner theo email người nhận (Story 10.5-a, AD-26). `email` là PII: không vào audit hay log.
 * `token_hash` (SHA-256 của token 128 bit) do worker ghi lúc gửi email, nên còn `null` tới khi job chạy; token thô chỉ nằm
 * trong email. Mỗi BTC có tối đa một lời mời đang chờ (chưa nhận, chưa thu hồi); lời mời quá hạn vẫn tính là đang chờ
 * tới khi bị thu hồi hoặc mời lại. Chỉ `token_hash`, `email_sent_at`, `accepted_at`, `accepted_by`, `revoked_at` được
 * UPDATE (`UPDATE_PROTECTED_COLUMNS`). Người mời và người nhận không có FK (như `event_members.user_id`).
 */
export const ownershipTransfers = pgTable(
  'ownership_transfers',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** Đã chuẩn hóa (trim, chữ thường). */
    email: text('email').notNull(),
    tokenHash: text('token_hash'),
    expiresAt: timestamptz('expires_at').notNull(),
    emailSentAt: timestamptz('email_sent_at'),
    acceptedAt: timestamptz('accepted_at'),
    acceptedBy: uuid('accepted_by'),
    revokedAt: timestamptz('revoked_at'),
    invitedBy: uuid('invited_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('ownership_transfers_token_hash_key').on(t.tokenHash),
    uniqueIndex('ownership_transfers_one_pending_per_organization_key')
      .on(t.organizationId)
      .where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    // Hạn mức 24 giờ đọc theo BTC.
    index('ownership_transfers_organization_id_created_at_idx').on(t.organizationId, t.createdAt),
    check('ownership_transfers_token_hash_check', sql`${t.tokenHash} IS NULL OR ${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    // Đã nhận thì có người nhận; một lời mời không vừa đã nhận vừa bị thu hồi.
    check(
      'ownership_transfers_accepted_check',
      sql`(${t.acceptedAt} IS NULL) = (${t.acceptedBy} IS NULL) AND NOT (${t.acceptedAt} IS NOT NULL AND ${t.revokedAt} IS NOT NULL)`,
    ),
  ],
);

/**
 * API key Tingee của BTC (Story 2.6, AD-9, AD-10): mỗi BTC dùng tài khoản merchant Tingee của chính mình. Secret Token chỉ
 * lưu dạng ciphertext AES-256-GCM có phiên bản (`v<k>:…`, `platform/crypto`), không bao giờ trả về web hay ghi log.
 * Mỗi BTC có tối đa một credential hiện hành (`retired_at IS NULL`); credential cũ không xóa (IPN và Đối soát bù của Đơn
 * đã tạo bằng nó, AD-35).
 */
export const tingeeCredentials = pgTable(
  'tingee_credentials',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** `x-client-id`; web chỉ thấy dạng che (`maskTingeeClientId`). */
    clientId: text('client_id').notNull(),
    secretTokenCiphertext: text('secret_token_ciphertext').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    retiredAt: timestamptz('retired_at'),
  },
  (t) => [
    uniqueIndex('tingee_credentials_one_current_per_organization_key')
      .on(t.organizationId)
      .where(sql`${t.retiredAt} IS NULL`),
    index('tingee_credentials_organization_id_created_at_idx').on(t.organizationId, t.createdAt),
    // Lưới an toàn: không bao giờ lưu plaintext (ciphertext luôn có tiền tố phiên bản khóa).
    check('tingee_credentials_secret_token_ciphertext_check', sql`${t.secretTokenCiphertext} ~ '^v[1-9][0-9]*:'`),
  ],
);

/**
 * Tài khoản nhận tiền đã chọn (Story 2.6): một VA trong tài khoản Tingee của BTC, đọc bằng credential `tingee_credential_id`.
 * Một BTC có nhiều tài khoản hiện hành (`retired_at IS NULL`), mỗi VA tối đa một lần. Hủy liên kết là đặt
 * `retired_at`, không xóa dòng: Đơn đã chụp `orders.payout_account_id` vẫn tìm được tài khoản và credential (AD-35).
 * BTC còn tài khoản hiện hành thì có đúng một tài khoản `is_default` (Đơn mới nhận tiền vào VA này, AD-6); index một
 * phần chỉ chặn "nhiều hơn một", "đúng một" do service giữ (khóa dòng BTC). Không bao giờ lưu số tài khoản đầy đủ hay
 * số dư: chỉ 4 số cuối. `account_name`, `account_last4` là PII (`PII_COLUMNS.organizer`).
 */
export const payoutAccounts = pgTable(
  'payout_accounts',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    tingeeCredentialId: uuid('tingee_credential_id')
      .references(() => tingeeCredentials.id),
    /** Số VA Tingee dùng để nhận tiền (`create-link` truyền số này, AD-6). */
    vaAccountNumber: text('va_account_number').notNull(),
    bankBin: text('bank_bin').notNull(),
    bankName: text('bank_name').notNull(),
    /** Loại tài khoản theo Tingee (vd. `personal-account`). */
    accountType: text('account_type').notNull(),
    accountLast4: text('account_last4').notNull(),
    accountName: text('account_name').notNull(),
    tingeeShopId: bigint('tingee_shop_id', { mode: 'number' }),
    /** Id số tài khoản của merchant con (Master Merchant). */
    tingeeAccountNumberId: bigint('tingee_account_number_id', { mode: 'number' }),
    /** Tài khoản bị Tingee chặn (`blocked_code`); `null` khi dùng được. */
    blockedAt: timestamptz('blocked_at'),
    blockedCode: text('blocked_code'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    /** Tài khoản mặc định của BTC. Hủy liên kết thì cột này về `false` (dòng đã hủy không bao giờ là mặc định). */
    isDefault: boolean('is_default').notNull().default(false),
    linkedAt: timestamptz('linked_at').notNull().defaultNow(),
    retiredAt: timestamptz('retired_at'),
  },
  (t) => [
    uniqueIndex('payout_accounts_current_va_per_organization_key')
      .on(t.organizationId, t.vaAccountNumber)
      .where(sql`${t.retiredAt} IS NULL`),
    uniqueIndex('payout_accounts_one_default_per_organization_key')
      .on(t.organizationId)
      .where(sql`${t.isDefault} AND ${t.retiredAt} IS NULL`),
    index('payout_accounts_organization_id_linked_at_idx').on(t.organizationId, t.linkedAt),
    index('payout_accounts_tingee_credential_id_idx').on(t.tingeeCredentialId),
  ],
);

/** Trạng thái dịch vụ thanh toán cấp nền tảng (Master hết Token...): đúng một dòng (`id = true`). */
export const platformPaymentState = pgTable(
  'platform_payment_state',
  {
    id: boolean('id').primaryKey().default(true),
    pausedSince: timestamptz('paused_since'),
    pausedReason: text('paused_reason'),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => [check('platform_payment_state_singleton_check', sql`${t.id}`)],
);

/**
 * Thao tác nhóm Tài khoản Thành viên (dòng audit `member_account.created|password_reset|enabled`) đã vào một đợt email
 * tóm tắt cho Owner (Story 11.2, AD-12). Job gốc `organizer.notify-member-account-changed` của BTC chốt mọi dòng audit
 * chưa có ở đây vào đợt `batch_id` (= id job gốc) dưới khóa advisory của BTC, nên mỗi thao tác vào đúng một đợt, kể cả
 * khi job chạy lại hay hai job chồng nhau; job con đọc lại đúng đợt đó để gửi. Không FK (audit chỉ INSERT, không thuộc
 * mô-đun nào).
 */
export const memberAccountNoticeItems = pgTable(
  'member_account_notice_items',
  {
    auditEventId: uuid('audit_event_id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    batchId: uuid('batch_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('member_account_notice_items_batch_id_idx').on(t.batchId)],
);
