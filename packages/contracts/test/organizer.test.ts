import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/errors.js';
import { JobQueue } from '../src/jobs.js';
import { PII_COLUMNS, PII_KEYS } from '../src/pii.js';
import {
  AssignEventMemberRequest,
  EventMemberAssignedDetails,
  EventMemberInvitedVia,
  CreateOrganizationRequest,
  SetContactPhoneRequest,
  maskEmail,
  MemberList,
  OrganizationMember,
  ORGANIZATION_SECTION_SEGMENTS,
  OrganizationSection,
  organizationSectionPath,
  CHECKIN_EVENT_PERMISSIONS,
  DASHBOARD_EVENT_PERMISSIONS,
  EVENT_PERMISSION_PRESETS,
  EventMembership,
  EventPermission,
  eventPermissionsSchema,
  isEventPermission,
  MembershipList,
  OrgPermission,
  Permission,
  Role,
  roleHasPermission,
  AcceptedEventInvitation,
  eventInvitationResendApiPath,
  INVITATION_EMAIL_GRACE_SECONDS,
  InvitationEmailState,
  invitationEmailStateOf,
  OrganizationEventMembers,
  organizationEventMembersApiPath,
  ownershipTransferResendApiPath,
  EVENT_INVITATION_DAILY_LIMIT,
  EVENT_INVITATION_PATH,
  EVENT_INVITATION_TTL_DAYS,
  EVENT_PERMISSION_BUNDLE_LABELS,
  EVENT_PERMISSION_OPTIONS,
  EventInvitationPreview,
  EventInvitationTokenRequest,
  EventMemberList,
  eventInvitationRevokeApiPath,
  leaveEventApiPath,
  eventInvitationUrl,
  eventInvitationsApiPath,
  eventMemberActionApiPath,
  eventMemberApiPath,
  eventMembersApiPath,
  eventPermissionBundleOf,
  eventPermissionLabels,
  InviteEventMemberRequest,
  normalizeEventPermissions,
  UpdateEventMemberRequest,
} from '../src/organizer.js';
import { SendEventInvitationPayload } from '../src/jobs.js';

describe('hai nhóm quyền (FR-4, AD-26, Story 10.1)', () => {
  it('vai cấp BTC chỉ còn Owner; Owner có mọi quyền của cả hai nhóm', () => {
    expect(Object.values(Role)).toEqual(['owner']);
    for (const permission of Object.values(Permission)) {
      expect(roleHasPermission(Role.OWNER, permission), permission).toBe(true);
    }
  });

  it('quyền cấp BTC và quyền cấp Sự kiện rời nhau; Permission là hợp của hai nhóm', () => {
    expect(Object.values(OrgPermission).sort()).toEqual(
      [
        'org.read',
        'events.create',
        'members.manage',
        'payout_account.manage',
        'token.view',
        'token.purchase',
        'token_alert.manage',
        'org_reports.view',
        'sheets.manage',
      ].sort(),
    );
    expect(Object.values(EventPermission).sort()).toEqual(
      [
        'event.edit',
        'event.lifecycle',
        'orders.view',
        'review_queue.handle',
        'checkers.manage',
        'checkin.scan',
        'checkin.lookup',
      ].sort(),
    );
    expect(Object.values(Permission).sort()).toEqual(
      [...Object.values(OrgPermission), ...Object.values(EventPermission)].sort(),
    );
    expect(new Set(Object.values(Permission)).size).toBe(16);
    for (const permission of Object.values(EventPermission)) expect(isEventPermission(permission), permission).toBe(true);
    for (const permission of Object.values(OrgPermission)) expect(isEventPermission(permission), permission).toBe(false);
    // Quyền cũ gộp cả tạo, sửa và vòng đời Sự kiện không còn.
    expect(Object.values(Permission)).not.toContain(['events', 'manage'].join('.'));
  });

  it('bộ dựng sẵn: scanner là hai quyền Soát vé, manager là mọi quyền cấp Sự kiện; quyền dashboard là phần còn lại', () => {
    expect([...EVENT_PERMISSION_PRESETS.scanner].sort()).toEqual(['checkin.lookup', 'checkin.scan']);
    expect([...EVENT_PERMISSION_PRESETS.manager].sort()).toEqual(Object.values(EventPermission).sort());
    expect([...CHECKIN_EVENT_PERMISSIONS].sort()).toEqual(['checkin.lookup', 'checkin.scan']);
    expect([...DASHBOARD_EVENT_PERMISSIONS].sort()).toEqual(
      ['checkers.manage', 'event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle'].sort(),
    );
  });

  it('tập quyền của Thành viên Sự kiện: khác rỗng, không trùng, chỉ quyền cấp Sự kiện, hai quyền checkin.* đi cùng nhau', () => {
    for (const ok of [
      ['orders.view'],
      ['checkin.scan', 'checkin.lookup'],
      [...EVENT_PERMISSION_PRESETS.manager],
      ['event.edit', 'checkin.lookup', 'checkin.scan'],
    ]) {
      expect(eventPermissionsSchema.safeParse(ok).success, JSON.stringify(ok)).toBe(true);
    }
    for (const bad of [
      [],
      ['orders.view', 'orders.view'],
      ['checkin.scan'],
      ['checkin.lookup', 'orders.view'],
      ['org.read'],
      ['members.manage', 'orders.view'],
      ['khong.co'],
      'orders.view',
    ]) {
      expect(eventPermissionsSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('GET /v1/me/memberships: { organizations, events }; BTC chỉ vai owner; Sự kiện kèm BTC và tập quyền hợp lệ', () => {
    const id = '019a3b2c-5678-7abc-8def-0123456789ab';
    const event = {
      eventId: id,
      eventName: 'Đêm nhạc',
      status: 'published',
      ended: false,
      startsAt: '2026-12-20T12:00:00.000Z',
      organizationId: id,
      organizationName: 'CLB',
      permissions: ['orders.view'],
      accessEndsAt: '2026-12-20T22:00:00+07:00',
      graceEndsAt: '2027-01-19T22:00:00+07:00',
    };
    expect(
      MembershipList.parse({ organizations: [{ organizationId: id, name: 'CLB', role: 'owner' }], events: [event] }),
    ).toEqual({ organizations: [{ organizationId: id, name: 'CLB', role: 'owner' }], events: [event] });
    expect(MembershipList.parse({ organizations: [], events: [] })).toEqual({ organizations: [], events: [] });
    // Dạng mảng cũ, vai `admin`, tập quyền rỗng hay có quyền cấp BTC đều bị từ chối.
    expect(MembershipList.safeParse([{ organizationId: id, name: 'CLB', role: 'owner' }]).success).toBe(false);
    expect(
      MembershipList.safeParse({ organizations: [{ organizationId: id, name: 'CLB', role: 'admin' }], events: [] }).success,
    ).toBe(false);
    expect(EventMembership.safeParse({ ...event, permissions: [] }).success).toBe(false);
    // Story 10.4: trạng thái Sự kiện là bắt buộc.
    for (const field of ['status', 'ended', 'startsAt'] as const) {
      const { [field]: _omitted, ...rest } = event;
      expect(EventMembership.safeParse(rest).success, field).toBe(false);
    }
    expect(EventMembership.safeParse({ ...event, status: 'ended' }).success).toBe(false);
    expect(EventMembership.safeParse({ ...event, permissions: ['org.read'] }).success).toBe(false);
    // Story 11.4: hai mốc hết quyền bắt buộc, `null` với Owner.
    expect(EventMembership.safeParse({ ...event, accessEndsAt: null, graceEndsAt: null }).success).toBe(true);
    // Vắng mốc (api cũ trong lúc deploy) → mặc định `null`.
    for (const field of ['accessEndsAt', 'graceEndsAt'] as const) {
      const { [field]: _omitted, ...rest } = event;
      expect(EventMembership.parse(rest)[field], field).toBeNull();
    }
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

describe('thành viên cấp BTC (Story 2.4; lời mời Admin đã gỡ ở Story 10.1, trường invitations bỏ ở Story 10.5-c)', () => {
  it('danh sách thành viên: chỉ vai owner; không còn trường invitations (Story 10.5-c)', () => {
    const id = '019a3b2c-5678-7abc-8def-0123456789ab';
    const at = '2026-11-02T01:02:03.000Z';
    const owner = { id, userId: id, role: 'owner', email: '', phone: '0912345678', name: 'Bình', joinedAt: at };
    const list = MemberList.parse({ members: [owner], invitations: [] });
    expect(list).not.toHaveProperty('invitations');
    // Tài khoản không email hiện bằng số điện thoại; tài khoản cũ có thể chưa có số.
    expect(list.members[0]).toMatchObject({ email: '', phone: '0912345678' });
    expect(OrganizationMember.parse({ ...owner, phone: null }).phone).toBeNull();
    expect(OrganizationMember.safeParse({ ...owner, phone: undefined }).success).toBe(false);
    expect(OrganizationMember.safeParse({ ...owner, role: 'admin' }).success).toBe(false);
    expect(MemberList.safeParse({ members: [owner] }).success).toBe(true);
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

  it('mã lỗi và queue của lời mời Admin đã gỡ; có EVENT_ACCESS_REVOKED; cột PII còn', () => {
    for (const code of [
      'ALREADY_A_MEMBER',
      'INVITATION_INVALID',
      'INVITATION_EXPIRED',
      'INVITATION_USED',
      'INVITATION_EMAIL_MISMATCH',
      'INVITATION_LIMIT_REACHED',
    ]) {
      expect(Object.values(ErrorCode)).not.toContain(code);
    }
    expect(ErrorCode.EVENT_ACCESS_REVOKED).toBe('EVENT_ACCESS_REVOKED');
    expect(Object.values(ErrorCode)).not.toContain('CHECKER_REVOKED');
    // `organizer.notify-ownership-transferred` có lại ở Story 10.5-a (chuyển quyền theo email, `ownership-transfer.test.ts`).
    for (const queue of Object.values(JobQueue)) {
      expect(queue).not.toMatch(/send-admin-invitation/);
    }
    expect(PII_COLUMNS.organizer).toContain('email');
  });
});

describe('Thành viên Sự kiện: lời mời và quản lý (Story 10.2)', () => {
  const ID = '019a3b2c-5678-7abc-8def-0123456789ab';

  it('hằng số, link và đường API', () => {
    expect(EVENT_INVITATION_PATH).toBe('/loi-moi-su-kien');
    expect(EVENT_INVITATION_TTL_DAYS).toBe(7);
    expect(EVENT_INVITATION_DAILY_LIMIT).toBe(20);
    expect(eventInvitationUrl('https://tickee.vn/', 'abc')).toBe('https://tickee.vn/loi-moi-su-kien#abc');
    expect(eventMembersApiPath('o', 'e')).toBe('/orgs/o/events/e/members');
    expect(eventMemberApiPath('o', 'e', 'm')).toBe('/orgs/o/events/e/members/m');
    expect(eventMemberActionApiPath('o', 'e', 'm', 'revoke')).toBe('/orgs/o/events/e/members/m/revoke');
    expect(eventMemberActionApiPath('o', 'e', 'm', 'restore')).toBe('/orgs/o/events/e/members/m/restore');
    expect(eventInvitationsApiPath('o', 'e')).toBe('/orgs/o/events/e/invitations');
    expect(eventInvitationRevokeApiPath('o', 'e', 'i')).toBe('/orgs/o/events/e/invitations/i/revoke');
    // "Rời Sự kiện" (Story 10.5): dưới `/me`, không dưới `/orgs/:orgId/events/:eventId`.
    expect(leaveEventApiPath('e 1')).toBe('/me/events/e%201/leave');
  });

  it('InviteEventMemberRequest và UpdateEventMemberRequest: email chuẩn hóa, tập quyền qua eventPermissionsSchema', () => {
    expect(InviteEventMemberRequest.parse({ email: ' A@Vidu.vn ', permissions: ['orders.view'] })).toEqual({
      email: 'a@vidu.vn',
      permissions: ['orders.view'],
    });
    for (const permissions of [[], ['org.read'], ['checkin.scan'], ['orders.view', 'orders.view']]) {
      expect(InviteEventMemberRequest.safeParse({ email: 'a@vidu.vn', permissions }).success, JSON.stringify(permissions)).toBe(false);
      expect(UpdateEventMemberRequest.safeParse({ permissions }).success, JSON.stringify(permissions)).toBe(false);
    }
    expect(InviteEventMemberRequest.safeParse({ email: 'khong-phai-email', permissions: ['orders.view'] }).success).toBe(false);
    expect(UpdateEventMemberRequest.parse({ permissions: [...EVENT_PERMISSION_PRESETS.scanner] }).permissions).toHaveLength(2);
    expect(EventInvitationTokenRequest.safeParse({ token: '' }).success).toBe(false);
    expect(EventInvitationTokenRequest.safeParse({ token: 'x'.repeat(257) }).success).toBe(false);
  });

  it('EventMemberList, EventInvitationPreview, AcceptedEventInvitation', () => {
    const list = {
      members: [
        {
          id: ID,
          name: null,
          email: null,
          phone: '0912345678',
          username: null,
          displayName: null,
          accountStatus: null,
          permissions: ['checkin.scan', 'checkin.lookup'],
          invitedVia: 'link',
          joinedAt: '2026-12-06T10:00:00+07:00',
          status: 'revoked',
          left: true,
          accessEndsAt: '2026-12-06T22:00:00+07:00',
          expired: true,
        },
      ],
      invitations: [
        {
          id: ID,
          email: 'a@vidu.vn',
          permissions: ['orders.view'],
          expiresAt: '2026-12-13T10:00:00+07:00',
          createdAt: '2026-12-06T10:00:00+07:00',
          emailSentAt: null,
        },
      ],
    };
    expect(EventMemberList.parse(list)).toEqual(list);
    // Story 10.5-c: lời mời đang chờ mang lúc mời và trạng thái gửi email; thiếu thì web không biết email đã gửi chưa.
    const [invitation] = list.invitations;
    const { emailSentAt: _sent, ...withoutSent } = invitation!;
    const { createdAt: _created, ...withoutCreated } = invitation!;
    expect(EventMemberList.safeParse({ ...list, invitations: [withoutSent] }).success).toBe(false);
    expect(EventMemberList.safeParse({ ...list, invitations: [withoutCreated] }).success).toBe(false);
    expect(
      EventMemberList.parse({ ...list, invitations: [{ ...invitation, emailSentAt: '2026-12-06T10:00:05+07:00' }] })
        .invitations[0]!.emailSentAt,
    ).toBe('2026-12-06T10:00:05+07:00');
    expect(EventMemberList.safeParse({ ...list, members: [{ ...list.members[0], permissions: [] }] }).success).toBe(false);
    // `left` (tự rời, Story 10.5-b) bắt buộc: thiếu thì web không phân biệt được với bị thu hồi.
    const { left: _left, ...withoutLeft } = list.members[0]!;
    expect(EventMemberList.safeParse({ ...list, members: [withoutLeft] }).success).toBe(false);
    const preview = { eventName: 'Sự kiện', organizationName: 'BTC', permissions: ['orders.view'], maskedEmail: 'a***@vidu.vn' };
    expect(EventInvitationPreview.parse({ ...preview, emailMatches: null }).emailMatches).toBeNull();
    expect(EventInvitationPreview.safeParse(preview).success).toBe(false);
    expect(
      AcceptedEventInvitation.parse({ eventId: ID, eventName: 'Sự kiện', organizationId: ID, organizationName: 'BTC', permissions: ['orders.view'] })
        .permissions,
    ).toEqual(['orders.view']);
  });

  it('sáu mục quyền có nhãn và mô tả, phủ đúng mọi quyền cấp Sự kiện; Soát vé là một mục gồm hai quyền', () => {
    expect(EVENT_PERMISSION_OPTIONS.map((option) => option.label)).toEqual([
      'Sửa Sự kiện',
      'Vòng đời Sự kiện',
      'Xem Đơn',
      'Xử lý "Cần xử lý"',
      'Quản lý CTV',
      'Soát vé',
    ]);
    for (const option of EVENT_PERMISSION_OPTIONS) expect(option.description.length, option.key).toBeGreaterThan(0);
    expect(EVENT_PERMISSION_OPTIONS.flatMap((option) => option.permissions).sort()).toEqual(Object.values(EventPermission).sort());
    expect(EVENT_PERMISSION_OPTIONS.at(-1)!.permissions).toEqual(['checkin.scan', 'checkin.lookup']);
    expect(eventPermissionLabels(['checkin.lookup', 'orders.view', 'checkin.scan'])).toEqual(['Xem Đơn', 'Soát vé']);
    // Thiếu một trong hai quyền `checkin.*` thì không có mục Soát vé.
    expect(eventPermissionLabels(['checkin.scan'])).toEqual([]);
  });

  it('suy ra bộ từ tập quyền; chuẩn hóa thứ tự', () => {
    expect(eventPermissionBundleOf([...EVENT_PERMISSION_PRESETS.manager].reverse())).toBe('manager');
    expect(eventPermissionBundleOf(['checkin.lookup', 'checkin.scan'])).toBe('scanner');
    expect(eventPermissionBundleOf(['orders.view'])).toBe('custom');
    expect(eventPermissionBundleOf(['orders.view', 'checkin.scan', 'checkin.lookup'])).toBe('custom');
    expect(eventPermissionBundleOf([])).toBe('custom');
    expect(EVENT_PERMISSION_BUNDLE_LABELS).toEqual({ manager: 'Quản lý Sự kiện', scanner: 'Soát vé', custom: 'Tùy chọn' });
    expect(normalizeEventPermissions(['checkin.lookup', 'orders.view', 'event.edit', 'orders.view'])).toEqual([
      'event.edit',
      'orders.view',
      'checkin.lookup',
    ]);
  });

  it('mã lỗi và queue mới; payload job không có email hay token', () => {
    for (const code of [
      'EVENT_INVITATION_OWNER',
      'EVENT_MEMBER_REVOKED',
      'EVENT_INVITATION_LIMIT_REACHED',
      'EVENT_INVITATION_INVALID',
      'EVENT_INVITATION_EMAIL_MISMATCH',
    ]) {
      expect(Object.values(ErrorCode)).toContain(code);
    }
    expect(Object.values(ErrorCode)).not.toContain('VALIDATION_ERROR');
    expect(JobQueue.EVENT_ACCESS_SEND_INVITATION).toBe('event-access.send-invitation');
    expect(JobQueue.EVENT_ACCESS_SEND_INVITATION_DEAD_LETTER).toBe('event-access.send-invitation.dead-letter');
    expect(Object.keys(SendEventInvitationPayload.shape).sort()).toEqual(['invitationId', 'organizationName']);
  });
});

describe('Story 10.5-c: bảng "ai đang ở Sự kiện nào" và trạng thái gửi email của lời mời', () => {
  const ID = '019a3b2c-5678-7abc-8def-0123456789ab';

  it('đường API của bảng và của hai route "Gửi lại"', () => {
    expect(organizationEventMembersApiPath(ID)).toBe(`/orgs/${ID}/event-members`);
    expect(eventInvitationResendApiPath(ID, ID, ID)).toBe(`/orgs/${ID}/events/${ID}/invitations/${ID}/resend`);
    expect(ownershipTransferResendApiPath(ID, ID)).toBe(`/orgs/${ID}/ownership-transfer/${ID}/resend`);
    expect(ErrorCode.INVITATION_EMAIL_ALREADY_SENT).toBe('INVITATION_EMAIL_ALREADY_SENT');
  });

  it('OrganizationEventMembers: mỗi Sự kiện kèm tên, trạng thái, ended và thành viên (cùng hình dạng EventMember)', () => {
    const member = {
      id: ID,
      name: 'Bình',
      email: null,
      phone: null,
      username: 'clbabc.binh',
      displayName: 'Bình',
      accountStatus: 'disabled',
      permissions: ['orders.view'],
      invitedVia: 'assigned',
      joinedAt: '2026-12-06T10:00:00+07:00',
      status: 'active',
      left: false,
      accessEndsAt: '2027-01-05T22:00:00+07:00',
      expired: false,
    };
    const board = { events: [{ eventId: ID, eventName: 'Sự kiện', status: 'published', ended: false, members: [member] }] };
    expect(OrganizationEventMembers.parse(board)).toEqual(board);
    expect(OrganizationEventMembers.parse({ events: [] })).toEqual({ events: [] });
    expect(OrganizationEventMembers.safeParse({}).success).toBe(false);
    const [event] = board.events;
    expect(OrganizationEventMembers.safeParse({ events: [{ ...event, status: 'ended' }] }).success).toBe(false);
    expect(OrganizationEventMembers.safeParse({ events: [{ ...event, members: [{ ...member, permissions: [] }] }] }).success).toBe(false);
    const { ended: _ended, ...withoutEnded } = event!;
    expect(OrganizationEventMembers.safeParse({ events: [withoutEnded] }).success).toBe(false);
  });

  it('invitationEmailStateOf: đã gửi; chưa gửi trong 2 phút đầu là đang gửi; quá 2 phút là chưa gửi được', () => {
    expect(INVITATION_EMAIL_GRACE_SECONDS).toBe(120);
    const createdAt = '2026-12-08T09:00:00+07:00';
    const at = (seconds: number) => new Date(new Date(createdAt).getTime() + seconds * 1000);
    expect(invitationEmailStateOf({ createdAt, emailSentAt: '2026-12-08T09:00:02+07:00' }, at(9999))).toBe(
      InvitationEmailState.SENT,
    );
    expect(invitationEmailStateOf({ createdAt, emailSentAt: null }, at(0))).toBe(InvitationEmailState.SENDING);
    expect(invitationEmailStateOf({ createdAt, emailSentAt: null }, at(120))).toBe(InvitationEmailState.SENDING);
    expect(invitationEmailStateOf({ createdAt, emailSentAt: null }, at(121))).toBe(InvitationEmailState.FAILED);
    // Đồng hồ máy khách chậm hơn máy chủ: không coi là thất bại.
    expect(invitationEmailStateOf({ createdAt, emailSentAt: null }, at(-60))).toBe(InvitationEmailState.SENDING);
  });
});

describe('gán Tài khoản Thành viên vào Sự kiện (Story 11.3)', () => {
  it('AssignEventMemberRequest: chuẩn hóa tên đăng nhập; tập quyền theo eventPermissionsSchema', () => {
    expect(AssignEventMemberRequest.parse({ username: ' CLBabc.Lan', permissions: ['orders.view'] })).toEqual({
      username: 'clbabc.lan',
      permissions: ['orders.view'],
    });
    for (const permissions of [[], ['token.view'], ['checkin.scan'], ['orders.view', 'orders.view']]) {
      expect(AssignEventMemberRequest.safeParse({ username: 'clbabc.lan', permissions }).success).toBe(false);
    }
    expect(AssignEventMemberRequest.safeParse({ username: 'lan', permissions: ['orders.view'] }).success).toBe(false);
    expect(EventMemberAssignedDetails.parse({ memberId: '019a3b2c-0d00-7abc-8def-000000000001' }).memberId).toBe(
      '019a3b2c-0d00-7abc-8def-000000000001',
    );
    expect(EventMemberInvitedVia.ASSIGNED).toBe('assigned');
  });
});
