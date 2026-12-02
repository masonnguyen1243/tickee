// Mô-đun `tingee`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
export { TingeeModule, type TingeeConfig } from './tingee.module.js';
export {
  PAYMENT_LINK_LATENCY_WINDOW_MS,
  PaymentLinkLatencyMonitor,
  type PaymentLinkLatencyAlertSettings,
  type PaymentLinkLatencyStats,
} from './link-latency-alert.js';
export {
  CreateLinkError,
  HttpTingeeClient,
  TINGEE_ACCOUNT_PAGE_SIZE,
  TINGEE_ACCOUNTS_PATH,
  TINGEE_CLIENT,
  TINGEE_CREATE_LINK_PATH,
  TINGEE_GET_ORDER_PATH,
  TINGEE_ORDER_STATUS_TIMEOUT_MS,
  TINGEE_PAYMENT_LINK_TIMEOUT_MS,
  TINGEE_REQUEST_DURATION_METRIC,
  TINGEE_SERVICE_STATUS_TIMEOUT_MS,
  TINGEE_TIMEOUT_MS,
  TINGEE_TOKEN_BALANCE_PATH,
  TINGEE_TOKEN_BALANCE_TIMEOUT_MS,
  tingeeError,
  type CreateLinkAmbiguousReason,
  type MerchantServiceStatus,
  type PaymentLinkInput,
  type TingeeAccount,
  type TingeeClient,
  type TingeeClientOptions,
  type TingeeCredential,
  type TokenBalance,
} from './tingee.client.js';
export {
  HttpTingeeMasterClient,
  TINGEE_BANK_LINK_SESSION_PATH,
  TINGEE_MASTER,
  TINGEE_MERCHANT_CREATE_PATH,
  TINGEE_MERCHANT_LIST_PATH,
  TINGEE_SHOP_PATH,
  TINGEE_WEBHOOK_MAX_SKEW_MS,
  type BankInfo,
  type MasterAccount,
  type MasterMerchantInfo,
  type MasterMerchantInput,
  type TingeeMasterClient,
  type TingeeMasterClientOptions,
  type WebhookCheck,
} from './master.client.js';
export {
  createLinkServiceReasonOf,
  domainErrorOf,
  masterServiceReasonOf,
  paymentServiceReasonOf,
  platformReasonOf,
  TINGEE_ERROR_CODES,
  TINGEE_ORDER_NOT_FOUND_CODE,
  type PlatformReason,
  type TingeeDomainError,
} from './errors.js';
export { bankLinkScriptUrl, tingeePortalUrl } from './portal.js';
export { parseTingeeTimestamp, sign, tingeeTimestamp, urlValidationToken, verifySignature } from './signing.js';
