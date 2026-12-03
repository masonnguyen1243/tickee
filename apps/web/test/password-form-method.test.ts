import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Mọi `<form>` có ô mật khẩu phải có `method="post"`: nếu JavaScript chưa chạy (hoặc lỗi) mà form bị gửi theo mặc định
 * (GET), mật khẩu sẽ nằm trên URL (lịch sử trình duyệt, log máy chủ, Referer). Quét mã nguồn vì unit test chạy ở node (không DOM).
 */

const ROOT = join(import.meta.dirname, '..');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? tsxFiles(full) : full.endsWith('.tsx') ? [full] : [];
  });
}

/** File dựng ô mật khẩu: dùng `PasswordField` hoặc `type="password"` (trừ chính `password-field.tsx`). */
const passwordFiles = [...tsxFiles(join(ROOT, 'app')), ...tsxFiles(join(ROOT, 'components'))].filter(
  (f) => !f.endsWith('password-field.tsx') && /<PasswordField|type="password"/.test(readFileSync(f, 'utf8')),
);

/** Thẻ mở `<form …>` (tới `>` đầu tiên không nằm trong `{…}`). */
function formTags(source: string): string[] {
  const tags: string[] = [];
  for (const m of source.matchAll(/<form\b/g)) {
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

describe('form có ô mật khẩu gửi bằng POST', () => {
  it('tìm thấy các file form mật khẩu đã biết', () => {
    const names = passwordFiles.map((f) => relative(ROOT, f)).sort();
    expect(names).toEqual(
      expect.arrayContaining([
        'app/(public)/dang-nhap/login-form.tsx',
        'app/(public)/dang-ky/register-form.tsx',
        'app/(public)/quen-mat-khau/reset-form.tsx',
        'components/tickee/change-password-dialog.tsx',
        'components/tickee/invited-register-form.tsx',
        'components/tickee/reauth-dialog.tsx',
      ]),
    );
  });

  it.each(passwordFiles.map((f) => [relative(ROOT, f), f]))('%s: mọi <form> có method="post"', (_name, file) => {
    const tags = formTags(readFileSync(file as string, 'utf8'));
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toMatch(/\bmethod="post"/);
  });
});
