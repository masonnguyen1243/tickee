/**
 * Biểu tượng Tickee — "Vé có cuống xé" (DESIGN.md › Brand & Style, chọn 14/12/2026, mock `mockups/logo-options.html`
 * phương án B): tấm vé ngang có khuyết bán nguyệt ở mép trên và dưới, đường xé đứt tách cuống vé bên phải. Một path duy
 * nhất, `fill-rule="evenodd"` khoét các lỗ đường xé, nên không cần mask/id (dùng được trong SVG favicon và `ImageResponse`).
 * Khung 64×64; vé chiếm 52×36 ở giữa.
 */
export const LOGO_MARK_VIEWBOX = '0 0 64 64';

const TICKET = 'M12 14H38a5 5 0 0 0 10 0H52a6 6 0 0 1 6 6V44a6 6 0 0 1-6 6H48a5 5 0 0 0-10 0H12a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6Z';
const PERFORATION = [21, 28, 35, 42].map((y) => `M41.5 ${y - 0.5}a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1-3 0Z`).join('');

/** Path đầy đủ (vé + đường xé), vẽ với `fill-rule="evenodd"`. */
export const LOGO_MARK_PATH = `${TICKET}${PERFORATION}`;

/** Coral trên nền tối; trên nền sáng dùng `brand-text` (DESIGN.md › Colors). */
export const LOGO_CORAL = '#FF4D6A';
export const LOGO_BRAND_TEXT = '#CF2147';
export const LOGO_STAGE = '#1C1416';
