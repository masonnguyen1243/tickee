import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OBJECT_URL_TTL_MS, saveBlob } from '@/lib/download';

/*
 * `saveBlob` (E6-4, D3 của retro Epic 6): một helper chung cho CSV Đơn và file mã khôi phục 2FA, giữ object URL 40 giây
 * như FileSaver.js (thu hồi ở `setTimeout(0)` có thể hủy tải file lớn ở Safari/Firefox).
 */

const URL_OF_BLOB = 'blob:https://tickee.vn/3f0c9a52-7d1e-4b8a-9c2f-1a2b3c4d5e6f';

interface FakeLink {
  href: string;
  download: string;
  click: () => void;
  remove: () => void;
}

describe('saveBlob', () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const append = vi.fn<(node: FakeLink) => void>();
  const createElement = vi.fn<(tag: string) => FakeLink>();
  let link: FakeLink;
  let events: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    link = {
      href: '',
      download: '',
      click: vi.fn(() => events.push('click')),
      remove: vi.fn(() => events.push('remove')),
    };
    createObjectURL.mockReturnValue(URL_OF_BLOB);
    createElement.mockReturnValue(link);
    append.mockImplementation(() => events.push('append'));
    revokeObjectURL.mockImplementation(() => events.push('revoke'));
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', { createElement, body: { append } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('thẻ <a> mang object URL của blob và download đúng tên; gắn, bấm rồi gỡ', () => {
    const blob = new Blob(['Mã Đơn,SĐT\nTK-7Q2M9X,0912 345 678\n'], { type: 'text/csv;charset=utf-8' });
    saveBlob(blob, 'don-hang-giai-pickleball.csv');
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(createElement).toHaveBeenCalledWith('a');
    expect(link.href).toBe(URL_OF_BLOB);
    expect(link.download).toBe('don-hang-giai-pickleball.csv');
    expect(append).toHaveBeenCalledWith(link);
    expect(events).toEqual(['append', 'click', 'remove']);
  });

  it('object URL giữ tới 40 giây sau khi bấm, rồi mới thu hồi (một lần)', () => {
    expect(OBJECT_URL_TTL_MS).toBe(40_000);
    saveBlob(new Blob(['x']), 'tickee-ma-khoi-phuc.txt');
    vi.advanceTimersByTime(0);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(OBJECT_URL_TTL_MS - 1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(URL_OF_BLOB);
    expect(events).toEqual(['append', 'click', 'remove', 'revoke']);
  });
});
