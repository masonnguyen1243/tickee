import { formatEventTimeRange, formatVnd, formatVnDateTime } from '@tickee/contracts';
import { escapeHtml, type EmailInlineImage, type EmailMessage } from '../../platform/email/index.js';

/*
 * Mẫu email cho Người mua (tiếng Việt): email Vé (mỗi Vé một thẻ với ảnh Mã QR vé nhúng trong thư, không có link nào) và email báo tiền về muộn mà Hạng vé đã hết
 * (`orphan` `sold_out`) của Story 3.8; email báo Sự kiện đổi giờ hoặc địa điểm của Story 3.10; email báo BTC đã hủy Đơn
 * (`order_rejected`) của Story 4.4; email báo Sự kiện đã hủy (`event_cancelled`) của Story 7.1. Bản text và bản HTML; mọi
 * chuỗi đưa vào HTML qua `escapeHtml`. Mã QR vé và link chứa token chỉ nằm trong nội dung email, không bao
 * giờ vào log.
 */

const BODY_STYLE =
  "margin:0;padding:24px;background:#F7F3F2;font-family:'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1C1917";
const CARD_STYLE = 'max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;padding:24px';
const P_STYLE = 'margin:0 0 16px;font-size:15px;line-height:1.5';
const MUTED_STYLE = 'margin:0 0 16px;font-size:13px;line-height:1.45;color:#5C5552';

function page(content: string): string {
  return `<!doctype html>
<html lang="vi">
  <body style="${BODY_STYLE}">
    <div style="${CARD_STYLE}">
      <p style="margin:0 0 8px;font-size:17px;font-weight:700">tickee</p>
${content}
    </div>
  </body>
</html>`;
}

/** Một Vé trong email Vé: "Vé k/N", Hạng vé và ảnh PNG của Mã QR vé (nhúng trong thư). */
export interface TicketEmailLine {
  seq: number;
  count: number;
  ticketTypeName: string;
  /** Ảnh PNG của Mã QR vé. */
  qrPng: Buffer;
}

/** `cid` của ảnh Mã QR vé thứ `seq` trong email Vé. */
export const ticketQrCid = (seq: number): string => `ve-${seq}@tickee`;

export interface TicketsEmailInput {
  eventName: string;
  startsAt: Date;
  venue: string | null;
  orderCode: string;
  /** Họ tên Người mua đã chụp trên Đơn. */
  buyerName: string;
  tickets: readonly TicketEmailLine[];
}

/** Câu hướng dẫn của email Vé. */
export const TICKETS_EMAIL_HOW_TO = 'Đưa Mã QR vé cho nhân viên soát vé ở cổng. Mỗi mã dùng cho một lượt vào.';
/** Lời dặn cuối email Vé. */
export const TICKETS_EMAIL_KEEP = 'Hãy giữ email này: Mã QR vé chỉ có ở đây. Đừng chuyển tiếp email cho người bạn không muốn trao Vé.';

/** Nền tối của khối Sự kiện và nhãn Vé (màu `stage` của Tickee), coral của thương hiệu. */
const STAGE = '#1C1416';
const CORAL = '#FF4D6A';
const INK = '#1C1917';
const MUTED = '#5C5552';
const LINE = '#EFE8E7';
const FONT = "'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";

/** Một dòng "nhãn — giá trị" trong khối Sự kiện (bảng: bố cục an toàn với mọi ứng dụng email). */
const stageRow = (label: string, value: string): string =>
  `              <tr><td style="padding:6px 0;font-size:13px;color:#C9BDBF;vertical-align:top;width:92px">${escapeHtml(label)}</td><td style="padding:6px 0;font-size:15px;font-weight:600;color:#FFF7F8;vertical-align:top">${escapeHtml(value)}</td></tr>`;

/** Một Vé: nhãn "VÉ k/N", Hạng vé, Mã QR vé trên nền trắng, rồi mã Đơn. */
function ticketBlock(t: TicketEmailLine, orderCode: string): string {
  const position = `Vé ${t.seq}/${t.count}`;
  return `        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border:1px solid ${LINE};border-radius:16px;border-collapse:separate;background:#FFFFFF">
          <tr>
            <td style="padding:20px 20px 0;text-align:center">
              <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${STAGE};color:#FFF7F8;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase">${escapeHtml(position)}</span>
              <p style="margin:10px 0 0;font-size:18px;line-height:1.3;font-weight:700;color:${INK}">${escapeHtml(t.ticketTypeName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 20px;text-align:center">
              <img src="cid:${ticketQrCid(t.seq)}" width="240" height="240" alt="Mã QR của ${escapeHtml(`${position} · ${t.ticketTypeName}`)}" style="display:block;margin:0 auto;width:240px;max-width:100%;height:auto;background:#FFFFFF;border-radius:8px">
            </td>
          </tr>
          <tr>
            <td style="padding:12px 20px 16px;border-top:1px dashed ${LINE};text-align:center;font-size:12px;color:${MUTED}">
              Mã Đơn <span style="font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:13px;font-weight:700;color:${INK};letter-spacing:0.04em">${escapeHtml(orderCode)}</span>
            </td>
          </tr>
        </table>`;
}

/**
 * Email Vé gửi tới email Người mua đã chụp trên Đơn. Người mua chỉ xem Mã QR vé trong email này: không có link nào (link
 * chia sẻ Vé, Trang Đơn). Bố cục: tên thương hiệu, lời chào, khối Sự kiện nền tối (tên, thời gian giờ Việt
 * Nam, địa điểm nếu có, họ tên Người mua), mỗi Vé một thẻ ("Vé k/N", Hạng vé, ảnh Mã QR vé nhúng trong thư, mã Đơn), rồi
 * hướng dẫn. Bản text không hiện được ảnh: nêu thông tin Vé và nhắc mở email ở dạng có hình.
 */
export function buildTicketsEmail(input: TicketsEmailInput): Omit<EmailMessage, 'to'> {
  const { eventName, startsAt, venue, orderCode, buyerName, tickets } = input;
  const inlineImages: EmailInlineImage[] = tickets.map((t) => ({
    cid: ticketQrCid(t.seq),
    filename: `ve-${t.seq}.png`,
    contentType: 'image/png',
    content: t.qrPng,
  }));
  const time = `${formatVnDateTime(startsAt)} (giờ Việt Nam)`;
  const label = (t: TicketEmailLine) => `Vé ${t.seq}/${t.count} · ${t.ticketTypeName}`;
  const details = [
    `Thời gian: ${time}`,
    ...(venue ? [`Địa điểm: ${venue}`] : []),
    `Người mua: ${buyerName}`,
    `Mã Đơn: ${orderCode}`,
  ];
  const yours = tickets.length === 1 ? 'Vé của bạn' : `${tickets.length} Vé của bạn`;

  return {
    subject: `Vé của bạn · ${eventName}`,
    text: [
      `Vé của bạn cho ${eventName} đã sẵn sàng.`,
      '',
      ...details,
      '',
      ...tickets.map(label),
      '',
      'Mã QR vé là hình ảnh trong email này: hãy mở email ở dạng có hình (HTML) để thấy mã.',
      TICKETS_EMAIL_HOW_TO,
      TICKETS_EMAIL_KEEP,
    ].join('\n'),
    inlineImages,
    html: `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light only">
  </head>
  <body style="margin:0;padding:24px 12px;background:#F7F3F2;font-family:${FONT};color:${INK}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto">
      <tr>
        <td style="padding:0 4px 16px;font-size:18px;font-weight:800;letter-spacing:-0.01em;color:${INK}">
          <span style="display:inline-block;width:10px;height:10px;margin-right:8px;background:${CORAL};transform:rotate(45deg);border-radius:2px"></span>tickee
        </td>
      </tr>
      <tr>
        <td style="padding:0 4px 16px">
          <p style="margin:0 0 4px;font-size:24px;line-height:1.25;font-weight:800;color:${INK}">Vé của bạn đã sẵn sàng</p>
          <p style="margin:0;font-size:15px;line-height:1.5;color:${MUTED}">Chào ${escapeHtml(buyerName)}, đây là ${yours} cho Sự kiện dưới đây.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${STAGE};border-radius:16px;border-collapse:separate">
            <tr>
              <td style="padding:20px">
                <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${CORAL}">Sự kiện</p>
                <p style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:800;color:#FFF7F8">${escapeHtml(eventName)}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #2A2023">
${[stageRow('Thời gian', time), ...(venue ? [stageRow('Địa điểm', venue)] : []), stageRow('Người mua', buyerName)].join('\n')}
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td>
${tickets.map((t) => ticketBlock(t, orderCode)).join('\n')}
        </td>
      </tr>
      <tr>
        <td style="padding:4px 4px 0">
          <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:${INK}">${escapeHtml(TICKETS_EMAIL_HOW_TO)}</p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(TICKETS_EMAIL_KEEP)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}

/** Kênh liên hệ BTC (tên BTC, SĐT và email liên hệ đã nhập khi tạo BTC). */
export interface OrganizerContactLine {
  name: string;
  contactPhone: string | null;
  contactEmail: string | null;
}

/** Các dòng kênh liên hệ BTC: tên, rồi SĐT và email nếu BTC đã nhập. */
function organizerContactLines(organizer: OrganizerContactLine): string[] {
  return [
    `Liên hệ BTC: ${organizer.name}`,
    ...(organizer.contactPhone ? [`SĐT: ${organizer.contactPhone}`] : []),
    ...(organizer.contactEmail ? [`Email: ${organizer.contactEmail}`] : []),
  ];
}

export interface OrphanSoldOutEmailInput {
  eventName: string;
  orderCode: string;
  organizer: OrganizerContactLine;
}

/** Câu báo chính của email `orphan_sold_out`. */
export const ORPHAN_SOLD_OUT_MESSAGE = 'BTC đã nhận tiền nhưng Hạng vé đã hết, BTC sẽ liên hệ hoàn tiền.';

/**
 * Email báo Người mua khi tiền về muộn cho Đơn đã hết hạn mà Hạng vé đã hết (mục Cần xử lý `orphan` `sold_out`): câu báo
 * hoàn tiền, tên Sự kiện, mã Đơn và kênh liên hệ BTC.
 */
export function buildOrphanSoldOutEmail({ eventName, orderCode, organizer }: OrphanSoldOutEmailInput): Omit<
  EmailMessage,
  'to'
> {
  const contact = organizerContactLines(organizer);
  const details = [`Sự kiện: ${eventName}`, `Mã Đơn: ${orderCode}`];
  return {
    subject: `Đơn ${orderCode}: BTC sẽ liên hệ hoàn tiền`,
    text: [ORPHAN_SOLD_OUT_MESSAGE, '', ...details, '', ...contact].join('\n'),
    html: page(`      <p style="${P_STYLE}">${escapeHtml(ORPHAN_SOLD_OUT_MESSAGE)}</p>
      <p style="${P_STYLE}">${details.map(escapeHtml).join('<br>')}</p>
      <p style="${P_STYLE}">${contact.map(escapeHtml).join('<br>')}</p>`),
  };
}

export interface OrderRejectedEmailInput {
  eventName: string;
  orderCode: string;
  organizer: OrganizerContactLine;
  /** Trang Đơn của web (`{WEB_ORIGIN}/orders/:code`, cần đăng nhập). */
  orderLink: string;
}

/** Câu báo chính của email `order_rejected`. */
export const ORDER_REJECTED_MESSAGE = 'BTC đã hủy Đơn này. Liên hệ BTC để được hoàn tiền nếu bạn đã chuyển.';

/**
 * Email báo Người mua khi BTC "Từ chối" khoản tiền của Đơn trên mục Cần xử lý (Story 4.4, Đơn `cancelled` `rejected`):
 * câu báo hủy kèm liên hệ hoàn tiền, tên Sự kiện, mã Đơn, kênh liên hệ BTC và link Trang Đơn.
 */
export function buildOrderRejectedEmail({ eventName, orderCode, organizer, orderLink }: OrderRejectedEmailInput): Omit<
  EmailMessage,
  'to'
> {
  const contact = organizerContactLines(organizer);
  const details = [`Sự kiện: ${eventName}`, `Mã Đơn: ${orderCode}`];
  return {
    subject: `Đơn ${orderCode} đã bị BTC hủy`,
    text: [ORDER_REJECTED_MESSAGE, '', ...details, '', ...contact, '', `Xem Đơn của bạn: ${orderLink}`].join('\n'),
    html: page(`      <p style="${P_STYLE}">${escapeHtml(ORDER_REJECTED_MESSAGE)}</p>
      <p style="${P_STYLE}">${details.map(escapeHtml).join('<br>')}</p>
      <p style="${P_STYLE}">${contact.map(escapeHtml).join('<br>')}</p>
      <p style="${MUTED_STYLE}">Xem Đơn của bạn: <a href="${escapeHtml(orderLink)}" style="color:#1C1917">${escapeHtml(orderLink)}</a></p>`),
  };
}

export interface EventCancelledEmailInput {
  eventName: string;
  orderCode: string;
  organizer: OrganizerContactLine;
  /** Số tiền đã trả ghi trên Đơn (`paid_amount`); `null` hoặc 0 thì không có dòng số tiền. */
  paidAmount: number | null;
  /** Đơn từng có Vé (có `paid_at`, gồm Đơn 0đ, hoặc có dòng `tickets`). */
  hadTickets: boolean;
  /** Đơn có tiền về (`paid_amount` > 0, hoặc có mục Cần xử lý). */
  moneyReceived: boolean;
  /** Đơn còn dòng trong danh sách hoàn tiền lúc gửi (Story 7.2, `refundStateOf`). */
  refundPending: boolean;
  /** BTC đã ghi nhận hoàn thật cho Đơn lúc gửi (Đơn `refunded`, hoặc mục đã "Đã hoàn tay"; "Bỏ qua" không tính). */
  refundRecorded: boolean;
  /**
   * Quản trị Tingee đã hủy Sự kiện (Story 7.5, `events.cancelled_by_platform`): biến thể Tingee. Vắng hoặc `false` → email
   * của Sự kiện do BTC hủy, giữ nguyên từng chữ của Story 7.1.
   */
  cancelledByPlatform?: boolean;
  /** Kênh hỗ trợ của Tingee (`TINGEE_SUPPORT_CONTACT`, đã `trim`); chỉ dùng ở biến thể Tingee. Vắng → "liên hệ Tingee.". */
  tingeeSupportContact?: string;
}

/** Câu báo chính của email `event_cancelled`. */
export const EVENT_CANCELLED_MESSAGE = 'Sự kiện đã hủy.';
/** Dòng báo Vé của Đơn từng có Vé. */
export const EVENT_CANCELLED_TICKETS_VOID = 'Vé của Đơn này không còn hiệu lực.';
/** Dòng hoàn tiền của Đơn có tiền về mà BTC chưa đánh dấu hoàn hết. */
export const EVENT_CANCELLED_REFUND = 'BTC sẽ liên hệ hoàn tiền.';
/** Dòng hoàn tiền của Đơn có tiền về, hết khoản phải hoàn và BTC đã ghi nhận hoàn thật (Story 7.2). */
export const EVENT_CANCELLED_REFUNDED = 'BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.';
/** Dòng của Đơn có tiền về, hết khoản phải hoàn mà chỉ vì "Bỏ qua" (Story 7.2, quyết định sau review). */
export const EVENT_CANCELLED_REFUND_QUESTION = 'Có thắc mắc về khoản đã trả, liên hệ BTC.';

/** Câu mở của email `event_cancelled` khi Quản trị Tingee hủy Sự kiện (Story 7.5). */
export const EVENT_CANCELLED_BY_TINGEE_MESSAGE = 'Tingee đã hủy Sự kiện này.';

/**
 * Hướng dẫn đòi lại tiền ở biến thể Tingee (Story 7.5, thay "BTC sẽ liên hệ hoàn tiền." khi còn khoản phải hoàn): liên hệ
 * BTC qua khối liên hệ cuối email, BTC không phản hồi thì liên hệ Tingee, kèm `TINGEE_SUPPORT_CONTACT` khi có.
 */
export function tingeeRefundGuidance(tingeeSupportContact?: string): string {
  const tingee = tingeeSupportContact ? `liên hệ Tingee: ${tingeeSupportContact}.` : 'liên hệ Tingee.';
  return `Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì ${tingee}`;
}

/**
 * Câu hoàn tiền của Đơn có tiền về: còn khoản phải hoàn → hứa hoàn (biến thể Tingee: hướng dẫn liên hệ BTC rồi Tingee);
 * hết mà đã hoàn thật → đã ghi nhận; còn lại → hỏi BTC.
 */
function refundNote(
  input: Pick<EventCancelledEmailInput, 'refundPending' | 'refundRecorded' | 'cancelledByPlatform' | 'tingeeSupportContact'>,
): string {
  if (input.refundPending) {
    return input.cancelledByPlatform ? tingeeRefundGuidance(input.tingeeSupportContact) : EVENT_CANCELLED_REFUND;
  }
  return input.refundRecorded ? EVENT_CANCELLED_REFUNDED : EVENT_CANCELLED_REFUND_QUESTION;
}

/**
 * Email báo Người mua khi Sự kiện bị hủy (Story 7.1, Đơn `cancel_reason` `event_cancelled`): "Sự kiện đã hủy.", tên Sự
 * kiện, mã Đơn và kênh liên hệ BTC, rồi theo Đơn:
 * - `paid_amount` > 0: thêm số tiền đã trả và "BTC sẽ liên hệ hoàn tiền.";
 * - có tiền về mà không có `paid_amount` (Đơn `review`, tiền về sau khi hủy): chỉ thêm "BTC sẽ liên hệ hoàn tiền.";
 * - từng có Vé (kể cả Đơn 0đ): "Vé của Đơn này không còn hiệu lực." (Đơn 0đ chỉ có dòng này).
 * Có tiền về mà Đơn không còn dòng hoàn tiền lúc gửi (Story 7.2, email gửi muộn hay retry SMTP sau khi BTC đã xử lý):
 * đã hoàn thật → "BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC."; chỉ "Bỏ qua" → "Có thắc
 * mắc về khoản đã trả, liên hệ BTC.". Không có link Vé hay Mã QR vé.
 * Biến thể Tingee (Story 7.5, `cancelledByPlatform`): tiêu đề và câu mở nói Tingee đã hủy ("Tingee đã hủy Sự kiện này."),
 * còn khoản phải hoàn thì hướng dẫn liên hệ BTC rồi Tingee (`tingeeRefundGuidance`); các dòng khác và khối liên hệ BTC
 * như trên.
 */
export function buildEventCancelledEmail(input: EventCancelledEmailInput): Omit<EmailMessage, 'to'> {
  const { eventName, orderCode, organizer, paidAmount, hadTickets, moneyReceived, cancelledByPlatform } = input;
  const message = cancelledByPlatform ? EVENT_CANCELLED_BY_TINGEE_MESSAGE : EVENT_CANCELLED_MESSAGE;
  const details = [
    `Sự kiện: ${eventName}`,
    `Mã Đơn: ${orderCode}`,
    ...(paidAmount !== null && paidAmount > 0 ? [`Số tiền đã trả: ${formatVnd(paidAmount)}`] : []),
  ];
  const notes = [
    ...(hadTickets ? [EVENT_CANCELLED_TICKETS_VOID] : []),
    ...(moneyReceived ? [refundNote(input)] : []),
  ];
  const contact = organizerContactLines(organizer);
  return {
    subject: `${cancelledByPlatform ? 'Tingee đã hủy Sự kiện' : 'Sự kiện đã hủy'} · ${eventName}`,
    text: [message, '', ...details, '', ...notes, '', ...contact].join('\n'),
    html: page(`      <p style="${P_STYLE}">${escapeHtml(message)}</p>
      <p style="${P_STYLE}">${details.map(escapeHtml).join('<br>')}</p>
      <p style="${P_STYLE}">${notes.map(escapeHtml).join('<br>')}</p>
      <p style="${P_STYLE}">${contact.map(escapeHtml).join('<br>')}</p>`),
  };
}

export interface EventChangeEmailInput {
  eventName: string;
  /** Giờ và địa điểm hiện tại của Sự kiện lúc gửi (không phải giá trị cũ). */
  startsAt: Date;
  endsAt: Date;
  venue: string | null;
  organizer: OrganizerContactLine;
}

/** Dòng báo Vé không đổi của email đổi giờ/địa điểm. */
export const EVENT_CHANGE_TICKETS_VALID = 'Vé của bạn vẫn dùng được, không cần làm gì thêm.';
/** Sự kiện chưa có địa điểm (`venue` trống). */
export const VENUE_NOT_ANNOUNCED = 'BTC chưa công bố địa điểm';

/**
 * Email báo Người mua khi Sự kiện đổi giờ hoặc địa điểm (Story 3.10, mẫu A của Mason: chỉ thông tin mới, không "trước →
 * sau"), theo thứ tự: BTC vừa cập nhật; thời gian hiện tại (khoảng giờ, giờ Việt Nam); địa điểm hiện tại (trống → "BTC
 * chưa công bố địa điểm"); Vé vẫn dùng được; kênh liên hệ BTC. Không có link nào.
 */
export function buildEventChangeEmail(input: EventChangeEmailInput): Omit<EmailMessage, 'to'> {
  const { eventName, startsAt, endsAt, venue, organizer } = input;
  const intro = `BTC ${organizer.name} vừa cập nhật thời gian hoặc địa điểm của ${eventName}.`;
  const details = [
    `Thời gian: ${formatEventTimeRange(startsAt.toISOString(), endsAt.toISOString())} (giờ Việt Nam)`,
    `Địa điểm: ${venue ?? VENUE_NOT_ANNOUNCED}`,
  ];
  const contact = organizerContactLines(organizer);
  return {
    subject: `Sự kiện đổi giờ hoặc địa điểm · ${eventName}`,
    text: [intro, '', ...details, '', EVENT_CHANGE_TICKETS_VALID, '', ...contact].join('\n'),
    html: page(`      <p style="${P_STYLE}">BTC ${escapeHtml(organizer.name)} vừa cập nhật thời gian hoặc địa điểm của <strong>${escapeHtml(eventName)}</strong>.</p>
      <p style="${P_STYLE}">${details.map(escapeHtml).join('<br>')}</p>
      <p style="${P_STYLE}">${escapeHtml(EVENT_CHANGE_TICKETS_VALID)}</p>
      <p style="${MUTED_STYLE}">${contact.map(escapeHtml).join('<br>')}</p>`),
  };
}
