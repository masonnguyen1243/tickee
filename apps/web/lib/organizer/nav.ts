import {
  isEventPermission,
  ORGANIZATION_SECTION_SEGMENTS,
  OrganizationSection,
  organizationDashboardPath,
  Permission,
  REVIEW_BADGE_MAX,
  Role,
  roleHasPermission,
} from '@tickee/contracts';
import {
  CalendarDays,
  ChartColumn,
  Inbox,
  Landmark,
  ReceiptText,
  ScanLine,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { hasEventPermissionSomewhere, type OrganizationAccess } from './viewer';

/*
 * Một nguồn duy nhất cho các mục điều hướng cấp BTC (UX-DR34): `dashboard-sidebar`, `bottom-tab-bar` và Sheet "Thêm"
 * cùng đọc danh sách này. Mục hiện hay ẩn suy ra từ hai nhóm quyền FR-4 trong contracts (`roleHasPermission`,
 * `isEventPermission`) và tập quyền của người xem (`OrganizationAccess`, Story 10.4), không viết tay: quyền đổi thì điều
 * hướng đổi theo. Thành viên Sự kiện chỉ thấy "Sự kiện", thêm "Cần xử lý" và "Quét vé" khi có quyền tương ứng ở ít nhất
 * một Sự kiện của BTC.
 */

/** `sidebar`: ≥ md. `tab`: `bottom-tab-bar` (< md). `sheet`: Sheet "Thêm" của tab bar. */
export type NavPlacement = 'sidebar' | 'tab' | 'sheet';

/** Mục có trong điều hướng (trang tạo Sự kiện là trang con của Sự kiện, không phải một mục). */
export type NavSectionKey = Exclude<OrganizationSection, 'create-event'>;

/** Mục mà mọi người xem của BTC đều thấy: danh sách Sự kiện (của thành viên là Sự kiện được giao). */
export const ANY_ASSIGNED_EVENT = 'any-assigned-event';

export type NavSection = {
  key: NavSectionKey;
  label: string;
  icon: LucideIcon;
  /**
   * Quyền cần có để thấy mục và mở trang của mục. `ANY_ASSIGNED_EVENT`: ai vào được khung dashboard của BTC cũng thấy
   * (Owner, và mọi Thành viên Sự kiện của BTC).
   */
  permission: Permission | typeof ANY_ASSIGNED_EVENT;
  placements: readonly NavPlacement[];
};

/** Thứ tự hiển thị: sidebar theo thứ tự này; tab bar và Sheet lọc theo `placements`. */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    key: 'dashboard',
    label: 'Tổng quan',
    icon: ChartColumn,
    permission: Permission.ORG_REPORTS_VIEW,
    placements: ['sidebar', 'sheet'],
  },
  {
    key: 'events',
    label: 'Sự kiện',
    icon: CalendarDays,
    permission: ANY_ASSIGNED_EVENT,
    placements: ['sidebar', 'tab'],
  },
  {
    key: 'orders',
    label: 'Đơn hàng',
    icon: ReceiptText,
    permission: Permission.ORG_REPORTS_VIEW,
    placements: ['sidebar', 'sheet'],
  },
  {
    key: 'review-queue',
    label: 'Cần xử lý',
    icon: Inbox,
    permission: Permission.REVIEW_QUEUE_HANDLE,
    placements: ['sidebar', 'tab'],
  },
  {
    key: 'members',
    label: 'Thành viên',
    icon: Users,
    permission: Permission.MEMBERS_MANAGE,
    placements: ['sidebar', 'sheet'],
  },
  {
    key: 'payout-account',
    label: 'Tài khoản nhận tiền',
    icon: Landmark,
    permission: Permission.PAYOUT_ACCOUNT_MANAGE,
    placements: ['sidebar', 'sheet'],
  },
  // Cài đặt BTC đang ẩn khỏi điều hướng (Mason, 14/12/2026): trang chưa có chức năng nào ("Sắp có"; "Chuyển quyền Owner"
  // cũng đang ẩn). Route `/btc/:id/cai-dat` vẫn còn. Hiện lại: placements ['sidebar', 'sheet'].
  { key: 'settings', label: 'Cài đặt', icon: Settings, permission: Permission.ORG_READ, placements: [] },
  { key: 'scan', label: 'Quét vé', icon: ScanLine, permission: Permission.CHECKIN_SCAN, placements: ['tab'] },
];

export function navSection(key: NavSectionKey): NavSection {
  const section = NAV_SECTIONS.find((s) => s.key === key);
  if (!section) throw new Error(`Không có mục điều hướng "${key}"`);
  return section;
}

/** Mục chỉ dành cho Owner: quyền của mục thuộc nhóm cấp BTC, không Thành viên Sự kiện nào có (FR-4). */
export const isOwnerOnly = (section: Pick<NavSection, 'permission'>): boolean =>
  section.permission !== ANY_ASSIGNED_EVENT && !isEventPermission(section.permission);

/**
 * Người xem có quyền `permission` của một mục cấp BTC không. Owner: mọi quyền. Thành viên Sự kiện: không quyền cấp BTC
 * nào; quyền cấp Sự kiện có khi họ giữ nó ở ít nhất một Sự kiện của BTC (cùng luật với guard của route chỉ có `:orgId`).
 */
export function canAccess(access: OrganizationAccess, permission: NavSection['permission']): boolean {
  if (access.viewer === Role.OWNER) return permission === ANY_ASSIGNED_EVENT || roleHasPermission(Role.OWNER, permission);
  if (permission === ANY_ASSIGNED_EVENT) return true;
  return isEventPermission(permission) && hasEventPermissionSomewhere(access, permission);
}

/** Các mục người xem được thấy ở `placement`, theo thứ tự khai báo. Mục không đủ quyền bị ẩn (không render). */
export function visibleSections(access: OrganizationAccess, placement: NavPlacement): NavSection[] {
  return NAV_SECTIONS.filter((s) => s.placements.includes(placement) && canAccess(access, s.permission));
}

/** Mục đang chọn theo pathname. `/btc/{id}` và mọi trang dưới `/btc/{id}/su-kien` thuộc "Sự kiện". */
export function activeSection(organizationId: string, pathname: string): NavSectionKey | null {
  const base = organizationDashboardPath(organizationId);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
  const rest = pathname.slice(base.length).replace(/^\/+|\/+$/g, '');
  if (rest === '' || rest === 'su-kien' || rest.startsWith('su-kien/')) return 'events';
  const match = NAV_SECTIONS.find((s) => {
    const segment = ORGANIZATION_SECTION_SEGMENTS[s.key];
    return segment !== '' && (rest === segment || rest.startsWith(`${segment}/`));
  });
  return match?.key ?? null;
}

/**
 * Số trên badge của mục điều hướng (Story 4.3: "Cần xử lý"): 0 (hoặc chưa tải) → `null` (ẩn badge); quá
 * `REVIEW_BADGE_MAX` → "99+".
 */
export function navBadgeLabel(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > REVIEW_BADGE_MAX ? `${REVIEW_BADGE_MAX}+` : String(count);
}

/** Tên truy cập của mục điều hướng có badge: "Cần xử lý, 3 mục"; không có badge → chỉ tên mục. */
export function navAccessibleName(label: string, count: number | undefined): string {
  return navBadgeLabel(count) === null ? label : `${label}, ${count} mục`;
}

const ROLE_LABELS: Readonly<Record<Role, string>> = { owner: 'Owner' };

export const roleLabel = (role: Role): string => ROLE_LABELS[role];

/** Chữ cái đầu của tên BTC cho avatar (giữ dấu tiếng Việt, vd. "Đ"). */
export function organizationInitial(name: string): string {
  const first = Array.from(name.trim().normalize('NFC'))[0];
  return first ? first.toLocaleUpperCase('vi') : '?';
}
