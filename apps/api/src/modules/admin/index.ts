// Mô-đun `admin`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
export { AdminModule } from './admin.module.js';
// Nhật ký khóa/mở khóa (Story 7.4): `flows.lockEvent`/`unlockEvent`/`lockOrganization`/`unlockOrganization` ghi trong `tx`.
export { appendModerationLog, type ModerationLogInput } from './event-reports-admin.service.js';
