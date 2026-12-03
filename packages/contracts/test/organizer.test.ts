import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/errors.js';
import { JobQueue } from '../src/jobs.js';
import { PII_COLUMNS, PII_KEYS } from '../src/pii.js';
import {
  AcceptedInvitation,
  CreateOrganizationRequest,
  SetContactPhoneRequest,
  InvitationTokenRequest,
  InviteAdminRequest,
  maskEmail,
  InvitationPreview,
  MemberList,
  OrganizationMember,
  ORGANIZATION_INVITATION_DAILY_LIMIT,
  ORGANIZATION_INVITATION_PATH,
  ORGANIZATION_INVITATION_TTL_DAYS,
  ORGANIZATION_SECTION_SEGMENTS,
  OrganizationSection,
  organizationSectionPath,
  Permission,
  ROLE_PERMISSIONS,
  roleHasPermission,
} from '../src/organizer.js';

describe('ma trận quyền FR-4', () => {
  it('Owner có mọi quyền', () => {
    expect([...ROLE_PERMISSIONS.owner].sort()).toEqual(Object.values(Permission).sort());
  });

  it('Admin thiếu đúng members.manage, payout_account.manage, token.purchase, token_alert.manage', () => {
    const missing = Object.values(Permission).filter((p) => !ROLE_PERMISSIONS.admin.includes(p));
    expect(missing.sort()).toEqual(['members.manage', 'payout_account.manage', 'token.purchase', 'token_alert.manage']);
    expect(roleHasPermission('admin', Permission.TOKEN_VIEW)).toBe(true);
    expect(roleHasPermission('admin', Permission.EVENTS_MANAGE)).toBe(true);
    expect(roleHasPermission('admin', Permission.MEMBERS_MANAGE)).toBe(false);
  });

  it('danh sách quyền đúng FR-4', () => {
    expect(Object.values(Permission).sort()).toEqual(
      [
        'org.read',
        'members.manage',
        'payout_account.manage',
        'token.view',
        'token.purchase',
        'token_alert.manage',
        'events.manage',
        'orders.view',
        'review_queue.handle',
        'checkers.manage',
        'checkin.scan',
        'checkin.lookup',
      ].sort(),
    );
  });
});

describe('CreateOrganizationRequest', () => {
  const phone = { contactPhone: '0901234567' };

  it('tên được trim; bỏ trống email và địa chỉ vẫn hợp lệ', () => {
    expect(CreateOrganizationRequest.parse({ name: '  CLB Cờ Vua  ', ...phone })).toEqual({
      name: 'CLB Cờ Vua',
      contactPhone: '0901234567',
      contactEmail: null,
      contactAddress: null,
    });
    expect(CreateOrganizationRequest.parse({ name: 'A', ...phone, contactEmail: '   ', contactAddress: '  ' })).toMatchObject({
      contactEmail: null,
      contactAddress: null,
    });
    expect(CreateOrganizationRequest.parse({ name: 'A', ...phone, contactEmail: null, contactAddress: null })).toMatchObject({
      contactEmail: null,
      contactAddress: null,
    });
  });

  it.each([undefined, null, '', '   '])('thiếu SĐT (%j) bị từ chối tại contactPhone', (contactPhone) => {
    const result = CreateOrganizationRequest.safeParse({ name: 'A', contactPhone });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['contactPhone']);
  });

  it('địa chỉ được trim, tối đa 500 ký tự', () => {
    expect(CreateOrganizationRequest.parse({ name: 'A', ...phone, contactAddress: ' 12 Lê Lợi ' }).contactAddress).toBe('12 Lê Lợi');
    expect(CreateOrganizationRequest.safeParse({ name: 'A', ...phone, contactAddress: 'a'.repeat(500) }).success).toBe(true);
    const result = CreateOrganizationRequest.safeParse({ name: 'A', ...phone, contactAddress: 'a'.repeat(501) });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['contactAddress']);
  });

  it('SetContactPhoneRequest chuẩn hóa SĐT và từ chối số sai', () => {
    expect(SetContactPhoneRequest.parse({ contactPhone: '+84 901 234 567' })).toEqual({ contactPhone: '0901234567' });
    expect(SetContactPhoneRequest.safeParse({ contactPhone: '123' }).success).toBe(false);
    expect(SetContactPhoneRequest.safeParse({}).success).toBe(false);
  });

  it.each(['', '   ', 'a'.repeat(101)])('tên "%s" bị từ chối', (name) => {
    expect(CreateOrganizationRequest.safeParse({ name, ...phone }).success).toBe(false);
  });

  it('tên 100 ký tự sau trim hợp lệ', () => {
    expect(CreateOrganizationRequest.safeParse({ name: ` ${'a'.repeat(100)} `, ...phone }).success).toBe(true);
  });

  it.each([
    ['0901 234 567', '0901234567'],
    ['+84 901234567', '0901234567'],
    ['+84901234567', '0901234567'],
    ['0901.234.567', '0901234567'],
    ['0901-234-567', '0901234567'],
    ['0901234567', '0901234567'],
  ])('SĐT "%s" → "%s"', (input, output) => {
    expect(CreateOrganizationRequest.parse({ name: 'A', contactPhone: input }).contactPhone).toBe(output);
  });

  it.each(['123', '090123456', '09012345678', '+8490123456', '84901234567', '+840901234567', 'abcdefghij'])(
    'SĐT "%s" bị từ chối',
    (contactPhone) => {
      const result = CreateOrganizationRequest.safeParse({ name: 'A', contactPhone });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(['contactPhone']);
    },
  );

  it('email liên hệ chuẩn hóa; email hỏng bị từ chối tại đúng trường', () => {
    expect(CreateOrganizationRequest.parse({ name: 'A', ...phone, contactEmail: ' LH@Vidu.VN ' }).contactEmail).toBe('lh@vidu.vn');
    const result = CreateOrganizationRequest.safeParse({ name: 'A', ...phone, contactEmail: 'khong-phai-email' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['contactEmail']);
  });

  it('cột liên hệ BTC được che trong log', () => {
    for (const key of ['contact_phone', 'contactPhone', 'contact_email', 'contactEmail']) {
      expect(PII_KEYS).toContain(key);
    }
  });
});

describe('organizationSectionPath', () => {
  const id = '019a3b2c-5678-7abc-8def-0123456789ab';

  it('đường dẫn các mục cấp BTC đúng UX-DR34', () => {
    expect(organizationSectionPath(id, OrganizationSection.EVENTS)).toBe(`/btc/${id}`);
    expect(organizationSectionPath(id, OrganizationSection.CREATE_EVENT)).toBe(`/btc/${id}/su-kien/tao`);
    expect(organizationSectionPath(id, OrganizationSection.REVIEW_QUEUE)).toBe(`/btc/${id}/can-xu-ly`);
    expect(organizationSectionPath(id, OrganizationSection.DASHBOARD)).toBe(`/btc/${id}/tong-quan`);
    expect(organizationSectionPath(id, OrganizationSection.ORDERS)).toBe(`/btc/${id}/don-hang`);
    expect(organizationSectionPath(id, OrganizationSection.MEMBERS)).toBe(`/btc/${id}/thanh-vien`);
    expect(organizationSectionPath(id, OrganizationSection.PAYOUT_ACCOUNT)).toBe(`/btc/${id}/tai-khoan-nhan-tien`);
    expect(organizationSectionPath(id, OrganizationSection.SETTINGS)).toBe(`/btc/${id}/cai-dat`);
    expect(organizationSectionPath(id, OrganizationSection.SCAN)).toBe(`/btc/${id}/quet-ve`);
  });

  it('mỗi mục một đoạn đường dẫn riêng', () => {
    const segments = Object.values(ORGANIZATION_SECTION_SEGMENTS);
    expect(new Set(segments).size).toBe(segments.length);
    expect(Object.keys(ORGANIZATION_SECTION_SEGMENTS).sort()).toEqual(Object.values(OrganizationSection).sort());
  });
});

describe('mời Admin (Story 2.4)', () => {
  it('email mời được chuẩn hóa; email sai dạng bị từ chối tại đúng trường', () => {
    expect(InviteAdminRequest.parse({ email: '  An.Nguyen@Vidu.VN ' })).toEqual({ email: 'an.nguyen@vidu.vn' });
    for (const email of ['', 'khong-phai-email', 'a@', '@b.vn']) {
      const result = InviteAdminRequest.safeParse({ email });
      expect(result.success, email).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(['email']);
    }
    expect(InviteAdminRequest.safeParse({}).success).toBe(false);
  });

  it('hằng số lời mời: link /loi-moi-btc, hạn 7 ngày, 20 lời mời mỗi 24 giờ', () => {
    expect(ORGANIZATION_INVITATION_PATH).toBe('/loi-moi-btc');
    expect(ORGANIZATION_INVITATION_TTL_DAYS).toBe(7);
    expect(ORGANIZATION_INVITATION_DAILY_LIMIT).toBe(20);
  });

  it('token đi trong body, không rỗng', () => {
    expect(InvitationTokenRequest.safeParse({ token: 'abc' }).success).toBe(true);
    expect(InvitationTokenRequest.safeParse({ token: '' }).success).toBe(false);
    expect(InvitationTokenRequest.safeParse({}).success).toBe(false);
  });

  it('kết quả nhận lời mời luôn là Admin', () => {
    const id = '019a3b2c-5678-7abc-8def-0123456789ab';
    expect(AcceptedInvitation.safeParse({ organizationId: id, organizationName: 'A', role: 'admin' }).success).toBe(true);
    expect(AcceptedInvitation.safeParse({ organizationId: id, organizationName: 'A', role: 'owner' }).success).toBe(false);
  });

  it('danh sách thành viên kèm lời mời đang chờ', () => {
    const id = '019a3b2c-5678-7abc-8def-0123456789ab';
    const at = '2026-11-02T01:02:03.000Z';
    const list = MemberList.parse({
      members: [
        { id, userId: id, role: 'owner', email: 'a@vidu.vn', phone: '0901234567', name: '', joinedAt: at },
        { id, userId: id, role: 'admin', email: '', phone: '0912345678', name: 'Bình', joinedAt: at },
      ],
      invitations: [{ id, email: 'b@vidu.vn', expiresAt: at, expired: false, createdAt: at }],
    });
    expect(list.invitations).toHaveLength(1);
    // Tài khoản không email hiện bằng số điện thoại; tài khoản cũ có thể chưa có số.
    expect(list.members[1]).toMatchObject({ email: '', phone: '0912345678' });
    expect(OrganizationMember.parse({ ...list.members[0], phone: null }).phone).toBeNull();
    expect(OrganizationMember.safeParse({ ...list.members[0], phone: undefined }).success).toBe(false);
    expect(InvitationPreview.parse({ organizationName: 'CLB', maskedEmail: 'a***@vidu.vn' })).toEqual({
      organizationName: 'CLB',
      maskedEmail: 'a***@vidu.vn',
    });
  });

  it.each([
    ['an.nguyen@vidu.vn', 'a***@vidu.vn'],
    ['b@vidu.vn', 'b***@vidu.vn'],
    ['x@y@vidu.vn', 'x***@vidu.vn'],
    ['khong-co-a-cong', '***'],
    ['@vidu.vn', '***'],
  ])('che email "%s" → "%s"', (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });

  it('mã lỗi, queue và cột PII của lời mời', () => {
    for (const code of [
      'ALREADY_A_MEMBER',
      'INVITATION_INVALID',
      'INVITATION_EXPIRED',
      'INVITATION_USED',
      'INVITATION_EMAIL_MISMATCH',
      'INVITATION_LIMIT_REACHED',
    ]) {
      expect(Object.values(ErrorCode)).toContain(code);
    }
    expect(JobQueue.ORGANIZER_SEND_ADMIN_INVITATION).toBe('organizer.send-admin-invitation');
    expect(JobQueue.ORGANIZER_SEND_ADMIN_INVITATION_DEAD_LETTER).not.toBe(JobQueue.ORGANIZER_SEND_ADMIN_INVITATION);
    expect(PII_COLUMNS.organizer).toContain('email');
  });
});
