import { organizationDashboardPath } from '@tickee/contracts';

import type { OrganizationAccess } from './viewer';

/**
 * Một mục của breadcrumb: có `href` thì bấm được. Mục cuối luôn là trang hiện tại (`aria-current="page"`), `href` của
 * nó bị bỏ qua.
 */
export type Crumb = { label: string; href?: string };

/**
 * Breadcrumb của một trang Dashboard BTC (29/12/2026): tên BTC rồi tới `trail`. Tên BTC dẫn về trang chủ BTC
 * (`/btc/{id}`: danh sách Sự kiện của Owner, hoặc tên BTC + "Sự kiện được giao" của người được giao Sự kiện).
 * `orgLink: false` cho chính trang chủ BTC (không tự trỏ về trang đang mở).
 */
export function organizationCrumbs(
  organization: OrganizationAccess,
  trail: readonly Crumb[],
  { orgLink = true }: { orgLink?: boolean } = {},
): Crumb[] {
  return [{ label: organization.name, href: orgLink ? organizationDashboardPath(organization.id) : undefined }, ...trail];
}

/** Mục "Sự kiện" dẫn về trang chủ BTC, nơi có danh sách Sự kiện (của BTC, hoặc được giao). */
export function eventsCrumb(organization: OrganizationAccess): Crumb {
  return { label: 'Sự kiện', href: organizationDashboardPath(organization.id) };
}
