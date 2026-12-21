import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { cn, SPACING_TOKENS } from '@/lib/utils';

describe('cn — cỡ chữ có tên của Tickee', () => {
  it('cỡ chữ và màu chữ không gộp nhau', () => {
    expect(cn('text-label', 'text-success-text')).toBe('text-label text-success-text');
  });

  it('hai cỡ chữ có tên: cái sau thắng', () => {
    expect(cn('text-button', 'text-label')).toBe('text-label');
  });

  // Story 12.2 (Quyết định 1): token chữ mới của thang "Mực & Chanh" (12.1) là cỡ chữ, không phải màu.
  it('text-button-sm (nút sm) giữ cùng màu chữ của variant', () => {
    expect(cn('text-button-sm', 'text-primary-foreground')).toBe('text-button-sm text-primary-foreground');
  });

  it('text-h2 giữ cùng text-foreground', () => {
    expect(cn('text-h2', 'text-foreground')).toBe('text-h2 text-foreground');
  });

  it('text-button của nút bị text-button-sm của cỡ sm thay', () => {
    expect(cn('text-button', 'text-button-sm')).toBe('text-button-sm');
  });

  it('text-input không còn là cỡ chữ: là màu (`--input`), nên không gộp với cỡ chữ', () => {
    expect(cn('text-input', 'text-body')).toBe('text-input text-body');
  });
});

/** Tên các token `--spacing-*` khai báo trong `app/globals.css` (không tính chỗ dùng `var(--spacing-…)`). */
const globalsSpacingTokens = [
  ...readFileSync(join(import.meta.dirname, '..', 'app/globals.css'), 'utf8').matchAll(/--spacing-([a-z0-9-]+):/g),
].map((m) => m[1]!);

// Story 12.14-a (Quyết định 1): token spacing có tên của `globals.css` đăng ký cho tailwind-merge, nên lớp của nơi gọi
// thay lớp token (trước đây cả hai cùng ở lại và thứ tự trong CSS quyết định: lớp số, `auto`, `[…]` luôn thua lớp token).
describe('cn — token spacing có tên của Tickee', () => {
  it('SPACING_TOKENS của lib/utils.ts đúng bằng các token --spacing-* của app/globals.css', () => {
    expect(globalsSpacingTokens.length).toBeGreaterThan(20);
    expect(new Set(SPACING_TOKENS)).toEqual(new Set(globalsSpacingTokens));
    expect(SPACING_TOKENS).toHaveLength(new Set(SPACING_TOKENS).size);
  });

  it.each(globalsSpacingTokens)('h-%s bị h-5 của nơi gọi thay', (name) => {
    expect(cn(`h-${name}`, 'h-5')).toBe('h-5');
  });

  it('p-gutter-mobile bị p-5 của nơi gọi thay', () => {
    expect(cn('p-gutter-mobile', 'p-5')).toBe('p-5');
  });

  it('h-control-height bị h-11 của nơi gọi thay', () => {
    expect(cn('h-control-height', 'h-11')).toBe('h-11');
  });

  it('size-icon-button bị size-9 của nơi gọi thay', () => {
    expect(cn('size-icon-button', 'size-9')).toBe('size-9');
  });

  it('hai token spacing cùng trục: cái sau thắng', () => {
    expect(cn('h-control-height', 'h-control-height-toolbar')).toBe('h-control-height-toolbar');
    expect(cn('px-gutter-mobile', 'md:px-gutter-desktop', 'px-card-padding')).toBe('md:px-gutter-desktop px-card-padding');
  });

  it('token chữ và token màu vẫn không gộp nhau, kể cả khi có token spacing', () => {
    expect(cn('text-body-sm', 'text-muted-foreground', 'p-card-padding')).toBe('text-body-sm text-muted-foreground p-card-padding');
    expect(cn('text-label', 'text-success-text', 'gap-stack', 'gap-2')).toBe('text-label text-success-text gap-2');
  });
});
