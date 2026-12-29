import {
  answerIssues,
  BUYER_AGE_MAX,
  BUYER_AGE_MIN,
  BUYER_NAME_MAX,
  BuyerEmail,
  buyerGenderChoiceSchema,
  BuyerPhone,
  ErrorCode,
  FormQuestionKind,
  localBuyerPhone,
  NotOnSaleReason,
  ORDER_ANSWER_TEXT_MAX,
  OrderRateLimitedDetails,
  type AnswerIssueReason,
  type BuyerGenderChoice,
  type CheckoutForm,
  type CreateOrderRequest,
  type FormQuestion,
  type NotOnSaleDetails,
  type TicketSelectionItem,
} from '@tickee/contracts';

import { ApiError } from '@/lib/api/errors';

/*
 * Form mua của Checkout (Story 3.2): hàm thuần, không React. Kiểm bằng chính schema của contracts (`BuyerPhone`,
 * `answerIssues`) như API, chỉ thêm câu báo tiếng Việt tại từng trường. Dữ liệu form chỉ sống trong state của trang,
 * không bao giờ trong localStorage hay cookie.
 */

/**
 * Giá trị các ô: họ tên, SĐT, email, tuổi (như Người mua gõ), giới tính (`''` = chưa chọn), câu trả lời theo id câu hỏi
 * (câu chọn: id phương án).
 */
export type CheckoutValues = {
  name: string;
  phone: string;
  email: string;
  gender: BuyerGenderChoice | '';
  age: string;
  answers: Record<string, string>;
};

/** Các ô thông tin Người mua, theo thứ tự trên màn hình. */
export const BUYER_FIELDS = ['name', 'phone', 'email', 'gender', 'age'] as const;
export type BuyerField = (typeof BUYER_FIELDS)[number];
export const isBuyerField = (key: string): key is BuyerField => (BUYER_FIELDS as readonly string[]).includes(key);

/** Khóa trường: một ô của `BUYER_FIELDS`, hoặc id câu hỏi. */
export type FieldKey = string;
export type FieldErrors = Partial<Record<FieldKey, string>>;

/**
 * Tự điền từ api: không đăng nhập thì mọi ô trống; đang đăng nhập thì email tài khoản và họ tên, SĐT (hiện dạng
 * `0912345678`), giới tính, tuổi của Đơn gần nhất. Chưa trả lời câu nào.
 */
export function initialValues(form: CheckoutForm): CheckoutValues {
  return {
    name: form.buyer.name,
    phone: form.buyer.phone ? localBuyerPhone(form.buyer.phone) : '',
    email: form.buyer.email,
    // Api hiện luôn trả `gender: null`; phòng khi trả giá trị cũ "Khác" (lựa chọn đã bỏ 29/12/2026): để trống.
    gender: buyerGenderChoiceSchema.safeParse(form.buyer.gender).data ?? '',
    age: form.buyer.age === null ? '' : String(form.buyer.age),
    answers: {},
  };
}

/** Thứ tự trường trên màn hình: Họ tên, SĐT, Email, Giới tính, Tuổi, rồi câu hỏi theo thứ tự. */
export const fieldOrder = (questions: readonly Pick<FormQuestion, 'id'>[]): FieldKey[] => [
  ...BUYER_FIELDS,
  ...questions.map((q) => q.id),
];

function nameError(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === '') return 'Nhập họ tên của bạn.';
  if (trimmed.length > BUYER_NAME_MAX) return `Họ tên tối đa ${BUYER_NAME_MAX} ký tự.`;
  return undefined;
}

function phoneError(phone: string): string | undefined {
  if (phone.trim() === '') return 'Nhập số điện thoại.';
  return BuyerPhone.safeParse(phone).success ? undefined : 'Số điện thoại chưa đúng (vd. 0912 345 678).';
}

function emailError(email: string): string | undefined {
  if (email.trim() === '') return 'Nhập email để nhận Vé.';
  return BuyerEmail.safeParse(email).success ? undefined : 'Email chưa đúng (vd. ten@example.com).';
}

function genderError(gender: string): string | undefined {
  return buyerGenderChoiceSchema.safeParse(gender).success ? undefined : 'Chọn giới tính.';
}

/** Tuổi Người mua gõ → số nguyên trong khoảng cho phép, không hợp lệ → `null`. */
export function parseAge(age: string): number | null {
  const trimmed = age.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= BUYER_AGE_MIN && value <= BUYER_AGE_MAX ? value : null;
}

function ageError(age: string): string | undefined {
  if (age.trim() === '') return 'Nhập tuổi của bạn.';
  return parseAge(age) === null ? `Tuổi là số từ ${BUYER_AGE_MIN} đến ${BUYER_AGE_MAX}.` : undefined;
}

function answerError(kind: FormQuestion['kind'], reason: AnswerIssueReason): string {
  if (reason === 'too_long') return `Tối đa ${ORDER_ANSWER_TEXT_MAX.toLocaleString('vi-VN')} ký tự.`;
  return kind === FormQuestionKind.CHOICE ? 'Chọn một phương án.' : 'Câu này bắt buộc.';
}

/** Lỗi của mọi trường (theo `fieldOrder`); hợp lệ → `{}`. */
export function fieldErrors(values: CheckoutValues, questions: readonly FormQuestion[]): FieldErrors {
  const errors: FieldErrors = {};
  const name = nameError(values.name);
  if (name) errors.name = name;
  const phone = phoneError(values.phone);
  if (phone) errors.phone = phone;
  const email = emailError(values.email);
  if (email) errors.email = email;
  const gender = genderError(values.gender);
  if (gender) errors.gender = gender;
  const age = ageError(values.age);
  if (age) errors.age = age;
  const kindOf = new Map(questions.map((q) => [q.id, q.kind]));
  for (const issue of answerIssues(questions, values.answers)) {
    errors[issue.questionId] = answerError(kindOf.get(issue.questionId) ?? FormQuestionKind.TEXT, issue.reason);
  }
  return errors;
}

/** Trường lỗi đầu tiên theo thứ tự trên màn hình; không có → `null`. */
export function firstErrorField(errors: FieldErrors, questions: readonly Pick<FormQuestion, 'id'>[]): FieldKey | null {
  return fieldOrder(questions).find((key) => errors[key]) ?? null;
}

export const hasFieldErrors = (errors: FieldErrors): boolean => Object.values(errors).some(Boolean);

/**
 * Body của `POST /v1/events/:slug/orders`. Câu trả lời bỏ trống không gửi. Người gọi đã kiểm bằng `fieldErrors` (giới
 * tính đã chọn, tuổi hợp lệ).
 */
export function orderRequest(
  values: CheckoutValues,
  items: readonly TicketSelectionItem[],
  funnelId: string | null,
): CreateOrderRequest {
  const answers = Object.fromEntries(Object.entries(values.answers).filter(([, value]) => value.trim() !== ''));
  return {
    items: [...items],
    buyer: {
      name: values.name,
      phone: values.phone,
      email: values.email,
      gender: buyerGenderChoiceSchema.parse(values.gender),
      age: parseAge(values.age) ?? 0,
    },
    answers,
    funnelId,
  };
}

/**
 * `400 VALIDATION_FAILED` của API → lỗi tại trường (câu báo theo giá trị hiện tại, dự phòng câu chung). `unmatched`: có
 * lỗi không gắn được vào trường nào trên màn hình (vd. `items`, hay câu hỏi BTC vừa thêm).
 */
export function serverFieldErrors(
  error: ApiError,
  values: CheckoutValues,
  questions: readonly FormQuestion[],
): { errors: FieldErrors; unmatched: string[] } {
  const issues = (error.details as { issues?: { path?: unknown }[] } | null)?.issues;
  const local = fieldErrors(values, questions);
  const known = new Set(questions.map((q) => q.id));
  const errors: FieldErrors = {};
  const unmatched: string[] = [];
  for (const issue of Array.isArray(issues) ? issues : []) {
    const path = String(issue.path ?? '');
    const [head, rest] = [path.split('.')[0], path.split('.').slice(1).join('.')];
    let key: FieldKey | null = null;
    if (head === 'buyer' && isBuyerField(rest)) key = rest;
    else if (head === 'answers' && known.has(rest)) key = rest;
    if (key === null) {
      unmatched.push(path);
      continue;
    }
    errors[key] = local[key] ?? (isBuyerField(key) ? 'Kiểm tra lại ô này.' : 'Kiểm tra lại câu trả lời này.');
  }
  return { errors, unmatched };
}

type TierNames = readonly { id: string; name: string }[];

const tierName = (ticketTypes: TierNames, id: string | undefined): string =>
  ticketTypes.find((t) => t.id === id)?.name ?? 'này';

/** Câu báo (toast) khi gửi Đơn mà Sự kiện hoặc Hạng vé không bán. */
export function notOnSaleMessage(details: NotOnSaleDetails | null, ticketTypes: TierNames): string {
  switch (details?.reason) {
    case NotOnSaleReason.CANCELLED:
      return 'Sự kiện đã hủy.';
    case NotOnSaleReason.LOCKED:
      return 'Sự kiện tạm thời không nhận Đơn.';
    case NotOnSaleReason.ENDED:
      return 'Sự kiện đã kết thúc.';
    case NotOnSaleReason.HIDDEN:
      return 'Sự kiện tạm dừng nhận Đơn.';
    case NotOnSaleReason.PAUSED:
      return `Hạng vé ${tierName(ticketTypes, details.ticketTypeId)} đang tạm ngừng bán. Bạn chọn lại nhé.`;
    case NotOnSaleReason.NOT_STARTED:
      return `Hạng vé ${tierName(ticketTypes, details.ticketTypeId)} chưa mở bán. Bạn chọn lại nhé.`;
    case NotOnSaleReason.CLOSED:
      return `Hạng vé ${tierName(ticketTypes, details.ticketTypeId)} đã đóng bán. Bạn chọn lại nhé.`;
    default:
      return 'Sự kiện hiện không nhận Đơn.';
  }
}

/** Câu báo khi gửi Đơn quá nhanh: số phút chờ, làm tròn lên, tối thiểu 1. */
export function rateLimitedMessage(error: ApiError): string {
  const parsed = OrderRateLimitedDetails.safeParse(error.details);
  const minutes = Math.max(1, Math.ceil((parsed.success ? parsed.data.retryAfterSeconds : 600) / 60));
  return `Bạn gửi Đơn quá nhanh. Thử lại sau ${minutes} phút.`;
}

/** Lỗi mạng (không có phản hồi) hoặc lỗi máy chủ (5xx): gửi lại cùng khóa được. */
export const isRetryableSubmitError = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.status === null || error.status >= 500 || error.code === ErrorCode.SERVICE_UNAVAILABLE);

export const SUBMIT_NETWORK_ERROR = 'Chưa gửi được Đơn. Kiểm tra kết nối rồi thử lại.';
