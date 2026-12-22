import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/*
 * Story 12.2 (AC nút): nút chính ở Dashboard BTC, Quản trị Tingee, trang auth, Soát vé và các hộp dùng chung là
 * `button-primary` (chanh); `button-ink` (`primary-on-light`, mặc định của `Button`) chỉ còn ở bề mặt Người mua. Quét mã
 * nguồn vì unit test chạy ở node (không DOM): mọi `<Button` ghi rõ `variant`, không còn `primary-on-light` trừ prop
 * `confirmVariant` của `ConfirmDialog` (tự ánh xạ sang `primary`).
 */

const ROOT = join(import.meta.dirname, '..');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? tsxFiles(full) : full.endsWith('.tsx') ? [full] : [];
  });
}

/** Thẻ mở `<Button …>` (tới `>` đầu tiên không nằm trong `{…}`). */
function buttonTags(source: string): string[] {
  const tags: string[] = [];
  for (const m of source.matchAll(/<Button\b/g)) {
    let depth = 0;
    let i = m.index!;
    for (; i < source.length; i++) {
      const c = source[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0 && source[i - 1] !== '=') break;
    }
    tags.push(source.slice(m.index!, i + 1));
  }
  return tags;
}

/** Chỗ ghi `primary-on-light` (nháy đơn hoặc kép) không phải giá trị của `confirmVariant=`. */
const strayPrimaryOnLight = (source: string): string[] =>
  [...source.matchAll(/(confirmVariant=)?(['"])primary-on-light\2/g)].filter((m) => !m[1]).map((m) => m[0]);

const dashboardFiles = [...tsxFiles(join(ROOT, 'app/(dashboard)')), ...tsxFiles(join(ROOT, 'app/(admin)'))];

const OTHER_FILES = [
  'app/(public)/dang-nhap/login-form.tsx',
  'app/(public)/quen-mat-khau/reset-form.tsx',
  'app/(public)/dang-ky/register-form.tsx',
  'app/(public)/dong-y/consent-form.tsx',
  'app/(public)/nhan-quyen-owner/ownership-transfer-acceptance.tsx',
  'app/(buyer)/e/[slug]/report/report-form.tsx',
  'app/(checkin)/events/[eventId]/camera-step.tsx',
  'components/tickee/manual-lookup.tsx',
  'components/tickee/event-not-found.tsx',
  'components/tickee/change-password-dialog.tsx',
  'components/tickee/reauth-dialog.tsx',
  'components/tickee/event-access-revoked-dialog.tsx',
  'components/tickee/removed-from-organization-dialog.tsx',
];

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('variant của Button theo bề mặt (Story 12.2)', () => {
  it('quét được file Dashboard và Quản trị có Button', () => {
    const withButtons = dashboardFiles.filter((f) => buttonTags(readFileSync(f, 'utf8')).length > 0);
    expect(withButtons.length).toBeGreaterThan(20);
  });

  it.each([
    ...dashboardFiles.map((f) => relative(ROOT, f)),
    ...OTHER_FILES,
  ])('%s: không primary-on-light (trừ confirmVariant), mọi <Button có variant', (file) => {
    const source = read(file);
    expect(strayPrimaryOnLight(source)).toEqual([]);
    for (const tag of buttonTags(source)) expect(tag).toMatch(/\svariant=/);
  });

  it('các file ngoài Dashboard đều có Button', () => {
    for (const file of OTHER_FILES) expect(buttonTags(read(file)).length, file).toBeGreaterThan(0);
  });

  it('"Tra tay" (ManualLookupButton) và "Chia sẻ" ở hero là button-outline', () => {
    const scanner = read('components/tickee/scanner-viewport.tsx');
    const lookup = scanner.slice(scanner.indexOf('function ManualLookupButton'));
    expect(buttonTags(lookup)[0]).toMatch(/\svariant="outline"/);

    const hero = read('app/(public)/e/[slug]/event-hero.tsx');
    const share = buttonTags(hero.slice(0, hero.indexOf('Chia sẻ\n'))).at(-1);
    expect(share).toMatch(/\svariant="outline"/);
  });

  it('ConfirmDialog ánh xạ primary-on-light sang primary khi truyền vào Button', () => {
    expect(read('components/tickee/confirm-dialog.tsx')).toContain(
      "variant={confirmVariant === 'primary-on-light' ? 'primary' : confirmVariant}",
    );
  });
});

// Story 12.14-a (Quyết định 1): `cn()` gộp token spacing nhưng `link` giữ hình cũ: cỡ mặc định cao 48 (`h-control-height`),
// `lg` cao 56 (`h-control-height-lg`); `sm` và `icon` cao theo chữ (`h-auto`). Mọi cỡ bỏ đệm ngang (`px-0`).
describe('Button link giữ hình sau khi cn() gộp token spacing (Story 12.14-a)', () => {
  const link = (size: 'default' | 'sm' | 'lg' | 'icon') => cn(buttonVariants({ variant: 'link', size })).split(' ');

  it('default: h-control-height, không h-auto', () => {
    expect(link('default')).toContain('h-control-height');
    expect(link('default')).not.toContain('h-auto');
    expect(link('default')).toContain('px-0');
  });

  it('sm: h-auto (cao theo chữ)', () => {
    expect(link('sm')).toContain('h-auto');
    expect(link('sm')).not.toContain('h-10');
    expect(link('sm')).toContain('px-0');
  });

  it('lg: h-control-height-lg, không h-auto', () => {
    expect(link('lg')).toContain('h-control-height-lg');
    expect(link('lg')).not.toContain('h-auto');
    expect(link('lg')).toContain('px-0');
  });

  it('icon: h-auto (cao theo chữ), giữ size-icon-button cho bề rộng', () => {
    expect(link('icon')).toContain('h-auto');
    expect(link('icon')).toContain('size-icon-button');
    expect(link('icon')).toContain('px-0');
  });

  it('không truyền size: như default', () => {
    expect(cn(buttonVariants({ variant: 'link' }))).toBe(cn(buttonVariants({ variant: 'link', size: 'default' })));
  });
});
