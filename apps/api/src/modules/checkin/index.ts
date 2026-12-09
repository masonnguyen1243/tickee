// Mô-đun `checkin`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10). Link soát vé và Thành viên Sự kiện thuộc
// `event-access` (Story 10.1); ở đây còn Sự kiện của Màn quét và giới hạn tốc độ tra tay.
export { CheckinLookupLimitModule, CheckinModule } from './checkin.module.js';
// Dọn bộ đếm tra tay (Story 5.5, vai worker).
export { CheckinJobsModule } from './lookup-attempts-jobs.js';
// Giới hạn tốc độ tra tay (Story 5.5): route tra tay ở `flows`.
export { CheckinLookupRateLimiter, type CheckinConfig } from './lookup-rate-limit.js';
