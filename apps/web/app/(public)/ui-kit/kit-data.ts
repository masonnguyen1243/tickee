import {
  EventOrderFilter,
  OrderStatus,
  ReviewItemType,
  ScanCheckerRole,
  ScanInvalidReason,
  ScanOutcome,
  TierSaleStatus,
  type BuyerOrderView,
  type BuyerTicket,
  type CheckinTicketTypeProgress,
  type DashboardDay,
  type EventOrderCounts,
  type EventOrderRow,
  type EventSalesSummary,
  type EventSaleStatus,
  type EventSummary,
  type PublicTicketType,
  type ReviewQueueItem,
  type ScanResult,
  type TierAvailability,
} from '@tickee/contracts';

import type { MembershipsState } from '@/components/tickee/organization-switcher';
import type { OrganizationAccess } from '@/lib/organizer/viewer';

/*
 * Dữ liệu mẫu tĩnh của /ui-kit (Story 12.15-a, 12.15-b): đủ trường theo contract để component thật vẽ như ở màn thật, không gọi
 * mạng. Ảnh là SVG nội tuyến; giờ cố định (giờ Việt Nam) để server và trình duyệt vẽ cùng một chữ.
 */

/** Ảnh mẫu 16:9 (SVG nội tuyến, màu Mực & Chanh: chanh → mực, một quả bóng sáng) cho ảnh duotone, ô ảnh bìa, thẻ. */
export const SAMPLE_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#C6F135"/><stop offset="1" stop-color="#111209"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><circle cx="112" cy="36" r="16" fill="#F3F5EA"/><path d="M0 70h160" stroke="#F3F5EA" stroke-width="3"/></svg>',
)}`;

export const ORG_ID = '019a3b2c-0001-7abc-8def-0123456789ab';
const OTHER_ORG_ID = '019a3b2c-0002-7abc-8def-0123456789ab';
const EVENT_ID = '019a3b2c-0003-7abc-8def-0123456789ab';
const DRAFT_EVENT_ID = '019a3b2c-0004-7abc-8def-0123456789ab';

export const EVENT_NAME = 'Giải Pickleball phong trào — mùa thu';
export const VENUE = 'Sân Rạch Miễu, Phú Nhuận';
export const STARTS_AT = '2030-03-16T19:00:00+07:00';
export const ENDS_AT = '2030-03-16T22:00:00+07:00';

/** BTC mẫu cho sidebar, tab bar, switcher: người xem là Owner. */
export const SAMPLE_ORGANIZATION: OrganizationAccess = {
  id: ORG_ID,
  name: 'CLB Pickleball Quận 3',
  viewer: 'owner',
  events: [],
};

export const SAMPLE_MEMBERSHIPS: MembershipsState = {
  data: {
    organizations: [
      { organizationId: ORG_ID, name: 'CLB Pickleball Quận 3', role: 'owner' },
      { organizationId: OTHER_ORG_ID, name: 'Hội Chạy bộ Thủ Đức', role: 'owner' },
    ],
    events: [],
  },
  isError: false,
};

/** Hai thẻ Sự kiện: đang mở bán (ảnh, số liệu bán) và nháp (không ảnh). */
export const SAMPLE_EVENTS: { event: EventSummary; sale?: EventSaleStatus; sales?: EventSalesSummary }[] = [
  {
    event: {
      id: EVENT_ID,
      slug: 'giai-pickleball-mua-thu',
      name: EVENT_NAME,
      status: 'published',
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
      effectiveEndAt: ENDS_AT,
      imageUrl: SAMPLE_IMAGE,
      venue: VENUE,
      payoutAccountId: null,
    },
    sale: { eventId: EVENT_ID, reason: null, partial: false },
    sales: { eventId: EVENT_ID, sold: 120, capacity: 200, revenue: 36_000_000 },
  },
  {
    event: {
      id: DRAFT_EVENT_ID,
      slug: 'dem-nhac-acoustic',
      name: 'Đêm nhạc acoustic cuối năm',
      status: 'draft',
      startsAt: '2030-04-05T20:00:00+07:00',
      endsAt: '2030-04-05T22:30:00+07:00',
      effectiveEndAt: '2030-04-05T22:30:00+07:00',
      imageUrl: null,
      venue: null,
      payoutAccountId: null,
    },
  },
];

/** Mốc "bây giờ" của bảng Đơn mẫu (dòng giờ tương đối tính từ đây). */
export const ORDERS_NOW = Date.parse('2026-12-21T10:00:00+07:00');

export const SAMPLE_ORDERS: EventOrderRow[] = [
  {
    code: 'TK3F6G8J2K',
    buyerName: 'Nguyễn Thị Lan',
    buyerEmail: 'lan.nguyen@vidu.vn',
    buyerPhone: '+84912345678',
    items: [{ ticketTypeName: 'Vé đơn', quantity: 2 }],
    totalAmount: 300_000,
    paidAmount: 300_000,
    status: OrderStatus.PAID,
    createdAt: '2026-12-21T09:12:00+07:00',
    paidAt: '2026-12-21T09:14:00+07:00',
    review: null,
  },
  {
    code: 'TK4N8Q2R6T',
    buyerName: 'Trần Văn Minh',
    buyerEmail: 'minh.tran@vidu.vn',
    buyerPhone: '+84987654321',
    items: [
      { ticketTypeName: 'Vé đôi', quantity: 1 },
      { ticketTypeName: 'Vé đơn', quantity: 1 },
    ],
    totalAmount: 400_000,
    paidAmount: null,
    status: OrderStatus.PENDING,
    createdAt: '2026-12-21T09:55:00+07:00',
    paidAt: null,
    review: null,
  },
  {
    code: 'TK9B5C3D7E',
    buyerName: 'Lê Hoàng Phúc',
    buyerEmail: 'phuc.le@vidu.vn',
    buyerPhone: '+84909123456',
    items: [{ ticketTypeName: 'Vé đơn', quantity: 2 }],
    totalAmount: 300_000,
    paidAmount: null,
    status: OrderStatus.REVIEW,
    createdAt: '2026-12-20T20:30:00+07:00',
    paidAt: null,
    review: { type: ReviewItemType.AMOUNT_MISMATCH, receivedAmount: 250_000 },
  },
];

/** Số Đơn của chip trạng thái; "Đã hoàn tay" bằng 0 (chip đếm 0). */
export const SAMPLE_ORDER_COUNTS: EventOrderCounts = {
  all: 128,
  [EventOrderFilter.PAID]: 96,
  [EventOrderFilter.PENDING]: 12,
  [EventOrderFilter.NEEDS_ACTION]: 3,
  [EventOrderFilter.EXPIRED]: 15,
  [EventOrderFilter.CANCELLED]: 2,
  [EventOrderFilter.REFUNDED]: 0,
};

export const SAMPLE_REVIEW_ITEMS: ReviewQueueItem[] = [
  {
    id: '019a3b2c-0011-7abc-8def-0123456789ab',
    type: ReviewItemType.AMOUNT_MISMATCH,
    receivedAmount: 250_000,
    createdAt: '2026-12-20T20:41:00+07:00',
    order: { code: 'TK9B5C3D7E', buyerName: 'Lê Hoàng Phúc', totalAmount: 300_000 },
    event: { id: EVENT_ID, name: EVENT_NAME },
  },
  {
    id: '019a3b2c-0012-7abc-8def-0123456789ab',
    type: ReviewItemType.DUPLICATE_PAYMENT,
    receivedAmount: 300_000,
    createdAt: '2026-12-21T08:05:00+07:00',
    order: { code: 'TK3F6G8J2K', buyerName: 'Nguyễn Thị Lan', totalAmount: 300_000 },
    event: { id: EVENT_ID, name: EVENT_NAME },
  },
  {
    id: '019a3b2c-0013-7abc-8def-0123456789ab',
    type: ReviewItemType.UNMATCHED,
    receivedAmount: 150_000,
    createdAt: '2026-12-21T09:30:00+07:00',
    order: null,
    event: null,
  },
];

/** 14 ngày doanh thu (8–21/12/2026), có ngày 0đ. */
export const SAMPLE_DAYS: DashboardDay[] = [
  0, 450_000, 1_200_000, 300_000, 0, 2_400_000, 3_150_000, 900_000, 600_000, 1_800_000, 0, 2_700_000, 4_200_000, 1_500_000,
].map((revenue, index) => ({
  date: `2026-12-${String(8 + index).padStart(2, '0')}`,
  revenue,
  paidOrders: Math.round(revenue / 300_000),
  ticketsSold: Math.round(revenue / 150_000),
}));

const QR_SIGNATURE = 'kQ3vY8mZ1pR6tW0xB4nC7sD2fG5hJ9aL3eU1iO8yT6r';

/** Ba Vé của Đơn mẫu (Vé đơn ×2, Vé đôi ×1): "Vé k/3". */
export const SAMPLE_TICKETS: BuyerTicket[] = [
  { id: '019a3b2c-0021-7abc-8def-0123456789ab', ticketTypeName: 'Vé đơn', shareToken: 'Zx8Qm2Lp5Rt7Vw1Yb4Nc6D' },
  { id: '019a3b2c-0022-7abc-8def-0123456789ab', ticketTypeName: 'Vé đơn', shareToken: 'Yw7Pn1Ko4Qs6Uv0Xa3Mb5C' },
  { id: '019a3b2c-0023-7abc-8def-0123456789ab', ticketTypeName: 'Vé đôi', shareToken: 'Xv6Om0Jn3Pr5Tu9Wz2La4B' },
].map(({ id, ticketTypeName, shareToken }, index, all) => ({
  id,
  seq: index + 1,
  count: all.length,
  ticketTypeName,
  holderName: 'Nguyễn Thị Lan',
  qr: `t1.${id}.${QR_SIGNATURE}`,
  shareToken,
}));

export const SAMPLE_TICKET = SAMPLE_TICKETS[0]!;

/** Đơn chờ thanh toán (Trang Đơn): tóm tắt Đơn, `payment-summary`. Hết hạn 15 phút sau `serverNow`. */
export const SAMPLE_ORDER: BuyerOrderView = {
  code: 'TK7H3K9M2P',
  buyerStatus: 'awaiting_payment',
  event: { slug: 'giai-pickleball-mua-thu', name: EVENT_NAME, startsAt: STARTS_AT, ended: false },
  items: [
    { ticketTypeId: '019a3b2c-0031-7abc-8def-0123456789ab', name: 'Vé đơn', unitPrice: 150_000, quantity: 2, amount: 300_000 },
    { ticketTypeId: '019a3b2c-0032-7abc-8def-0123456789ab', name: 'Vé đôi', unitPrice: 250_000, quantity: 1, amount: 250_000 },
  ],
  totalAmount: 550_000,
  buyer: { name: 'Nguyễn Thị Lan', phone: '+84912345678', email: 'lan.nguyen@vidu.vn', gender: 'female', age: 28 },
  accessToken: null,
  answers: [],
  refundPolicy: null,
  createdAt: '2026-12-21T10:00:00+07:00',
  expiresAt: '2026-12-21T10:15:00+07:00',
  serverNow: '2026-12-21T10:00:00+07:00',
  payment: {
    checkoutUrl: 'https://thanh-toan.vidu.vn/TK7H3K9M2P',
    linkError: null,
    recipient: { organizationName: 'CLB Pickleball Quận 3', accountName: 'CLB PICKLEBALL QUAN 3', bankName: 'Vietcombank' },
  },
  tickets: [],
  ticketsShown: false,
  organizer: { name: 'CLB Pickleball Quận 3', contactPhone: null, contactEmail: null },
  moneyReceived: false,
  refundPending: false,
  refundRecorded: false,
  cancelledByPlatform: false,
};

/** Cùng Đơn sau khi đã thanh toán, đang có Vé (màn Thành công). */
export const SAMPLE_PAID_ORDER: BuyerOrderView = {
  ...SAMPLE_ORDER,
  buyerStatus: 'paid',
  tickets: SAMPLE_TICKETS,
  moneyReceived: true,
};

/** Kết quả quét của bốn nút "Mở kết quả" (qua `scanView` như Màn quét). */
export const SCAN_RESULTS = {
  recent: { outcome: ScanOutcome.RECENT },
  valid: { outcome: ScanOutcome.OK, holderName: 'Nguyễn Thị Lan', seq: 1, count: 3, ticketTypeName: 'Vé đơn' },
  invalid: { outcome: ScanOutcome.INVALID, reason: ScanInvalidReason.CANCELLED },
  used: {
    outcome: ScanOutcome.ALREADY,
    checkedInAt: '2030-03-16T18:42:00+07:00',
    checkedBy: { kind: 'role', role: ScanCheckerRole.MEMBER },
  },
} as const satisfies Record<string, ScanResult>;

/** Một ô Hạng vé mẫu: phần tĩnh, trạng thái bán và số Vé chọn sẵn. */
export type SampleTierRow = {
  id: string;
  ticketType: Pick<PublicTicketType, 'name' | 'description' | 'price'>;
  tier: TierAvailability;
  quantity: number;
};

function tierRow(
  n: number,
  ticketType: SampleTierRow['ticketType'],
  tier: Omit<TierAvailability, 'ticketTypeId'>,
  quantity = 0,
): SampleTierRow {
  const id = `019a3b2c-00${40 + n}-7abc-8def-0123456789ab`;
  return { id, ticketType, tier: { ticketTypeId: id, ...tier }, quantity };
}

/** Giới hạn Vé/Đơn của Sự kiện mẫu: trần "+" của stepper ô Hạng vé. */
export const SAMPLE_MAX_TICKETS_PER_ORDER = 4;

/** `ticket-tier-row`: đang bán, chưa chọn ("Còn N vé"), đang chọn (viền 2px) và sắp hết (còn ≤ 10 vé, chữ đậm). */
export const SAMPLE_TIER_ROWS_ON_SALE = {
  idle: tierRow(
    1,
    { name: 'Vé đơn', description: 'Một người chơi, gồm nước uống.', price: 150_000 },
    { status: TierSaleStatus.ON_SALE, remaining: 48, saleStartsAt: null },
  ),
  selected: tierRow(
    2,
    { name: 'Vé đôi', description: null, price: 250_000 },
    { status: TierSaleStatus.ON_SALE, remaining: 30, saleStartsAt: null },
    2,
  ),
  lowStock: tierRow(
    3,
    { name: 'Vé sân trung tâm', description: null, price: 400_000 },
    { status: TierSaleStatus.ON_SALE, remaining: 5, saleStartsAt: null },
  ),
};

/** `ticket-tier-row-unavailable`: Hết vé (giá gạch), Chưa mở bán (hai dòng, giá không gạch), Đã đóng bán. */
export const SAMPLE_TIER_ROWS_UNAVAILABLE = {
  soldOut: tierRow(
    4,
    { name: 'Vé sớm', description: null, price: 120_000 },
    { status: TierSaleStatus.SOLD_OUT, remaining: 0, saleStartsAt: null },
  ),
  notStarted: tierRow(
    5,
    { name: 'Vé nhóm 4 người', description: 'Bốn người chơi cùng đội.', price: 500_000 },
    { status: TierSaleStatus.NOT_STARTED, remaining: 20, saleStartsAt: '2030-03-01T08:00:00+07:00' },
  ),
  closed: tierRow(
    6,
    { name: 'Vé tại cổng', description: null, price: 200_000 },
    { status: TierSaleStatus.CLOSED, remaining: 12, saleStartsAt: null },
  ),
};

/** Số check-in mẫu của `checkin-progress`: tổng 87/170, ba Hạng vé (một Hạng vé chưa ai check-in). */
export const SAMPLE_CHECKIN_PROGRESS: {
  checkedInCount: number;
  validTicketCount: number;
  ticketTypes: CheckinTicketTypeProgress[];
} = {
  checkedInCount: 87,
  validTicketCount: 170,
  ticketTypes: [
    { ticketTypeId: '019a3b2c-0051-7abc-8def-0123456789ab', name: 'Vé đơn', checkedInCount: 60, validTicketCount: 110 },
    { ticketTypeId: '019a3b2c-0052-7abc-8def-0123456789ab', name: 'Vé đôi', checkedInCount: 27, validTicketCount: 56 },
    {
      ticketTypeId: '019a3b2c-0053-7abc-8def-0123456789ab',
      name: 'Vé sân trung tâm',
      checkedInCount: 0,
      validTicketCount: 4,
    },
  ],
};

/** Năm chữ mẫu của `tag` (mỗi màu pastel một chữ), như dải loại sự kiện của Landing. */
export const SAMPLE_TAGS = [
  '🏓 Giải pickleball',
  '🎻 Hòa nhạc thính phòng',
  '📚 CLB đọc sách',
  '🧗 Leo núi cuối tuần',
  '🎨 Lớp vẽ màu nước',
] as const;
