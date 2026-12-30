import { describe, expect, it } from 'vitest';

import { eventsCrumb, organizationCrumbs } from '@/lib/organizer/breadcrumb';
import type { OrganizationAccess } from '@/lib/organizer/viewer';

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const org = (viewer: OrganizationAccess['viewer']): OrganizationAccess => ({ id: ORG, name: 'CLB Cờ Vua', viewer, events: [] });

describe('breadcrumb Dashboard BTC', () => {
  it('tên BTC dẫn về trang chủ BTC, cho cả Owner lẫn người được giao Sự kiện; mục sau giữ nguyên', () => {
    for (const viewer of ['owner', 'member'] as const) {
      expect(organizationCrumbs(org(viewer), [eventsCrumb(org(viewer)), { label: 'Giải cờ nhanh' }])).toEqual([
        { label: 'CLB Cờ Vua', href: `/btc/${ORG}` },
        { label: 'Sự kiện', href: `/btc/${ORG}` },
        { label: 'Giải cờ nhanh' },
      ]);
    }
  });

  it('orgLink false (chính trang chủ BTC): tên BTC không có href', () => {
    expect(organizationCrumbs(org('owner'), [{ label: 'Sự kiện' }], { orgLink: false })).toEqual([
      { label: 'CLB Cờ Vua', href: undefined },
      { label: 'Sự kiện' },
    ]);
  });
});
