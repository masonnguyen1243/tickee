import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/errors.js';
import {
  EVENT_REPORT_DESCRIPTION_MAX,
  EVENT_REPORT_RATE_LIMITS,
  EVENT_REPORT_REASON_LABEL,
  EVENT_REPORT_REASONS,
  eventReportApiPath,
  eventReportPath,
  EventReportRateLimitedDetails,
  EventReportRequest,
  EventReportResult,
} from '../src/event-reports.js';
import { PII_COLUMNS, PII_KEYS } from '../src/pii.js';

/*
 * Story 7.3: hợp đồng báo cáo Sự kiện của Người mua — danh mục lý do (mã ổn định + nhãn), body (mô tả tùy chọn, trim,
 * tối đa 1.000 ký tự; "Lý do khác" bắt buộc ≥ 10 ký tự), kết quả, giới hạn tốc độ, đường dẫn, mã lỗi 429, cột PII.
 */

describe('danh mục lý do', () => {
  it('5 mã ổn định theo thứ tự hiển thị, mỗi mã một nhãn', () => {
    expect(EVENT_REPORT_REASONS).toEqual(['scam', 'misleading', 'impersonation', 'prohibited', 'other']);
    expect(EVENT_REPORT_REASON_LABEL).toEqual({
      scam: 'Lừa đảo, thu tiền mà không tổ chức',
      misleading: 'Thông tin Sự kiện sai hoặc gây hiểu nhầm',
      impersonation: 'Mạo danh người, tổ chức hoặc thương hiệu khác',
      prohibited: 'Nội dung vi phạm pháp luật hoặc không phù hợp',
      other: 'Lý do khác',
    });
  });
});

describe('EventReportRequest', () => {
  it('mô tả trim; thiếu, null hay rỗng sau trim → null', () => {
    expect(EventReportRequest.parse({ reason: 'scam', description: '  Thu tiền rồi biến mất.  ' })).toEqual({
      reason: 'scam',
      description: 'Thu tiền rồi biến mất.',
    });
    for (const body of [{ reason: 'scam' }, { reason: 'scam', description: null }, { reason: 'scam', description: '  ' }]) {
      expect(EventReportRequest.parse(body)).toEqual({ reason: 'scam', description: null });
    }
  });

  it('mô tả tối đa 1.000 ký tự sau trim', () => {
    const max = 'a'.repeat(EVENT_REPORT_DESCRIPTION_MAX);
    expect(EventReportRequest.safeParse({ reason: 'misleading', description: ` ${max} ` }).success).toBe(true);
    const over = EventReportRequest.safeParse({ reason: 'misleading', description: `${max}a` });
    expect(over.success).toBe(false);
    expect(over.error?.issues.map((i) => i.path.join('.'))).toEqual(['description']);
  });

  it('"Lý do khác" bắt buộc mô tả ít nhất 10 ký tự sau trim (lỗi ở description)', () => {
    for (const description of [undefined, null, '', '   chín chữ  ', '123456789']) {
      const parsed = EventReportRequest.safeParse({ reason: 'other', description });
      expect(parsed.success, String(description)).toBe(false);
      expect(parsed.error?.issues.map((i) => i.path.join('.'))).toEqual(['description']);
    }
    expect(EventReportRequest.parse({ reason: 'other', description: ' 0123456789 ' })).toEqual({
      reason: 'other',
      description: '0123456789',
    });
  });

  it('lý do ngoài danh mục hoặc thiếu → không hợp lệ', () => {
    expect(EventReportRequest.safeParse({ reason: 'spam' }).success).toBe(false);
    expect(EventReportRequest.safeParse({ description: 'Không có lý do.' }).success).toBe(false);
    expect(EventReportRequest.safeParse({ reason: 'scam', description: 42 }).success).toBe(false);
  });
});

describe('kết quả, giới hạn, đường dẫn, lỗi', () => {
  it('kết quả chỉ created | already_open', () => {
    expect(EventReportResult.parse({ result: 'created' })).toEqual({ result: 'created' });
    expect(EventReportResult.parse({ result: 'already_open' })).toEqual({ result: 'already_open' });
    expect(EventReportResult.safeParse({ result: 'duplicate' }).success).toBe(false);
  });

  it('giới hạn: cửa sổ 1 giờ, 5 báo cáo/tài khoản, 20/IP; 429 có retryAfterSeconds dương', () => {
    expect(EVENT_REPORT_RATE_LIMITS).toEqual({ windowSeconds: 3_600, perUser: 5, perIp: 20 });
    expect(ErrorCode.EVENT_REPORT_RATE_LIMITED).toBe('EVENT_REPORT_RATE_LIMITED');
    expect(EventReportRateLimitedDetails.parse({ retryAfterSeconds: 60 })).toEqual({ retryAfterSeconds: 60 });
    expect(EventReportRateLimitedDetails.safeParse({ retryAfterSeconds: 0 }).success).toBe(false);
  });

  it('trang web /e/{slug}/report và API /events/{slug}/reports, slug được mã hóa', () => {
    expect(eventReportPath('dem-nhac-a1b2')).toBe('/e/dem-nhac-a1b2/report');
    expect(eventReportApiPath('dem-nhac-a1b2')).toBe('/events/dem-nhac-a1b2/reports');
    expect(eventReportApiPath('a/b c')).toBe('/events/a%2Fb%20c/reports');
  });

  it('mô tả báo cáo là cột PII của admin: log che khóa description', () => {
    expect(PII_COLUMNS.admin).toEqual(['description']);
    expect(PII_KEYS).toContain('description');
  });
});
