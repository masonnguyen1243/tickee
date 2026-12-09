import { StatusNoticeCode, type EventMembership, type EventPermission } from '@tickee/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { OrganizationAccess } from '@/lib/organizer/viewer';
import { StatusNoticesResponse } from '@/lib/reporting/api';
import {
  EVENT_LOCKED_TITLE,
  isStatusNoticeDismissed,
  ORGANIZATION_LOCKED_TITLE,
  saveStatusNoticeDismissed,
  SHEETS_AUTH_REVOKED_TITLE,
  STATUS_NOTICE_CONTENT,
  statusNoticeContent,
  statusNoticeDismissKey,
  statusNoticeLink,
  statusNoticeLinkFor,
} from '@/lib/reporting/status-notices';

describe('nội dung status-banner theo mã (AD-34)', () => {
  it('mọi mã có tiêu đề; Token dưới ngưỡng đúng copy, nút mở portal Tingee', () => {
    for (const code of Object.values(StatusNoticeCode)) {
      for (const role of ['owner', 'member'] as const) {
        expect(statusNoticeContent(code, role).title.length, `${code} ${role}`).toBeGreaterThan(0);
      }
    }
    expect(STATUS_NOTICE_CONTENT.token_below_threshold).toEqual({
      title: 'Token khả dụng dưới ngưỡng cảnh báo.',
      description: 'Mua thêm Token trước khi Sự kiện có phí bị Tạm ngừng bán.',
      action: { label: 'Mua thêm Token', urlKey: 'tingeePortalUrl' },
    });
  });
});

describe('dịch vụ thanh toán bị ngắt (Story 4.2-b): câu theo vai, một hành động cho Owner', () => {
  const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
  const PAUSED = 'Mọi Sự kiện có phí đang Tạm ngừng bán.';
  const notice = (data: Record<string, unknown> = {}) => ({ data });

  it('tiêu đề giữ của 4.2-a; Owner: mô tả + hành động; `member`: câu nhờ Owner, không hành động', () => {
    const table = {
      PAYMENT_SERVICE_SUSPENDED_TOKEN: {
        title: 'Mọi Sự kiện có phí đang Tạm ngừng bán',
        owner: 'Tingee báo đã hết Token (gói dịch vụ hết hạn).',
        action: 'Mua thêm Token',
        member: 'Tingee báo đã hết Token. Nhờ Owner mua thêm Token.',
      },
      PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED: {
        title: 'Tingee đang tạm ngừng dịch vụ thanh toán của BTC',
        owner: PAUSED,
        action: 'Xem chi tiết',
        member: `${PAUSED} Nhờ Owner liên hệ Tingee.`,
      },
      PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID: {
        title: 'Key Tingee không còn dùng được',
        owner: PAUSED,
        action: 'Nhập lại key',
        member: `${PAUSED} Nhờ Owner cập nhật key Tingee.`,
      },
      PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING: {
        title: 'Key Tingee chưa được cấp quyền Cổng thanh toán',
        owner: PAUSED,
        action: 'Xem cách xử lý',
        member: `${PAUSED} Nhờ Owner cấp quyền Cổng thanh toán cho key Tingee.`,
      },
      // Story 4.2-d (Mason chốt 14/11/2026).
      PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED: {
        title: 'Tài khoản nhận tiền chưa dùng được với Cổng thanh toán',
        owner: PAUSED,
        action: 'Xem cách xử lý',
        member: `${PAUSED} Nhờ Owner cho phép tài khoản trên Cổng thanh toán Tingee hoặc chọn tài khoản nhận tiền khác.`,
      },
    } as const;
    for (const [code, copy] of Object.entries(table) as [keyof typeof table, (typeof table)[keyof typeof table]][]) {
      const owner = statusNoticeContent(code, 'owner');
      expect(owner.title, code).toBe(copy.title);
      expect(owner.description, code).toBe(copy.owner);
      expect(owner.action?.label, code).toBe(copy.action);
      const member = statusNoticeContent(code, 'member');
      expect(member.title, code).toBe(copy.title);
      expect(member.description, code).toBe(copy.member);
      expect(member.action, code).toBeUndefined();
    }
  });

  it('"Mua thêm Token" là liên kết ngoài tới data.tingeePortalUrl; các hành động khác tới trang Tài khoản nhận tiền', () => {
    const buy = statusNoticeContent('PAYMENT_SERVICE_SUSPENDED_TOKEN', 'owner').action!;
    expect(statusNoticeLink(buy, notice({ tingeePortalUrl: 'https://baas.tingee.vn' }), ORG)).toEqual({
      label: 'Mua thêm Token',
      href: 'https://baas.tingee.vn',
      external: true,
    });
    for (const code of [
      'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED',
      'PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID',
      'PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING',
      'PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED',
      'PAYOUT_ACCOUNT_NOT_LINKED',
    ] as const) {
      const link = statusNoticeLink(statusNoticeContent(code, 'owner').action!, notice(), ORG);
      expect(link, code).toMatchObject({ href: `/btc/${ORG}/tai-khoan-nhan-tien`, external: false });
    }
  });

  it('URL ngoài thiếu, không phải chuỗi hay không phải http(s) → không có hành động', () => {
    const buy = statusNoticeContent('PAYMENT_SERVICE_SUSPENDED_TOKEN', 'owner').action!;
    for (const data of [{}, { tingeePortalUrl: 42 }, { tingeePortalUrl: 'javascript:alert(1)' }, { tingeePortalUrl: 'portal' }]) {
      expect(statusNoticeLink(buy, notice(data), ORG), JSON.stringify(data)).toBeNull();
    }
    expect(statusNoticeLink(buy, notice({ tingeePortalUrl: 'http://localhost:4010' }), ORG)?.href).toBe(
      'http://localhost:4010',
    );
  });
});

describe('chưa liên kết tài khoản nhận tiền: câu theo vai (Story 2.6)', () => {
  it('Owner có nút "Liên kết ngay" tới Tài khoản nhận tiền; `member` chỉ được nhắc nhờ Owner', () => {
    expect(statusNoticeContent('PAYOUT_ACCOUNT_NOT_LINKED', 'owner')).toMatchObject({
      description: 'Liên kết tài khoản nhận tiền để bán Vé có phí.',
      action: { label: 'Liên kết ngay', section: 'payout-account' },
    });
    const member = statusNoticeContent('PAYOUT_ACCOUNT_NOT_LINKED', 'member');
    expect(member.description).toBe('Nhờ Owner liên kết tài khoản nhận tiền.');
    expect(member.action).toBeUndefined();
    // Mã không theo vai: cùng nội dung cho mọi vai.
    expect(statusNoticeContent('token_below_threshold', 'member')).toBe(
      statusNoticeContent('token_below_threshold', 'owner'),
    );
  });
});

describe('đóng banner theo BTC + code + version (Story 4.5-b thêm orgId)', () => {
  const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
  const OTHER_ORG = '019a3b2c-9999-7abc-8def-0123456789ab';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('khóa đổi khi version, code hay BTC đổi', () => {
    const a = statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version: 'v1' });
    expect(a).toBe(`tickee:thong-bao-da-dong:${ORG}:SHEETS_AUTH_REVOKED:v1`);
    expect(a).not.toBe(statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version: 'v2' }));
    expect(a).not.toBe(statusNoticeDismissKey(ORG, { code: 'token_below_threshold', version: 'v1' }));
    expect(a).not.toBe(statusNoticeDismissKey(OTHER_ORG, { code: 'SHEETS_AUTH_REVOKED', version: 'v1' }));
  });

  it('lưu vào sessionStorage theo BTC; storage bị chặn thì coi như chưa đóng, không ném lỗi', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    });
    const notice = { code: 'token_below_threshold', version: '2026-11-16T03:04:05.123Z' } as const;
    expect(isStatusNoticeDismissed(ORG, notice)).toBe(false);
    saveStatusNoticeDismissed(ORG, notice);
    expect(isStatusNoticeDismissed(ORG, notice)).toBe(true);
    // Lần vượt ngưỡng mới (version mới) hiện lại; BTC khác cùng mã, cùng version không bị ẩn theo.
    expect(isStatusNoticeDismissed(ORG, { ...notice, version: '2026-11-16T05:00:00.000Z' })).toBe(false);
    expect(isStatusNoticeDismissed(OTHER_ORG, notice)).toBe(false);

    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('SecurityError');
        },
      },
    });
    expect(isStatusNoticeDismissed(ORG, notice)).toBe(false);
    expect(() => saveStatusNoticeDismissed(ORG, notice)).not.toThrow();
  });
});

describe('Token dưới ngưỡng cảnh báo (Story 4.5-b)', () => {
  const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';

  it('câu chốt trong spec; "Mua thêm Token" mở portal Tingee (liên kết ngoài, tab mới)', () => {
    const content = statusNoticeContent('token_below_threshold', 'owner');
    expect(content).toEqual({
      title: 'Token khả dụng dưới ngưỡng cảnh báo.',
      description: 'Mua thêm Token trước khi Sự kiện có phí bị Tạm ngừng bán.',
      action: { label: 'Mua thêm Token', urlKey: 'tingeePortalUrl' },
    });
    expect(statusNoticeLink(content.action!, { data: { tingeePortalUrl: 'https://baas.tingee.vn' } }, ORG)).toEqual({
      label: 'Mua thêm Token',
      href: 'https://baas.tingee.vn',
      external: true,
    });
    expect(statusNoticeLink(content.action!, { data: {} }, ORG)).toBeNull();
  });

  it('thông báo api trả được web nhận (mã mới có trong contracts)', () => {
    const parsed = StatusNoticesResponse.parse([
      {
        code: 'token_below_threshold',
        severity: 'warning',
        blocking: false,
        dismissible: true,
        scope: 'organization',
        permissions: ['org.read'],
        data: { tingeePortalUrl: 'https://baas.tingee.vn' },
        version: '2026-11-16T03:04:05.123Z',
      },
    ]);
    expect(parsed.map((n) => n.code)).toEqual(['token_below_threshold']);
  });
});

describe('đọc danh sách thông báo dễ dãi', () => {
  const notice = (code: string) => ({
    code,
    severity: 'danger',
    blocking: true,
    dismissible: false,
    scope: 'organization',
    permissions: ['org.read'],
    data: {},
    version: 'v1',
  });

  it('mã lạ (api mới hơn web) bị bỏ, các thông báo biết mã vẫn giữ đúng thứ tự', () => {
    const parsed = StatusNoticesResponse.parse([
      notice('MA_MOI_CHUA_BIET'),
      notice('ORGANIZATION_LOCKED'),
      { ...notice('PAYOUT_ACCOUNT_NOT_LINKED'), severity: 'warning', blocking: false },
    ]);
    expect(parsed.map((n) => n.code)).toEqual(['ORGANIZATION_LOCKED', 'PAYOUT_ACCOUNT_NOT_LINKED']);
  });

  it('response không phải mảng vẫn bị từ chối', () => {
    expect(StatusNoticesResponse.safeParse({ notices: [] }).success).toBe(false);
  });
});

describe('mất quyền ghi Google Sheets (Story 6.6)', () => {
  const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
  const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
  const OTHER_EVENT = '019a3b2c-0713-7abc-8def-0123456789ab';
  const KEPT = 'Thay đổi trong lúc mất quyền được giữ lại và ghi lên Sheet khi kết nối lại.';

  it('tiêu đề, mô tả nêu tên Sự kiện kèm câu giữ dòng bẩn, "Kết nối lại"; như nhau cho Owner và `member`', () => {
    const data = { eventId: EVENT, eventName: 'Giải bơi mùa đông' };
    const owner = statusNoticeContent('SHEETS_AUTH_REVOKED', 'owner', data);
    expect(owner).toEqual({
      title: 'Mất quyền ghi Google Sheets',
      description: `Google Sheet của Sự kiện “Giải bơi mùa đông” đang dừng đồng bộ. ${KEPT}`,
      action: { label: 'Kết nối lại', sheetsReconnect: 'eventId' },
    });
    expect(SHEETS_AUTH_REVOKED_TITLE).toBe('Mất quyền ghi Google Sheets');
    expect(statusNoticeContent('SHEETS_AUTH_REVOKED', 'member', data)).toEqual(owner);
    // Thiếu tên (hay tên rỗng, không phải chuỗi): câu chung, vẫn có tiêu đề và hành động.
    for (const bad of [{}, { eventName: '  ' }, { eventName: 42 }]) {
      expect(statusNoticeContent('SHEETS_AUTH_REVOKED', 'owner', bad).description, JSON.stringify(bad)).toBe(
        `Google Sheet của một Sự kiện đang dừng đồng bộ. ${KEPT}`,
      );
    }
    expect(statusNoticeContent('SHEETS_AUTH_REVOKED', 'owner').title).toBe('Mất quyền ghi Google Sheets');
  });

  it('"Kết nối lại" dẫn tới tab Cài đặt của data.eventId kèm cờ tự bắt đầu OAuth (trong app); thiếu hay sai dạng → không có hành động', () => {
    const action = statusNoticeContent('SHEETS_AUTH_REVOKED', 'owner', { eventId: EVENT }).action!;
    expect(statusNoticeLink(action, { data: { eventId: EVENT, eventName: 'X' } }, ORG)).toEqual({
      label: 'Kết nối lại',
      href: `/btc/${ORG}/su-kien/${EVENT}?tab=cai-dat&ket-noi-lai=1`,
      external: false,
    });
    for (const data of [{}, { eventId: 42 }, { eventId: 'khong-phai-uuid' }, { eventId: '../../admin' }, { eventId: '' }]) {
      expect(statusNoticeLink(action, { data }, ORG), JSON.stringify(data)).toBeNull();
    }
  });

  it('Story 10.5: "Kết nối lại" chỉ có khi người xem có khối sheets của đúng Sự kiện đó (Owner, hoặc thành viên có event.edit ở Sự kiện ấy)', () => {
    const action = statusNoticeContent('SHEETS_AUTH_REVOKED', 'member', { eventId: EVENT }).action!;
    const notice = { data: { eventId: EVENT, eventName: 'X' } };
    const assigned = (eventId: string, permissions: EventPermission[]): EventMembership => ({
      eventId,
      eventName: 'X',
      status: 'published',
      ended: false,
      startsAt: '2099-11-16T07:00:00+07:00',
      organizationId: ORG,
      organizationName: 'BTC',
      permissions,
    });
    const access = (viewer: 'owner' | 'member', events: EventMembership[] = []): OrganizationAccess => ({
      id: ORG,
      name: 'BTC',
      viewer,
      events,
    });
    const link = { label: 'Kết nối lại', href: `/btc/${ORG}/su-kien/${EVENT}?tab=cai-dat&ket-noi-lai=1`, external: false };
    expect(statusNoticeLinkFor(action, notice, access('owner'))).toEqual(link);
    expect(statusNoticeLinkFor(action, notice, access('member', [assigned(EVENT, ['event.edit'])]))).toEqual(link);
    // Id Sự kiện trên memberships và trên notice so không phân biệt hoa thường.
    expect(statusNoticeLinkFor(action, notice, access('member', [assigned(EVENT.toUpperCase(), ['event.edit'])]))).toEqual(link);
    // Thiếu `event.edit` ở Sự kiện đó, chỉ có ở Sự kiện khác, hoặc không được giao: không nút.
    for (const events of [
      [assigned(EVENT, ['orders.view', 'event.lifecycle'])],
      [assigned(EVENT, ['orders.view']), assigned(OTHER_EVENT, ['event.edit'])],
      [],
    ]) {
      expect(statusNoticeLinkFor(action, notice, access('member', events)), JSON.stringify(events)).toBeNull();
    }
    expect(statusNoticeLinkFor(action, { data: {} }, access('owner'))).toBeNull();
    // Hành động khác không đổi: link mục của BTC, link ngoài.
    const section = statusNoticeContent('PAYOUT_ACCOUNT_NOT_LINKED', 'owner').action!;
    expect(statusNoticeLinkFor(section, { data: {} }, access('owner'))).toEqual(statusNoticeLink(section, { data: {} }, ORG));
  });

  it('khóa đóng thêm id Sự kiện: hai kết nối mất quyền cùng lúc (cùng version) đóng riêng; khóa cũ không đổi', () => {
    const version = '2026-11-28T03:04:05.123Z';
    const a = statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version, data: { eventId: EVENT } });
    const b = statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version, data: { eventId: OTHER_EVENT } });
    expect(a).toBe(`tickee:thong-bao-da-dong:${ORG}:SHEETS_AUTH_REVOKED:${EVENT}:${version}`);
    expect(a).not.toBe(b);
    // Mất quyền lần mới (version mới) → khóa mới.
    expect(a).not.toBe(
      statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version: '2026-11-29T00:00:00.000Z', data: { eventId: EVENT } }),
    );
    // Thông báo không theo Sự kiện (hay eventId sai dạng) giữ khóa dạng cũ.
    expect(statusNoticeDismissKey(ORG, { code: 'token_below_threshold', version, data: { tingeePortalUrl: 'https://x.vn' } })).toBe(
      `tickee:thong-bao-da-dong:${ORG}:token_below_threshold:${version}`,
    );
    expect(statusNoticeDismissKey(ORG, { code: 'SHEETS_AUTH_REVOKED', version, data: { eventId: 'la' } })).toBe(
      `tickee:thong-bao-da-dong:${ORG}:SHEETS_AUTH_REVOKED:${version}`,
    );
  });

  it('thông báo api trả được web nhận (mã mới có trong contracts)', () => {
    const parsed = StatusNoticesResponse.parse([
      {
        code: 'SHEETS_AUTH_REVOKED',
        severity: 'warning',
        blocking: false,
        dismissible: true,
        scope: 'event',
        permissions: ['org.read'],
        data: { eventId: EVENT, eventName: 'Giải bơi mùa đông' },
        version: '2026-11-28T03:04:05.123Z',
      },
    ]);
    expect(parsed.map((n) => n.code)).toEqual(['SHEETS_AUTH_REVOKED']);
  });
});

describe('BTC hoặc Sự kiện bị khóa (Story 7.4)', () => {
  const EVENT = '019a3b2c-0714-7abc-8def-0123456789ab';

  it('BTC bị khóa: tiêu đề của UX, mô tả có lý do và chữ "Liên hệ Tingee", không hành động; `member` thấy "Nhờ Owner liên hệ Tingee."', () => {
    const data = { reason: 'Nhiều báo cáo lừa đảo chưa được làm rõ' };
    const owner = statusNoticeContent('ORGANIZATION_LOCKED', 'owner', data);
    expect(owner).toEqual({
      title: 'BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn.',
      description: 'Lý do: Nhiều báo cáo lừa đảo chưa được làm rõ. Liên hệ Tingee.',
    });
    expect(ORGANIZATION_LOCKED_TITLE).toBe(owner.title);
    // Thành viên Sự kiện (Story 10.5): cùng tiêu đề và lý do, câu "Nhờ Owner liên hệ Tingee.", không hành động.
    expect(statusNoticeContent('ORGANIZATION_LOCKED', 'member', data)).toEqual({
      title: owner.title,
      description: 'Lý do: Nhiều báo cáo lừa đảo chưa được làm rõ. Nhờ Owner liên hệ Tingee.',
    });
    expect(statusNoticeContent('ORGANIZATION_LOCKED', 'member', {}).description).toBe('Nhờ Owner liên hệ Tingee.');
    // Lý do đã có dấu câu cuối: không lặp dấu chấm.
    expect(statusNoticeContent('ORGANIZATION_LOCKED', 'owner', { reason: '  Vi phạm điều khoản.  ' }).description).toBe(
      'Lý do: Vi phạm điều khoản. Liên hệ Tingee.',
    );
    // Thiếu lý do (hay sai kiểu): chỉ còn "Liên hệ Tingee.".
    for (const bad of [{}, { reason: '' }, { reason: 42 }]) {
      expect(statusNoticeContent('ORGANIZATION_LOCKED', 'owner', bad), JSON.stringify(bad)).toEqual({
        title: ORGANIZATION_LOCKED_TITLE,
        description: 'Liên hệ Tingee.',
      });
    }
  });

  it('Sự kiện bị khóa: tiêu đề của UX, mô tả nêu tên Sự kiện, lý do và "Liên hệ Tingee", không hành động', () => {
    const data = { eventId: EVENT, eventName: 'Đêm nhạc mùa đông', reason: 'Thông tin vé sai sự thật' };
    expect(statusNoticeContent('EVENT_LOCKED', 'owner', data)).toEqual({
      title: 'Sự kiện bị khóa — ngừng nhận Đơn.',
      description: 'Sự kiện “Đêm nhạc mùa đông”. Lý do: Thông tin vé sai sự thật. Liên hệ Tingee.',
    });
    expect(EVENT_LOCKED_TITLE).toBe('Sự kiện bị khóa — ngừng nhận Đơn.');
    expect(statusNoticeContent('EVENT_LOCKED', 'member', data)).toEqual(statusNoticeContent('EVENT_LOCKED', 'owner', data));
    expect(statusNoticeContent('EVENT_LOCKED', 'owner', { eventId: EVENT }).description).toBe('Liên hệ Tingee.');
  });

  it('thông báo api trả được web nhận và đứng đầu thứ tự ưu tiên', () => {
    const parsed = StatusNoticesResponse.parse([
      {
        code: 'ORGANIZATION_LOCKED',
        severity: 'danger',
        blocking: true,
        dismissible: false,
        scope: 'organization',
        permissions: ['org.read'],
        data: { reason: 'Vi phạm' },
        version: '2026-11-29T03:04:05.123Z',
      },
      {
        code: 'EVENT_LOCKED',
        severity: 'danger',
        blocking: true,
        dismissible: false,
        scope: 'event',
        permissions: ['org.read'],
        data: { eventId: EVENT, eventName: 'Đêm nhạc', reason: 'Vi phạm' },
        version: '2026-11-29T03:04:05.123Z',
      },
    ]);
    expect(parsed.map((n) => n.code)).toEqual(['ORGANIZATION_LOCKED', 'EVENT_LOCKED']);
  });
});
