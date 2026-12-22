import { createServer } from 'node:http';

/*
 * API giả cho phần SSR của trang Sự kiện công khai (Story 2.11-b): `GET /v1/events/:slug`. Server Next gọi API từ
 * server (không qua trình duyệt) nên `page.route` không chặn được; server Next riêng của e2e đặt `API_INTERNAL_URL` trỏ
 * vào đây. `/availability` gọi từ trình duyệt nên spec giả bằng `page.route`.
 *
 * Ảnh Sự kiện (Story 4.8-b): cũng đóng vai object storage công khai ở `/__test/images/*` (ảnh OG tải từ server Next, hero
 * tải từ trình duyệt): `solid.webp` là ảnh WebP một màu `SOLID_IMAGE_RGB`, `slow.webp` trả sau `SLOW_IMAGE_DELAY_MS`,
 * đường khác 404.
 *
 * Chạy: `node --no-warnings e2e/public-event-api.ts` (Node tự bỏ kiểu TS). Spec import dữ liệu từ file này; server chỉ khởi động khi
 * file là entry point.
 */

export const PUBLIC_EVENT_API_PORT = 3199;

/** `REVALIDATE_SECRET` của server Next cho trang công khai (Story 2.11-c); spec gọi `/api/revalidate` bằng giá trị này. */
export const E2E_REVALIDATE_SECRET = 'e2e-only-revalidate-secret-0123456789abcdef';

/**
 * Chỉ có ở API giả: `POST` với body `{ name }` đặt tên Sự kiện `slug` (chưa có thì tạo Sự kiện đang bán) — giả lập BTC
 * đổi tên để thử cache của trang `/e/{slug}`.
 */
export const renameEventPath = (slug: string) => `/__test/events/${encodeURIComponent(slug)}/name`;

export const TIER_FREE_ID = '019a3b2c-0800-7abc-8def-000000000001';
export const TIER_PAID_ID = '019a3b2c-0800-7abc-8def-000000000002';

export const SLUG_ON_SALE = 'giai-chay-ho-guom-a1b2';
export const SLUG_HIDDEN = 'dem-nhac-an-c3d4';
export const SLUG_DRAFT = 'su-kien-nhap-e5f6';
/**
 * Sự kiện cho luồng mua (Story 3.1), diễn ra năm 2099: Checkout kiểm mốc tự kết thúc theo giờ thật nên không dùng
 * `SLUG_ON_SALE` (kết thúc 15/11/2026). `SLUG_BUY` có cùng hai Hạng vé với `SLUG_ON_SALE`; `SLUG_FREE` là Sự kiện miễn
 * phí (mọi Hạng vé 0đ: "Miễn phí" + "Đăng ký").
 */
export const SLUG_BUY = 'giai-chay-dem-i9j0';
export const SLUG_FREE = 'workshop-mien-phi-g7h8';
export const TIER_FREE_ONLY_ID = '019a3b2c-0800-7abc-8def-000000000003';

/** Sự kiện đã hủy (Story 7.3): trang công khai vẫn hiện, vẫn có link "Báo cáo Sự kiện" và báo cáo được. */
export const SLUG_CANCELLED = 'giai-chay-da-huy-r7s8';

/**
 * Story 12.4: tên có " — " (tiêu đề hero trộn đậm–mảnh) và một Hạng vé giá 8 chữ số, để kiểm tổng "12.500.000đ" trong
 * `purchase-bar` ở 320px (Trang Sự kiện và Checkout). Diễn ra năm 2099 như `SLUG_BUY`.
 */
export const SLUG_PRICEY = 'dem-nhac-moc-t1u2';
export const PRICEY_EVENT_NAME = 'Đêm nhạc Mộc — Sài Gòn mùa đông';
export const TIER_PRICEY_ID = '019a3b2c-0800-7abc-8def-000000000004';
export const PRICEY_TIER_NAME = 'Vé hạng nhất';

/** Giới hạn Vé/Đơn của mọi Sự kiện giả (Story 3.1). */
export const MAX_TICKETS_PER_ORDER = 4;

/** Sự kiện có ảnh (Story 4.8-b): ảnh tải được, ảnh 404, ảnh trả chậm hơn timeout 3 giây của ảnh OG. */
export const SLUG_WITH_IMAGE = 'giai-chay-co-anh-k1l2';
export const SLUG_BROKEN_IMAGE = 'giai-chay-anh-loi-m3n4';
export const SLUG_SLOW_IMAGE = 'giai-chay-anh-cham-p5q6';
/** Màu của ảnh một màu `solid.webp`: xanh lá, khác hẳn nền stage gradient coral của ảnh OG không ảnh. */
export const SOLID_IMAGE_RGB = { r: 0, g: 200, b: 0 } as const;
export const SLOW_IMAGE_DELAY_MS = 6_000;
const imageUrl = (name: string) => `http://localhost:${PUBLIC_EVENT_API_PORT}/__test/images/${name}`;
export const SOLID_IMAGE_URL = imageUrl('solid.webp');

const event = (slug: string, status: 'published' | 'hidden' | 'cancelled') => ({
  slug,
  name: 'Giải chạy Hồ Gươm mùa thu 2026',
  status,
  startsAt: '2026-11-15T07:00:00+07:00',
  endsAt: '2026-11-15T17:00:00+07:00',
  venue: 'Hồ Hoàn Kiếm, Hà Nội',
  description: 'Cung đường 5 km quanh hồ.\nNhận bib tại nhà văn hóa phường.',
  refundPolicy: 'Hoàn 100% nếu hủy trước 7 ngày.',
  imageUrl: null,
  organizationName: 'CLB Chạy Bộ Phố Cổ',
  maxTicketsPerOrder: MAX_TICKETS_PER_ORDER,
  ticketTypes: [
    {
      id: TIER_FREE_ID,
      name: 'Vé phổ thông',
      description: 'Áo + bib',
      price: 0,
      saleStartsAt: null,
      saleEndsAt: null,
    },
    {
      id: TIER_PAID_ID,
      name: 'Vé VIP',
      description: null,
      price: 300_000,
      saleStartsAt: null,
      saleEndsAt: null,
    },
  ],
});

const FAR_FUTURE = { startsAt: '2099-11-15T07:00:00+07:00', endsAt: '2099-11-15T17:00:00+07:00' };

const freeEvent = (slug: string) => ({
  ...event(slug, 'published'),
  ...FAR_FUTURE,
  name: 'Workshop pha cà phê miễn phí',
  ticketTypes: [
    {
      id: TIER_FREE_ONLY_ID,
      name: 'Vé tham dự',
      description: null,
      price: 0,
      saleStartsAt: null,
      saleEndsAt: null,
    },
  ],
});

const priceyEvent = (slug: string) => ({
  ...event(slug, 'published'),
  ...FAR_FUTURE,
  name: PRICEY_EVENT_NAME,
  ticketTypes: [
    {
      id: TIER_PRICEY_ID,
      name: PRICEY_TIER_NAME,
      description: null,
      price: 12_500_000,
      saleStartsAt: null,
      saleEndsAt: null,
    },
  ],
});

export const PUBLIC_EVENTS: Record<string, unknown> = {
  [SLUG_ON_SALE]: event(SLUG_ON_SALE, 'published'),
  [SLUG_HIDDEN]: event(SLUG_HIDDEN, 'hidden'),
  [SLUG_BUY]: { ...event(SLUG_BUY, 'published'), ...FAR_FUTURE },
  [SLUG_FREE]: freeEvent(SLUG_FREE),
  [SLUG_WITH_IMAGE]: { ...event(SLUG_WITH_IMAGE, 'published'), imageUrl: SOLID_IMAGE_URL },
  [SLUG_BROKEN_IMAGE]: { ...event(SLUG_BROKEN_IMAGE, 'published'), imageUrl: imageUrl('missing.webp') },
  [SLUG_SLOW_IMAGE]: { ...event(SLUG_SLOW_IMAGE, 'published'), imageUrl: imageUrl('slow.webp') },
  [SLUG_CANCELLED]: { ...event(SLUG_CANCELLED, 'cancelled'), ...FAR_FUTURE, name: 'Giải chạy đã hủy' },
  [SLUG_PRICEY]: priceyEvent(SLUG_PRICEY),
};

/** Ảnh WebP 320×180 một màu `SOLID_IMAGE_RGB`, dựng một lần khi cần. */
let solidImage: Promise<Buffer> | null = null;
const solidWebp = (): Promise<Buffer> => {
  solidImage ??= import('sharp').then(({ default: sharp }) =>
    sharp({ create: { width: 320, height: 180, channels: 3, background: SOLID_IMAGE_RGB } }).webp().toBuffer(),
  );
  return solidImage;
};

function start(): void {
  const server = createServer((req, res) => {
    const image = /^\/__test\/images\/([^/?]+)$/.exec(req.url ?? '');
    if (image && req.method === 'GET') {
      const name = image[1];
      if (name === 'solid.webp' || name === 'slow.webp') {
        const delay = name === 'slow.webp' ? SLOW_IMAGE_DELAY_MS : 0;
        void solidWebp().then((bytes) =>
          setTimeout(() => {
            if (!res.destroyed) res.writeHead(200, { 'content-type': 'image/webp' }).end(bytes);
          }, delay),
        );
        return;
      }
      res.writeHead(404).end();
      return;
    }
    const rename = /^\/__test\/events\/([^/?]+)\/name$/.exec(req.url ?? '');
    if (rename && req.method === 'POST') {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString('utf8')));
      req.on('end', () => {
        const slug = decodeURIComponent(rename[1]!);
        const { name } = JSON.parse(raw) as { name: string };
        PUBLIC_EVENTS[slug] = { ...event(slug, 'published'), name };
        res.writeHead(204).end();
      });
      return;
    }
    const match = /^\/v1\/events\/([^/?]+)$/.exec(req.url ?? '');
    const body = match && req.method === 'GET' ? PUBLIC_EVENTS[decodeURIComponent(match[1]!)] : undefined;
    res.setHeader('content-type', 'application/json');
    if (body) {
      res.writeHead(200).end(JSON.stringify(body));
      return;
    }
    // Nháp (`SLUG_DRAFT`) và slug lạ: cùng 404 như API thật.
    res
      .writeHead(404)
      .end(JSON.stringify({ error: { code: 'EVENT_NOT_FOUND', message: 'Không tìm thấy Sự kiện', details: null } }));
  });
  server.listen(PUBLIC_EVENT_API_PORT, () => {
    console.log(`public-event-api: http://localhost:${PUBLIC_EVENT_API_PORT}`);
  });
}

// Không dùng `import.meta.main`: Playwright nạp spec dạng CommonJS.
if (process.argv[1]?.endsWith('public-event-api.ts')) start();
