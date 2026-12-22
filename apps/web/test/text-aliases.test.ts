import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Story 12.14-a: ba alias chữ `text-meta`, `text-headline`, `text-amount` đã xóa (dùng `text-body-sm`, `text-h2`,
 * `text-figure-lg` cùng giá trị); `text-input` không phải cỡ chữ (`--input` là màu viền ô nhập). Quét mã nguồn vì CSS
 * build không sinh lớp không ai dùng, nên e2e không thấy alias bị viết lại: lớp viết lại sẽ không có kiểu.
 */

const ROOT = join(import.meta.dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|css)$/.test(full) ? [full] : [];
  });
}

const files = ['app', 'components', 'lib'].flatMap((dir) => sourceFiles(join(ROOT, dir)));

describe('alias chữ đã xóa (Story 12.14-a)', () => {
  it('quét được mã nguồn của app, components, lib', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files.map((f) => relative(ROOT, f))).toContain('app/globals.css');
  });

  it.each(files.map((f) => relative(ROOT, f)))('%s: không còn text-meta, text-headline, text-amount, text-input', (file) => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    expect(source.match(/\btext-(meta|headline|amount|input)\b/g)).toBeNull();
  });

  it('app/globals.css: không còn token --text-meta/headline/amount, không còn @utility text-headline/amount', () => {
    const css = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
    expect(css.match(/--text-(meta|headline|amount)\b/g)).toBeNull();
    expect(css.match(/@utility\s+text-(headline|amount)\b/g)).toBeNull();
    // Đối chứng: token thật vẫn khớp cách viết này.
    expect(css).toMatch(/--text-h2:/);
    expect(css).toMatch(/@utility\s+text-h2\b/);
  });
});
