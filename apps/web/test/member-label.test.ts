import type { OrganizationMember } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { memberContact, memberLabel, memberOption, memberRowLines } from '@/lib/organizer/member-label';

/* Thành viên không có email (đăng ký chỉ bằng số điện thoại) hiện tên và số điện thoại. */

const member = (overrides: Partial<OrganizationMember> = {}) => ({
  email: 'binh@vidu.vn',
  phone: '0901234567',
  name: 'Trần Thị Bình',
  ...overrides,
});

describe('member-label', () => {
  it('có email: dòng chính là email, dòng phụ là tên', () => {
    expect(memberRowLines(member())).toEqual({ primary: 'binh@vidu.vn', secondary: 'Trần Thị Bình' });
    expect(memberRowLines(member({ name: '  ' }))).toEqual({ primary: 'binh@vidu.vn', secondary: null });
    expect(memberContact(member())).toBe('binh@vidu.vn');
    expect(memberLabel(member())).toBe('Trần Thị Bình');
  });

  it('không có email: dòng chính là tên, dòng phụ là số điện thoại', () => {
    const phoneOnly = member({ email: '' });
    expect(memberRowLines(phoneOnly)).toEqual({ primary: 'Trần Thị Bình', secondary: '0901234567' });
    expect(memberContact(phoneOnly)).toBe('0901234567');
    expect(memberOption(phoneOnly)).toBe('Trần Thị Bình (0901234567)');
  });

  it('không email, không tên: số điện thoại là dòng chính, không lặp ở dòng phụ', () => {
    const bare = member({ email: '', name: '' });
    expect(memberRowLines(bare)).toEqual({ primary: '0901234567', secondary: null });
    expect(memberLabel(bare)).toBe('0901234567');
    expect(memberOption(bare)).toBe('0901234567');
  });

  it('tài khoản cũ không email, không số: rỗng, không ném lỗi', () => {
    const none = member({ email: '', phone: null, name: '' });
    expect(memberRowLines(none)).toEqual({ primary: '', secondary: null });
    expect(memberContact(none)).toBe('');
  });
});
