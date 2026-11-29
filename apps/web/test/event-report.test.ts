import { ErrorCode } from '@tickee/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, serviceUnavailableError } from '@/lib/api/errors';
import {
  descriptionLength,
  firstReportError,
  INITIAL_REPORT_VALUES,
  isRetryableReportError,
  postEventReport,
  REPORT_DESCRIPTION_TOO_LONG,
  REPORT_OTHER_DESCRIPTION_REQUIRED,
  REPORT_REASON_REQUIRED,
  REPORT_RESULT_MESSAGE,
  REPORT_SUBMIT_NETWORK_ERROR,
  reportErrors,
  reportRateLimitedMessage,
  reportRequest,
  reportSubmitError,
} from '@/lib/event/report';

/*
 * Story 7.3: báo cáo Sự kiện của Người mua — gửi báo cáo (header `Idempotency-Key`), kiểm form theo Quyết định 2 của spec
 * (lý do bắt buộc; mô tả tùy chọn ≤ 1.000 ký tự sau trim; "Lý do khác" ≥ 10 ký tự), câu chữ thành công / đã báo cáo /
 * 429 / lỗi mạng.
 */

describe('kiểm form', () => {
  it('chưa chọn lý do → lỗi ở lý do; mô tả trống hợp lệ khi lý do không phải "Lý do khác"', () => {
    expect(reportErrors(INITIAL_REPORT_VALUES)).toEqual({ reason: REPORT_REASON_REQUIRED });
    expect(reportErrors({ reason: 'scam', description: '' })).toEqual({});
    expect(reportErrors({ reason: 'misleading', description: '   ' })).toEqual({});
  });

  it('mô tả tối đa 1.000 ký tự sau trim', () => {
    expect(reportErrors({ reason: 'scam', description: ` ${'a'.repeat(1_000)}  ` })).toEqual({});
    expect(reportErrors({ reason: 'scam', description: 'a'.repeat(1_001) })).toEqual({
      description: REPORT_DESCRIPTION_TOO_LONG,
    });
    expect(REPORT_DESCRIPTION_TOO_LONG).toBe('Mô tả tối đa 1.000 ký tự.');
  });

  it('"Lý do khác" bắt buộc ít nhất 10 ký tự sau trim', () => {
    for (const description of ['', '   ', '  123456789  ']) {
      expect(reportErrors({ reason: 'other', description })).toEqual({ description: REPORT_OTHER_DESCRIPTION_REQUIRED });
    }
    expect(reportErrors({ reason: 'other', description: ' 0123456789 ' })).toEqual({});
    expect(REPORT_OTHER_DESCRIPTION_REQUIRED).toBe('Mô tả ít nhất 10 ký tự khi chọn "Lý do khác".');
  });

  it('trường lỗi đầu tiên theo thứ tự trên form; số ký tự đếm sau trim', () => {
    expect(firstReportError({ description: 'x', reason: 'y' })).toBe('reason');
    expect(firstReportError({ description: 'x' })).toBe('description');
    expect(firstReportError({})).toBeNull();
    expect(descriptionLength('  abc  ')).toBe(3);
  });

  it('body gửi api: mô tả đã trim, rỗng thì bỏ', () => {
    expect(reportRequest({ reason: 'scam', description: '  Thu tiền rồi biến mất. ' })).toEqual({
      reason: 'scam',
      description: 'Thu tiền rồi biến mất.',
    });
    expect(reportRequest({ reason: 'prohibited', description: '   ' })).toEqual({ reason: 'prohibited' });
  });
});

describe('câu chữ', () => {
  it('kết quả: cảm ơn khi tạo mới; đã báo cáo khi đã có báo cáo mở', () => {
    expect(REPORT_RESULT_MESSAGE).toEqual({
      created: 'Cảm ơn bạn. Tingee sẽ xem xét báo cáo này.',
      already_open: 'Bạn đã báo cáo Sự kiện này. Tingee đang xem xét.',
    });
  });

  it('429: số phút chờ làm tròn lên, tối thiểu 1; thiếu details → cả cửa sổ; không "Thử lại"', () => {
    const limited = (details: unknown) =>
      new ApiError(ErrorCode.EVENT_REPORT_RATE_LIMITED, 'Có quá nhiều báo cáo được gửi gần đây.', details, 429);
    expect(reportRateLimitedMessage(limited({ retryAfterSeconds: 61 }))).toBe(
      'Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 2 phút.',
    );
    expect(reportRateLimitedMessage(limited({ retryAfterSeconds: 5 }))).toBe(
      'Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 1 phút.',
    );
    expect(reportRateLimitedMessage(limited(null))).toBe(
      'Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 60 phút.',
    );
    expect(reportSubmitError(limited({ retryAfterSeconds: 3_000 }))).toEqual({
      message: 'Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 50 phút.',
      retry: false,
    });
  });

  it('lỗi mạng, 5xx → câu lỗi mạng + "Thử lại"; lỗi 4xx khác → lời của api, không "Thử lại"', () => {
    const network = serviceUnavailableError(new TypeError('failed'));
    const server = new ApiError(ErrorCode.INTERNAL_ERROR, 'Lỗi máy chủ', null, 500);
    const other = new ApiError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', null, 400);
    expect(isRetryableReportError(network)).toBe(true);
    expect(isRetryableReportError(server)).toBe(true);
    expect(isRetryableReportError(other)).toBe(false);
    expect(isRetryableReportError(new Error('x'))).toBe(false);
    expect(reportSubmitError(network)).toEqual({ message: REPORT_SUBMIT_NETWORK_ERROR, retry: true });
    expect(reportSubmitError(server)).toEqual({ message: REPORT_SUBMIT_NETWORK_ERROR, retry: true });
    expect(reportSubmitError(other)).toEqual({ message: 'Yêu cầu không hợp lệ.', retry: false });
  });
});

describe('gọi api', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.test');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('POST /v1/events/:slug/reports kèm Idempotency-Key, body JSON, cookie; trả kết quả', async () => {
    fetchMock.mockResolvedValue(json(201, { result: 'created' }));
    const key = '019a3b2c-0000-4abc-8def-0123456789ab';
    const body = { reason: 'other' as const, description: 'Sự kiện không có thật.' };
    expect(await postEventReport('dem-nhac-a1b2', key, body)).toEqual({ result: 'created' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/events/dem-nhac-a1b2/reports');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(new Headers(init?.headers).get('idempotency-key')).toBe(key);
    expect(JSON.parse(String(init?.body))).toEqual(body);

    fetchMock.mockResolvedValue(json(200, { result: 'already_open' }));
    expect(await postEventReport('dem-nhac-a1b2', key, body)).toEqual({ result: 'already_open' });
    expect(new Headers(fetchMock.mock.calls[1]![1]?.headers).get('idempotency-key')).toBe(key);
  });

  it('429 → ApiError EVENT_REPORT_RATE_LIMITED kèm details', async () => {
    fetchMock.mockResolvedValue(
      json(429, {
        error: { code: 'EVENT_REPORT_RATE_LIMITED', message: 'Quá nhanh', details: { retryAfterSeconds: 120 } },
      }),
    );
    const error = await postEventReport('a', '019a3b2c-0000-4abc-8def-0123456789ab', { reason: 'scam' }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'EVENT_REPORT_RATE_LIMITED', status: 429, details: { retryAfterSeconds: 120 } });
    expect(reportSubmitError(error).message).toBe('Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 2 phút.');
  });
});
