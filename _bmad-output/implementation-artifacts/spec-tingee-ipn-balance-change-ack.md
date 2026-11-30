---
title: 'IPN Tingee: ACK và bỏ qua webhook biến động số dư (balance-change)'
type: 'bugfix'
created: '2026-11-30'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
baseline_commit: 'b1d18348092c811978b4ceb3465b2318e309c82c'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khi URL IPN của Tickee được gắn cho cả kênh "QR code" (biến động số dư) trên portal Tingee, mỗi giao dịch
sinh thêm một webhook `webhook-type: balance-change` (body `{accountNumber, vaAccountNumber, transactionCode, amount,
type, content, bank, bankBin, clientId, transactionDate, additionalData}`, không có `orderId`), ký đúng secret như IPN.
Endpoint `POST /v1/payments/tingee/ipn/:ipnKey` trả 400 "Body IPN không hợp lệ", log `error` và đếm `invalid_body` vào
luật `ipn_failures`: Tingee ghi "Thất bại", và mỗi giao dịch đẩy bộ đếm cảnh báo vận hành. Thấy ở UAT thật 30/11/2026
(Đơn `TK2TFD2YYJ`, `TKGWBSS6PX`: webhook `payment-link` 200, webhook `balance-change` cùng mã giao dịch 400).

**Approach:** Sau khi kiểm chữ ký thành công, request có header `webhook-type` là `balance-change` (không phân biệt hoa
thường, bỏ khoảng trắng hai đầu) trả 200 `{"code":"00","message":"Success"}` mà không parse body, không lưu gì, không
đếm vào `IpnFailureMonitor`; log `info` `{organizationId, webhookType}`, không log body. Tickee đối soát Đơn bằng IPN
`payment-link`, nên webhook biến động số dư là thừa. Chữ ký sai hay thiếu vẫn 401 và được đếm như cũ; IPN
`payment-link` và request `url-validation` không đổi.

</frozen-after-approval>

## Implementation Notes

- `apps/api/src/modules/payment/ipn.controller.ts`: `BALANCE_CHANGE_WEBHOOK_TYPE`, `isBalanceChangeWebhook`; nhánh ngay
  sau `if (!signature.ok)`, trước `parseIpnBody` và trước nhánh ràng credential đã thay. Quyết định: chữ ký chỉ khớp
  credential đã thay cũng ACK (không có trạng thái nào đổi nên không cần ràng với Đơn). Nhận diện chỉ theo header
  (webhook thật ở UAT luôn có `webhook-type`); không đoán theo hình dạng body.
- `apps/api/test/payment/ipn-balance-change.test.ts` (mới): body theo hình dạng webhook thật (thứ tự khóa, kiểu từng
  trường lấy từ request UAT 30/11/2026 ở bảng điều khiển ngrok), giá trị giả. Phủ: ký đúng → ACK, không lưu, không đếm,
  log không có số tài khoản/nội dung; hoa thường; body hỏng vẫn ACK; ký sai/thiếu → 401 đếm `signature`; IPN
  `payment-link` không đổi; body balance-change gắn nhãn `payment-link` → 400 như cũ.
- `README.md` mục "Nhận IPN Tingee UAT thật qua ngrok" bước 4: chỉ gắn URL cho Payment Gateway, kênh QR code sinh webhook
  `balance-change` (api ACK, có thể vẫn tốn Token).
- Kiểm: `vitest run test/payment test/tingee` 270/270, `pnpm typecheck`, `lint:deps` sạch.
- Patch sau review: đọc header `webhook-type` một lần; log `webhookType` (chữ thường, tối đa 64 ký tự) ở nhánh 401 và
  400 body hỏng; log bỏ qua có `retiredKey`; test thêm ca credential đã thay, ca thiếu `x-signature` có timestamp hợp
  lệ (`signature_missing`), kiểm không lộ số tài khoản/nội dung trên mọi nhánh; sửa comment, README (dọn kênh QR code,
  dòng log để nhận ra), bảng `ipn_failures`. Kiểm lại: `vitest run test/payment test/tingee test/logging.test.ts`
  285/285, `pnpm typecheck`, `lint:deps` sạch.
- Kiểm qua ngrok trên api `pnpm dev` (30/11/2026): webhook `balance-change` ký bằng key demo tới BTC demo → 200 ACK;
  chữ ký sai → 401 `IPN_SIGNATURE_INVALID`.

## Review Triage Log

Lượt 1 (30/11/2026), Blind Hunter.

- #1 Thẻ "Cấu hình trên Tingee" không dặn tránh kênh QR code — maybe-false (medium nếu Tingee trừ Token cho webhook
  `balance-change`; chốt bằng so Token trên UAT hoặc hỏi Tingee) → defer, `deferred-work.md` story E3-3.
- #2 README dọn dẹp không nhắc kênh QR code, chẩn đoán không nêu dòng log bỏ qua — low, sửa trực tiếp → patch.
- #3 Quyết định ACK khi chỉ khớp key đã thay không có test, log không phân biệt — low → patch (test + `retiredKey`).
- #4 Chỉ xử lý `balance-change`; log lỗi không có `webhook-type` — low. Phần log → patch. Phần "ACK mọi loại khác
  `payment-link`" bác: sẽ che IPN thật bị gắn nhãn sai, Intent chỉ nói `balance-change`.
- #5 Log bỏ qua không có `transactionCode` — low, bác: phải parse body, trái Intent ("không parse body"); mã giao dịch
  đã có trong `payment_events` từ IPN `payment-link`.
- #6 Ca "thiếu chữ ký" dừng ở `timestamp_missing`, không kiểm mã lỗi — low → patch.
- #7 Kiểm không lộ dữ liệu chỉ ở nhánh ACK; ca body không phải JSON không kiểm không lưu — low → patch.
- #8 Comment xuống dòng lỗi, JSDoc dễ hiểu sai, danh sách "Không đếm" thiếu `balance-change` — low → patch.
