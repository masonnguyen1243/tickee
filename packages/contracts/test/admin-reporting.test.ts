import { describe, expect, it } from 'vitest';
import {
  ADMIN_PATH,
  ADMIN_SUSPENDED_PAYMENT_SERVICES_API_PATH,
  adminPaymentServiceResumeApiPath,
  SuspendedPaymentServiceOrganization,
  SuspendedPaymentServiceOrganizationList,
  ADMIN_DEAD_LETTERS_API_PATH,
  adminDeadLetterRequeueApiPath,
  DEAD_LETTER_JOBS_LIMIT,
  DEAD_LETTER_TEXT_MAX_LENGTH,
  DeadLetterJob,
  DeadLetterJobList,
  DeadLetterJobParams,
} from '../src/admin.js';
import { ErrorCode } from '../src/errors.js';
import { safeReturnTo } from '../src/identity.js';
import {
  PaymentServiceCheckOutcome,
  PaymentServiceCheckResult,
  PaymentServiceReason,
  PaymentServiceResumePath,
  PaymentServiceState,
  paymentServiceCheckApiPath,
} from '../src/organizer.js';
import {
  MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES,
  organizationLiveApiPath,
  PAYMENT_SERVICE_NOTICE_CODES,
  sortStatusNotices,
  STATUS_BANNER_LIMIT,
  STATUS_NOTICE_PRIORITY,
  StatusNoticeCode,
  StatusNoticeList,
  statusNoticesApiPath,
} from '../src/reporting.js';

const ID = '019a3b2c-5678-7abc-8def-0123456789ab';

describe('khu Quản trị Tingee', () => {
  it('/admin là đích quay về hợp lệ sau đăng nhập', () => {
    expect(ADMIN_PATH).toBe('/admin');
    expect(safeReturnTo(ADMIN_PATH)).toBe('/admin');
  });
});

describe('thông báo trạng thái (AD-34)', () => {
  const notice = (code: StatusNoticeCode) => ({
    code,
    severity: 'warning',
    blocking: false,
    dismissible: false,
    scope: 'organization',
    permissions: ['payout_account.manage'],
    data: {},
    version: '2026-11-02T01:02:03.000Z',
  });

  it('mọi mã đều có đúng một hạng ưu tiên; BTC bị khóa trên chưa liên kết tài khoản nhận tiền', () => {
    expect([...STATUS_NOTICE_PRIORITY].sort()).toEqual(Object.values(StatusNoticeCode).sort());
    expect(new Set(STATUS_NOTICE_PRIORITY).size).toBe(STATUS_NOTICE_PRIORITY.length);
    expect(STATUS_NOTICE_PRIORITY.indexOf('ORGANIZATION_LOCKED')).toBeLessThan(
      STATUS_NOTICE_PRIORITY.indexOf('PAYOUT_ACCOUNT_NOT_LINKED'),
    );
  });

  it('sắp theo ưu tiên, không đổi mảng gốc', () => {
    const input = [notice('PAYOUT_ACCOUNT_NOT_LINKED'), notice('ORGANIZATION_LOCKED')];
    expect(sortStatusNotices(input).map((n) => n.code)).toEqual(['ORGANIZATION_LOCKED', 'PAYOUT_ACCOUNT_NOT_LINKED']);
    expect(input[0]?.code).toBe('PAYOUT_ACCOUNT_NOT_LINKED');
  });

  it('schema: mã lạ, quyền rỗng hoặc lạ, version rỗng bị từ chối', () => {
    expect(StatusNoticeList.safeParse([notice('PAYOUT_ACCOUNT_NOT_LINKED')]).success).toBe(true);
    expect(StatusNoticeList.safeParse([{ ...notice('PAYOUT_ACCOUNT_NOT_LINKED'), code: 'KHONG_CO' }]).success).toBe(false);
    expect(StatusNoticeList.safeParse([{ ...notice('PAYOUT_ACCOUNT_NOT_LINKED'), permissions: [] }]).success).toBe(false);
    // Thông báo khai báo quyền, không khai báo vai (Story 10.5).
    expect(StatusNoticeList.safeParse([{ ...notice('PAYOUT_ACCOUNT_NOT_LINKED'), permissions: ['owner'] }]).success).toBe(
      false,
    );
    expect(
      StatusNoticeList.safeParse([{ ...notice('EVENT_LOCKED'), permissions: ['event.edit', 'orders.view'] }]).success,
    ).toBe(true);
    expect(StatusNoticeList.safeParse([{ ...notice('PAYOUT_ACCOUNT_NOT_LINKED'), version: '' }]).success).toBe(false);
  });

  it('ba nhóm cấp BTC đang chặn việc hiện cho thành viên; Token dưới ngưỡng và mã gắn Sự kiện thì không', () => {
    expect([...MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES].sort()).toEqual(
      [
        'ORGANIZATION_LOCKED',
        'PAYMENT_SERVICE_SUSPENDED_TOKEN',
        'PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID',
        'PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING',
        'PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED',
        'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED',
        'PAYOUT_ACCOUNT_NOT_LINKED',
      ].sort(),
    );
  });

  it('dashboard hiện tối đa 2 banner', () => {
    expect(STATUS_BANNER_LIMIT).toBe(2);
  });
});

describe('dịch vụ thanh toán của BTC (Story 4.2)', () => {
  it('năm mã notice ở bậc 4: sau Sự kiện bị khóa, trước chưa liên kết tài khoản nhận tiền; mỗi lý do một mã', () => {
    const rank = (code: StatusNoticeCode) => STATUS_NOTICE_PRIORITY.indexOf(code);
    const codes = Object.values(PaymentServiceReason).map((reason) => PAYMENT_SERVICE_NOTICE_CODES[reason]);
    expect(new Set(codes).size).toBe(5);
    for (const code of codes) {
      expect(rank(code)).toBeGreaterThan(rank('EVENT_LOCKED'));
      expect(rank(code)).toBeLessThan(rank('PAYOUT_ACCOUNT_NOT_LINKED'));
    }
    expect(PAYMENT_SERVICE_NOTICE_CODES).toEqual({
      token: 'PAYMENT_SERVICE_SUSPENDED_TOKEN',
      credential_invalid: 'PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID',
      gateway_permission_missing: 'PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING',
      payout_account_not_allowed: 'PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED',
      tingee_disabled: 'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED',
    });
    // Story 4.2-d: lý do VA và đường mở lại khi đổi tài khoản mặc định.
    expect(PaymentServiceReason.PAYOUT_ACCOUNT_NOT_ALLOWED).toBe('payout_account_not_allowed');
    expect(PaymentServiceResumePath.DEFAULT_CHANGED).toBe('default_changed');
    expect(Object.values(PaymentServiceResumePath).sort()).toEqual([
      'default_changed',
      'new_key',
      'owner_check',
      'platform_admin',
      'probe',
    ]);
  });

  it('trạng thái: lý do và mốc có thể null; lý do lạ bị từ chối; danh sách Quản trị chỉ có id, tên, lý do, mốc', () => {
    const state = { status: 'suspended', reason: 'token', since: '2026-11-13T01:02:03.000Z', checkedAt: null };
    expect(PaymentServiceState.parse(state)).toEqual(state);
    expect(PaymentServiceState.safeParse({ ...state, reason: 'khac' }).success).toBe(false);
    expect(PaymentServiceState.parse({ status: 'active', reason: null, since: null, checkedAt: null }).status).toBe(
      'active',
    );
    const row = { id: ID, name: 'CLB Cờ Vua', reason: 'tingee_disabled', since: state.since, checkedAt: null };
    expect(SuspendedPaymentServiceOrganizationList.parse([row])).toEqual([row]);
    expect(Object.keys(SuspendedPaymentServiceOrganization.shape).sort()).toEqual([
      'checkedAt',
      'id',
      'name',
      'reason',
      'since',
    ]);
    expect(ErrorCode.PAYMENT_SERVICE_NOT_SUSPENDED).toBe('PAYMENT_SERVICE_NOT_SUSPENDED');
    expect(paymentServiceCheckApiPath(ID)).toBe(`/orgs/${ID}/payment-service/check`);
  });

  it('đường API của stream cấp BTC, notices và Quản trị (Story 4.2-b)', () => {
    expect(organizationLiveApiPath(ID)).toBe(`/orgs/${ID}/live`);
    expect(statusNoticesApiPath(ID)).toBe(`/orgs/${ID}/notices`);
    expect(ADMIN_SUSPENDED_PAYMENT_SERVICES_API_PATH).toBe('/admin/organizations/payment-service/suspended');
    expect(adminPaymentServiceResumeApiPath(ID)).toBe(`/admin/organizations/${ID}/payment-service/resume`);
  });

  it('kết quả "Kiểm tra lại": sáu outcome; retryAfterSeconds có đúng khi cooldown (1–30 giây)', () => {
    expect(Object.values(PaymentServiceCheckOutcome).sort()).toEqual([
      'cooldown',
      'no_target',
      'not_suspended',
      'resumed',
      'still_suspended',
      'unknown',
    ]);
    const state = { status: 'suspended', reason: 'token', since: '2026-11-13T01:02:03.000Z', checkedAt: null };
    const ok = (outcome: string, retryAfterSeconds: number | null) =>
      PaymentServiceCheckResult.safeParse({ state, outcome, retryAfterSeconds }).success;
    expect(ok('cooldown', 12)).toBe(true);
    expect(ok('cooldown', 30)).toBe(true);
    expect(ok('still_suspended', null)).toBe(true);
    expect(ok('cooldown', null)).toBe(false);
    expect(ok('cooldown', 0)).toBe(false);
    expect(ok('cooldown', 31)).toBe(false);
    expect(ok('unknown', 5)).toBe(false);
    expect(ok('skipped', null)).toBe(false);
  });
});

describe('dead-letter ở /admin (Story 4.6-d)', () => {
  const job = {
    id: ID,
    queue: 'ordering.send-buyer-email.dead-letter',
    sourceQueue: 'ordering.send-buyer-email',
    sourceJobId: ID,
    retryCount: 8,
    createdAt: '2026-11-17T01:02:03.000Z',
    reason: 'SmtpError',
    payload: '{"orderId":"x"}',
  };

  it('danh sách: items + total; trường source* và reason có thể null; id dead-letter phải là uuid', () => {
    expect(DeadLetterJobList.parse({ items: [job], total: 250 })).toEqual({ items: [job], total: 250 });
    const legacy = { ...job, sourceQueue: null, sourceJobId: null, retryCount: null, reason: null };
    expect(DeadLetterJob.parse(legacy)).toEqual(legacy);
    expect(DeadLetterJob.safeParse({ ...job, id: 'khong-phai-uuid' }).success).toBe(false);
    expect(DeadLetterJobList.safeParse({ items: [], total: -1 }).success).toBe(false);
    expect(Object.keys(DeadLetterJob.shape).sort()).toEqual([
      'createdAt',
      'id',
      'payload',
      'queue',
      'reason',
      'retryCount',
      'sourceJobId',
      'sourceQueue',
    ]);
    expect(DEAD_LETTER_JOBS_LIMIT).toBe(200);
    expect(DEAD_LETTER_TEXT_MAX_LENGTH).toBe(300);
  });

  it('đường API, tham số id và mã lỗi', () => {
    expect(ADMIN_DEAD_LETTERS_API_PATH).toBe('/admin/dead-letters');
    expect(adminDeadLetterRequeueApiPath(ID)).toBe(`/admin/dead-letters/${ID}/requeue`);
    expect(DeadLetterJobParams.safeParse({ id: ID }).success).toBe(true);
    expect(DeadLetterJobParams.safeParse({ id: 'khong-phai-uuid' }).success).toBe(false);
    expect(ErrorCode.DEAD_LETTER_JOB_GONE).toBe('DEAD_LETTER_JOB_GONE');
  });
});
