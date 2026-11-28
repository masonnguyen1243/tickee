/**
 * Thời gian giữ object URL sau khi bấm tải (ms), như FileSaver.js: Safari và Firefox đọc blob bất đồng bộ sau `click()`,
 * thu hồi sớm (kể cả ở `setTimeout(0)`) có thể hủy tải một file lớn (CSV hàng nghìn Đơn).
 */
export const OBJECT_URL_TTL_MS = 40_000;

/**
 * Lưu `blob` thành file `filename` trên máy: thẻ `<a download>` tạm, bấm rồi gỡ; thu hồi object URL sau
 * `OBJECT_URL_TTL_MS`. Chỉ chạy trên trình duyệt. Dùng cho CSV Đơn và file mã khôi phục 2FA.
 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_TTL_MS);
}
