import { describe, expect, it } from 'vitest';
import {
  EVENT_PERMISSION_PRESETS,
  EventAccessPermissionDetails,
  eventAccessWindow,
  EventPermission,
  MEMBER_GRACE_DAYS,
  permissionEndsAt,
} from '../src/index.js';

const DAY = 24 * 60 * 60 * 1000;
const END = new Date('2026-12-01T10:00:00.000Z');

describe('cửa sổ quyền theo Sự kiện (Story 11.4, AD-14)', () => {
  it('ân hạn đúng 30 ngày', () => {
    expect(MEMBER_GRACE_DAYS).toBe(30);
  });

  it('chưa hủy: accessEndsAt = giờ kết thúc thực tế, graceEndsAt = +30 ngày', () => {
    const window = eventAccessWindow({ effectiveEndAt: END, cancelledAt: null });
    expect(window.accessEndsAt).toEqual(END);
    expect(window.graceEndsAt).toEqual(new Date(END.getTime() + 30 * DAY));
  });

  it('hủy trước giờ kết thúc: mốc là lúc hủy', () => {
    const cancelledAt = new Date(END.getTime() - 5 * DAY);
    const window = eventAccessWindow({ effectiveEndAt: END, cancelledAt });
    expect(window.accessEndsAt).toEqual(cancelledAt);
    expect(window.graceEndsAt).toEqual(new Date(cancelledAt.getTime() + 30 * DAY));
  });

  it('hủy sau giờ kết thúc: mốc vẫn là giờ kết thúc', () => {
    const window = eventAccessWindow({ effectiveEndAt: END, cancelledAt: new Date(END.getTime() + DAY) });
    expect(window.accessEndsAt).toEqual(END);
  });

  it('Soát vé hết ở accessEndsAt; mọi quyền khác hết ở graceEndsAt', () => {
    const input = { effectiveEndAt: END, cancelledAt: null };
    for (const permission of EVENT_PERMISSION_PRESETS.scanner) expect(permissionEndsAt(permission, input)).toEqual(END);
    for (const permission of Object.values(EventPermission)) {
      if (EVENT_PERMISSION_PRESETS.scanner.includes(permission)) continue;
      expect(permissionEndsAt(permission, input), permission).toEqual(new Date(END.getTime() + 30 * DAY));
    }
  });

  it('details của lỗi hết quyền mang đúng một quyền cấp Sự kiện', () => {
    expect(EventAccessPermissionDetails.safeParse({ permission: 'orders.view' }).success).toBe(true);
    expect(EventAccessPermissionDetails.safeParse({ permission: 'members.manage' }).success).toBe(false);
  });
});
