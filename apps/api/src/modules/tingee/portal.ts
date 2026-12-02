/** Host Open API UAT của Tingee; mọi host khác (kể cả Tingee fake ở local) dùng portal thật. */
const UAT_API_HOST = 'uat-open-api.tingee.vn';
const UAT_PORTAL_URL = 'https://uat-baas-portal.tingee.vn';
const PORTAL_URL = 'https://baas.tingee.vn';

/**
 * Portal Tingee nơi BTC đăng ký merchant, liên kết ngân hàng, tạo API key và cấu hình cổng thanh toán, ứng với Open API
 * mà api đang gọi (`TINGEE_BASE_URL`): UAT → portal UAT, còn lại → portal thật.
 */
export function tingeePortalUrl(baseUrl: string): string {
  let host: string;
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return PORTAL_URL;
  }
  return host === UAT_API_HOST ? UAT_PORTAL_URL : PORTAL_URL;
}

const PROD_API_HOST = 'open-api.tingee.vn';
const UAT_BANK_LINK_SCRIPT_URL = 'https://uat-bank-link.tingee.vn/js/tingee-bank-link.js';
const PROD_BANK_LINK_SCRIPT_URL = 'https://bank-link.tingee.vn/js/tingee-bank-link.js';
const BANK_LINK_SCRIPT_PATH = '/js/tingee-bank-link.js';

/**
 * Script SDK liên kết ngân hàng (`window.TingeeBankLink`) ứng với Open API mà api đang gọi (`TINGEE_BASE_URL`): UAT → SDK
 * UAT, production → SDK thật, host khác (Tingee fake ở local) → script do chính host đó phục vụ.
 */
export function bankLinkScriptUrl(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return PROD_BANK_LINK_SCRIPT_URL;
  }
  const host = url.hostname.toLowerCase();
  if (host === UAT_API_HOST) return UAT_BANK_LINK_SCRIPT_URL;
  if (host === PROD_API_HOST) return PROD_BANK_LINK_SCRIPT_URL;
  return `${url.origin}${BANK_LINK_SCRIPT_PATH}`;
}
