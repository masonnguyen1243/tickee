/*
 * Sự kiện mà tài khoản vừa tự "Rời Sự kiện" trong lần tải trang này (Story 10.5-b). Rời xong, request đang bay của trang
 * Sự kiện đó nhận `403 EVENT_ACCESS_REVOKED` như khi bị Owner thu hồi; khung dashboard đọc dấu ở đây để không bật `Dialog`
 * "Owner đã thu hồi quyền" cho lần rời tự nguyện, và giữ khung ở trạng thái đang tải tới khi chuyển về trang đích. Chỉ là
 * dấu phía trình duyệt cho phần hiển thị: quyền thật vẫn do api quyết ở mỗi request. Dấu gỡ khi lệnh rời lỗi, khi
 * memberships lại có Sự kiện đó (Owner vừa "Khôi phục"), hoặc khi đăng xuất (`useSignOut`).
 */

const left = new Set<string>();

const key = (eventId: string): string => eventId.toLowerCase();

/** Đánh dấu trước khi gửi lệnh rời (request khác có thể nhận `403` trước khi lệnh rời trả về). */
export function markEventLeft(eventId: string): void {
  left.add(key(eventId));
}

/** Gỡ dấu: lệnh rời lỗi, hoặc Sự kiện lại được giao. */
export function unmarkEventLeft(eventId: string): void {
  left.delete(key(eventId));
}

/** Gỡ mọi dấu: đăng xuất (tài khoản kế tiếp trong cùng tab không được thừa hưởng dấu của tài khoản trước). */
export function clearLeftEvents(): void {
  left.clear();
}

/** Tài khoản vừa tự rời Sự kiện này (không phải bị thu hồi). */
export const wasEventLeft = (eventId: string): boolean => left.has(key(eventId));
