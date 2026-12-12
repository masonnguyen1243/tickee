---
status: final
stepsCompleted: [step-01-validate-prerequisites, step-02-design-epics, step-03-create-stories, step-04-final-validation]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/prd.md
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/addendum.md
  - _bmad-output/planning-artifacts/architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-10-27/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md
---

# Tickee - Epic Breakdown

## Overview

Tài liệu này chia toàn bộ epic và story của Tickee MVP v1. Nguồn là các yêu cầu trong PRD, UX Design (DESIGN.md + EXPERIENCE.md) và Architecture Spine. Mỗi story phải đủ cụ thể để Dev agent implement được.

**Thứ tự hiệu lực khi các nguồn khác nhau:** Architecture Spine (28/10) được viết sau PRD và UX (27/10), và đã chủ động thay đổi một số điểm. Hai thay đổi chính là chuyển sang **Tingee Payment Gateway (redirect)** thay cho QR động/tĩnh tự render, và **không cho chọn tài khoản VietinBank làm tài khoản nhận tiền**. Khi PRD hoặc UX mâu thuẫn với Architecture về cơ chế kỹ thuật, story theo Architecture. Hành vi sản phẩm không bị Architecture đổi thì vẫn theo PRD/UX. Các điểm bị thay đổi được ghi ở mục "Điều chỉnh do Architecture" bên dưới. Từ 09/11/2026, PRD và UX đã được cập nhật theo các điểm này (Sprint Change Proposal 09/11/2026, E2-4).

**Story đã xong (`done`):** Từ 13/11/2026 (E3-5), spec đã duyệt của story (`implementation-artifacts/spec-*.md`) và `ARCHITECTURE-SPINE.md` là nguồn đúng về hành vi đã triển khai. AC ở đây lệch với spec hoặc spine của story đã `done` thì spec và spine thắng. AC trong tài liệu này ràng buộc story chưa làm; story mới chạm hành vi đã ship thì đọc spine và spec của story đó. Lệch có chủ đích phát hiện lúc build được ghi trong spec (Boundaries, Design Notes); lần đối chiếu sau mỗi retro gom các lệch đáng kể về đây.

## Requirements Inventory

### Functional Requirements

> **Sửa đổi 09/12/2026:** FR-1, FR-2, FR-4, FR-26 và FR-32 đã đổi trong PRD (Tài khoản Thành viên do BTC tạo, đăng nhập bằng mật khẩu, chỉ Owner kết nối Google Sheets). Danh sách dưới đây giữ bản cũ làm lịch sử; Epic 11 theo PRD hiện hành.

**4.1 Tài khoản và phân quyền**

- FR-1: Người dùng đăng ký/đăng nhập Tài khoản Tickee bằng Google hoặc OTP qua email (BTC đăng ký bằng email). OTP dùng một lần, hiệu lực 5 phút, tối đa 5 lần nhập sai. Không có đăng nhập bằng mật khẩu hay SĐT. Mọi tài khoản tự bật/tắt được 2FA (TOTP); thao tác nhạy cảm luôn xác nhận lại bằng TOTP hoặc OTP email. Cùng một email luôn ra cùng một Tài khoản Tickee.
- FR-2: Một Tài khoản Tickee tạo được BTC và trở thành Owner. Chỉ Owner được mời/xóa Admin. Một tài khoản có thể thuộc nhiều BTC và chuyển qua lại giữa chúng. Mọi thay đổi phân quyền được ghi nhật ký.
- FR-3: Người mua xem trang Sự kiện không cần đăng nhập. Khi bấm "Mua", hệ thống bắt đăng nhập rồi đưa về đúng Hạng vé và số lượng đã chọn. Email trong form được tự điền. Đồng ý xử lý dữ liệu cá nhân theo NĐ 13/2023 khi tạo tài khoản. Checkout ghi rõ thông tin trong form sẽ được chia sẻ cho BTC.
- FR-38: Người mua và Owner yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý qua kênh liên hệ của Tingee; Quản trị Tingee xác minh rồi thực hiện. Sau khi xóa thì không đăng nhập được nữa (với Owner) và không còn xuất hiện trong dữ liệu Người mua của các Sự kiện sắp diễn ra. Dữ liệu giao dịch mà pháp luật bắt buộc lưu được giữ ở dạng tối thiểu. Quản trị Tingee thấy trước Vé còn hiệu lực của Sự kiện chưa diễn ra. *(12/12/2026)*
- FR-4: Ma trận phân quyền Owner/Admin/CTV/Người mua theo bảng PRD §4.1. Quản trị Tingee là ngoại lệ duy nhất xem được dữ liệu nhiều BTC: mọi lần truy cập đều ghi nhật ký, bắt buộc 2FA, giới hạn theo IP. BTC không đọc được dữ liệu của BTC khác. CTV chỉ thấy dữ liệu check-in của Sự kiện được giao.

**4.2 Liên kết tài khoản nhận tiền**

- FR-5: Owner kết nối tài khoản merchant Tingee của BTC bằng Client ID và Secret Token, rồi chọn một hoặc nhiều tài khoản đã liên kết trên Tingee để nhận tiền vé. Key sai báo tại chỗ, không lưu; tài khoản VietinBank không chọn được. Tài khoản liên kết đầu tiên là mặc định (Đơn mới nhận tiền vào đây), Owner đổi được; hủy liên kết từng tài khoản (gỡ mềm); đổi key chỉ khi BTC chưa từng liên kết, sau đó qua xác nhận lại. Sau khi chọn, trang hiện URL IPN riêng của BTC và các bước cấu hình cổng thanh toán trên portal Tingee. BTC chưa có tài khoản nhận tiền thì không mở bán được Sự kiện có phí (Sự kiện miễn phí không cần). Tickee không lưu số dư hay tiền của BTC; Secret Token chỉ lưu dạng mã hóa, không hiển thị lại.
- FR-6: KYC do BTC làm trực tiếp với Tingee khi mở tài khoản merchant; Tickee không tham gia. Không có story, chỉ ghi để truy vết.
- FR-37: BTC chỉ bán được Vé có phí sau khi Quản trị Tingee duyệt vào Closed Beta. Khi chưa được duyệt, BTC vẫn đăng ký, liên kết tài khoản và tạo Sự kiện nháp/miễn phí được. Dashboard hiện "Chờ duyệt Closed Beta". Thu hồi trạng thái này làm mọi Sự kiện có phí của BTC chuyển "Tạm ngừng bán". Mọi lần duyệt và thu hồi đều ghi nhật ký.

**4.3 Sự kiện, Hạng vé, form mua vé**

- FR-7: Owner/Admin tạo, sửa, ẩn, hủy Sự kiện (tên, thời gian bắt đầu/kết thúc, địa điểm, mô tả, ảnh, chính sách hoàn vé). Thiếu chính sách hoàn vé thì không mở bán được. Sự kiện "Ẩn" vẫn mở được bằng link nhưng không nhận Đơn mới. Sửa thời gian hoặc địa điểm sau khi đã phát Vé thì gửi email cho Người mua. Mọi thay đổi được ghi nhật ký. Sự kiện tự kết thúc vào mốc muộn hơn của hai mốc: 23:59 ngày kết thúc, hoặc giờ kết thúc + 6 giờ. Owner/Admin bấm "Kết thúc" sớm được. Trước mốc này, check-in vẫn hoạt động.
- FR-8: Mỗi Sự kiện có nhiều Hạng vé (tên, giá, số suất, thời gian mở/đóng bán). Ngoài thời gian bán, Hạng vé hiện "Chưa mở bán" hoặc "Đã đóng bán". Số suất không được giảm dưới số đã bán + số đang Giữ chỗ. Giá được chốt vào Đơn lúc đặt.
- FR-9: Owner/Admin cấu hình form mua vé gồm trường mặc định (Tên, SĐT nếu tài khoản chưa có, email tự điền), câu hỏi riêng (văn bản hoặc lựa chọn, bắt buộc hoặc không); trường dựng sẵn khác (Ngày sinh, CCCD…) ngoài phạm vi MVP. Form điền một lần cho mỗi Đơn. Còn trường bắt buộc trống thì không gửi được. Câu trả lời hiện ở danh sách Đơn, CSV và Sheets.
- FR-10: Trang Sự kiện công khai không cần đăng nhập, tối ưu cho điện thoại, tải dưới 2 giây trên 4G. Chia sẻ lên Facebook/Zalo hiện đúng ảnh, tên và thời gian (OG). Mỗi Hạng vé hiện số chỗ còn lại chính xác hoặc "Hết vé".
- FR-11: Sự kiện miễn phí (mọi Hạng vé 0đ): không thanh toán, không tiêu Token, vẫn bắt đăng nhập, phát Vé ngay khi gửi Đơn. Trần cứng 200 suất miễn phí mỗi Sự kiện: tổng số suất của mọi Hạng vé 0đ ≤ 200, áp cho mọi Sự kiện ở mọi trạng thái, kể cả Sự kiện có cả Hạng vé có phí.

**4.4 Checkout và Giữ chỗ**

- FR-12: Một Đơn có thể gồm nhiều Vé thuộc nhiều Hạng vé. Giới hạn Vé/Đơn do BTC đặt cho từng Sự kiện, mặc định 10. Tổng tiền bằng tổng giá đã chốt.
- FR-13: Với mỗi Hạng vé, số đã bán + số đang Giữ chỗ không bao giờ vượt số suất. Đơn nhiều Hạng vé được Giữ chỗ theo kiểu được hết hoặc không được gì, và báo rõ Hạng vé nào hết. Điều này vẫn đúng khi 5.000 người cùng mua một Sự kiện 300 Vé.
- FR-14: Giữ chỗ 15 phút có đếm ngược. Hết hạn mà chưa trả tiền thì chỗ được trả lại, Đơn chuyển "Hết hạn", mời Người mua tạo Đơn mới. Nếu tiền về muộn: Hạng vé còn chỗ thì phát Vé, hết chỗ thì Đơn vào "Cần xử lý" loại Thanh toán mồ côi (báo BTC, gửi email cho Người mua). Không bao giờ phát Vé vượt số suất.
- FR-15: Chỉ tạo thanh toán khi BTC còn đủ Token và dịch vụ chưa bị ngắt. Khi không đủ thì trang Sự kiện hiện "Tạm ngừng bán". Sự kiện miễn phí không bị ảnh hưởng. *(Architecture: phát hiện qua trạng thái dịch vụ thanh toán khi tạo link, xem AD-32.)*
- FR-16: Người mua thanh toán đúng số tiền của Đơn. Trang thanh toán ghi "Tiền chuyển thẳng cho [tên BTC]" và hiện chính sách hoàn vé. Tạo thanh toán dưới 2 giây. *(Architecture: dùng link Tingee Payment Gateway, redirect toàn trang, xem AD-6.)*
- FR-17: ~~Thanh toán khi BTC chỉ có QR tĩnh: Giữ chỗ 15 phút, tiền về muộn xử lý như FR-14.~~ *(Đã bị AD-6 thay: mọi thanh toán qua Gateway, Gateway tự khớp; Tickee không tự đối soát theo nội dung chuyển khoản và không phân biệt loại QR.)*
- FR-18: Khi Đơn được thanh toán, màn của Người mua tự chuyển sang "Thành công" và hiện mọi Vé, không cần reload. Từ lúc nhận IPN đến lúc Vé hiện trên trình duyệt dưới 3 giây.

**4.5 Thanh toán và đối soát**

- FR-19: Nhận IPN, xác thực chữ ký, khớp mã Đơn và số tiền thực nhận rồi phát Vé. Chỉ phát Vé khi số tiền khớp đúng. Mỗi giao dịch chỉ xử lý một lần: IPN lặp không phát thêm Vé, không gửi thêm email. IPN sai chữ ký bị từ chối và ghi lại. Ghi thanh toán, phát Vé và lên lịch gửi email diễn ra trọn gói hoặc không diễn ra gì.
- FR-20: Đối soát bù: khi IPN trễ hoặc mất, và khi BTC được mở lại dịch vụ, hệ thống chủ động hỏi Tingee rồi phát Vé bù, theo cùng quy tắc chỉ xử lý một lần.
- FR-21: Hàng "Cần xử lý" chứa Lệch số tiền, Thanh toán mồ côi, Giao dịch chưa khớp *(Architecture thêm: `event_cancelled`, `duplicate_payment`)*. Owner/Admin ghép tay, duyệt tay phát Vé (chỉ khi còn chỗ), từ chối, hoặc đánh dấu "Đã hoàn tay". Mọi thao tác ghi nhật ký. Dashboard hiện số mục đang chờ.

**4.6 Vé và gửi Vé**

- FR-22: Mỗi Vé có Mã QR vé riêng được ký số; Đơn N Vé có N mã check-in độc lập. Người mua xem mọi Vé trong "Vé của tôi" và chia sẻ từng Vé bằng link hoặc ảnh. Không có chuyển nhượng Vé sang tài khoản khác. Người mua không tra được Vé theo SĐT.
- FR-23: Gửi Vé qua email (kèm Vé hoặc link). Gửi lỗi thì tự thử lại, Vé vẫn hợp lệ. Cuối email có dòng giới thiệu Tickee.
- FR-24: Sau mốc Sự kiện kết thúc, Vé rời "Vé của tôi". Người mua chỉ còn thấy lịch sử (tên Sự kiện, ngày, đã check-in hay chưa). Dữ liệu phía BTC vẫn còn cho báo cáo.
- FR-25: *(Should)* Tải ảnh Social Ticket Card để đăng Story. Ảnh không chứa Mã QR vé hay bất kỳ thông tin nào dùng để check-in được.

**4.7 Check-in**

- FR-26: Owner/Admin tạo link mời CTV cho một Sự kiện. CTV phải đăng nhập để nhận lời mời. CTV đã nhận chỉ thấy màn check-in của Sự kiện đó. Quyền CTV tự hết ở mốc Sự kiện kết thúc. BTC thu hồi được bất kỳ lúc nào, có hiệu lực ngay ở lượt quét kế tiếp. Link mời có thời hạn và thu hồi được.
- FR-27: Quét Mã QR vé bằng camera trình duyệt. Xanh: "thành công" + tên Người mua · Vé k/N · Hạng vé. Đỏ có âm thanh: Vé đã check-in (kèm giờ và người quét lần trước), hoặc "vé không hợp lệ" (sai chữ ký, Vé đã hủy, Vé của Sự kiện khác). Không bao giờ hiện Mã QR vé. Kết quả hiện dưới 1 giây.
- FR-28: Mỗi Vé chỉ check-in thành công một lần, kể cả khi nhiều CTV quét cùng lúc: một người thấy xanh, người kia thấy đỏ kèm thông tin lượt trước.
- FR-29: CTV/Owner/Admin tra Vé theo SĐT hoặc email của Người mua rồi check-in tay. Kết quả chỉ có tên, Hạng vé và trạng thái check-in, không có Mã QR vé. CTV chỉ tra được trong Sự kiện được giao. Check-in tay cũng tuân theo quy tắc một lần và ghi lại người thực hiện.
- FR-30: Owner/Admin xem số đã check-in trên tổng số Vé, theo từng Hạng vé, cập nhật thời gian thực.

**4.8 Dashboard, dữ liệu, Token**

- FR-31: Dashboard theo từng Sự kiện: doanh thu (chỉ tính Đơn "Đã thanh toán"), số Vé theo Hạng vé, danh sách Đơn kèm câu trả lời form, xuất CSV có đủ các trường của danh sách.
- FR-32: Đồng bộ Google Sheets một chiều vào một Sheet mới Tickee tạo trong Drive của người cấp quyền: mỗi Đơn một dòng, cập nhật trạng thái thanh toán và check-in trong vòng 1 phút. Ghi lỗi thì tự thử lại. Mất quyền thì dashboard báo kết nối lại. Không ghi đè cột do BTC tự thêm; dòng BTC xóa được ghi lại khi Đơn đó đổi.
- FR-33: *(Should)* Hủy Sự kiện: ngừng bán, vô hiệu mọi Vé, gửi email cho mọi Người mua, xuất danh sách cần hoàn tiền (Người mua, SĐT, email, số tiền đã trả, mã Đơn). BTC hoàn tiền ngoài hệ thống rồi đánh dấu "Đã hoàn tay".
- FR-34: Owner xem số dư Token và hạn mức (đọc trực tiếp từ Tingee bằng credential của BTC, không lưu), đặt ngưỡng cảnh báo, bấm "mua thêm Token" để mở portal Tingee của BTC. Admin chỉ xem. Khi Token xuống dưới ngưỡng, Owner nhận cảnh báo qua email và trên dashboard.

**4.9 Niềm tin và an toàn**

- FR-35: Người mua báo cáo Sự kiện kèm lý do. Quản trị Tingee xem báo cáo, khóa/mở khóa Sự kiện hoặc BTC. Sự kiện hay BTC bị khóa thì ngừng nhận Đơn ngay. Vé đã phát vẫn hợp lệ. Khi xác định Sự kiện lừa đảo, Quản trị Tingee hủy Sự kiện đang bị khóa: Vé bị hủy, Người mua nhận email, Đơn vào danh sách hoàn tiền. Có danh sách báo cáo và lịch sử khóa. Mọi thao tác ghi nhật ký.

**4.10 Lan truyền**

- FR-36: *(Could)* Dòng giới thiệu Tickee kèm link `/` ở trang Sự kiện và email Vé.

### NonFunctional Requirements

- NFR-1 (Hiệu năng): Trang Sự kiện tải dưới 2 giây trên 4G. Tạo link thanh toán dưới 2 giây.
- NFR-2 (Hiệu năng): Từ lúc nhận IPN đến lúc Vé hiện trên trình duyệt dưới 3 giây. Quét check-in phản hồi dưới 1 giây.
- NFR-3 (Chịu tải): 5.000 người cùng mua một Sự kiện 300 Vé mà không bán quá số suất. Phòng chờ đang hoãn; tạm dựa vào giới hạn tốc độ và cache trang (AD-31, AD-37).
- NFR-4 (Sẵn sàng): Uptime 99,9%/tháng cho Checkout, IPN và check-in.
- NFR-5 (Toàn vẹn): Ghi thanh toán, phát Vé và lên lịch email/Sheets diễn ra trọn gói hoặc không diễn ra gì. Có PITR (RPO ≤ 5 phút, RTO ≤ 1 giờ).
- NFR-6 (Bảo mật): HTTPS toàn bộ. Request tới Tingee và IPN đều có chữ ký được xác thực. Secret Token Tingee của BTC mã hóa khi lưu (AES-256-GCM, khóa có phiên bản), không trả về trình duyệt, không ghi log. Mã QR vé được ký số. Mọi tài khoản tự bật được 2FA; Quản trị Tingee bắt buộc 2FA.
- NFR-7 (Cách ly): BTC này không đọc được dữ liệu BTC khác. CTV chỉ đọc dữ liệu check-in của Sự kiện được giao.
- NFR-8 (Dữ liệu cá nhân): Thu đồng ý theo NĐ 13/2023. Không lưu thông tin ngân hàng của Người mua. Dữ liệu Người mua chỉ dùng cho Sự kiện họ mua. Log che SĐT/email.
- NFR-9 (Khả dụng): Mobile-first, chạy trên Safari iOS và Chrome Android bản hiện hành, giao diện tiếng Việt.
- NFR-10 (Giám sát): Cảnh báo khi IPN lỗi, khi tỉ lệ phát Vé giảm bất thường, khi hàng đợi email/Sheets ùn hoặc có dead-letter, khi Đơn pending quá hạn chưa xác nhận, khi p95 tạo link > 2 giây.
- NFR-11 (Kiểm toán): Ghi nhật ký mọi thay đổi Sự kiện, phân quyền, xử lý Đơn tay và thao tác của Quản trị Tingee.
- NFR-12 (Dữ liệu tiền): Tiền lưu dạng số nguyên theo đồng (`bigint`). Mọi mốc thời gian có múi giờ (`timestamptz`).

### Additional Requirements

**Nền móng dự án (ảnh hưởng Epic 1 Story 1).** Architecture không chọn starter template có sẵn mà quy định một **Structural Seed** cần dựng từ đầu:

- Monorepo Turborepo + pnpm 12.15: `apps/web` (Next.js 16.4, React 19.3, Tailwind 4.3, shadcn/ui, TanStack Query 5), `apps/api` (NestJS 12.3, một image chạy 3 vai `api` | `worker` | `migrate` theo env), `packages/contracts` (schema Zod 4, mã lỗi, quyền, topic, queue, notices, danh mục thông báo, cột PII).
- Node 26 LTS, TypeScript 6.0. PostgreSQL 18.6, Drizzle ORM 0.45 + drizzle-kit 0.31, `pg` 8.23, pg-boss 12.38. Better Auth 1.7 + `@thallesp/nestjs-better-auth` 2.8. pino/`nestjs-pino`, OpenTelemetry, `@googleapis/sheets`, `@aws-sdk/client-s3`, nodemailer, dependency-cruiser, Vitest 5, Playwright 1.64. Phiên bản đầy đủ ở bảng Stack của Architecture.
- `docker-compose.yml` cho local: Postgres 18, Mailpit. Thư mục `apps/api/test/tingee-fake`.
- Cấu trúc mô-đun `apps/api/src/modules/{identity, organizer, event, ordering, payment, ticketing, checkin, reporting, integration, admin, tingee}`, cùng `flows/` và `platform/` (db + tx, access, audit, jobs, realtime, config, logging).

**Quy tắc kiến trúc phải tuân thủ trong mọi story:**

- AD-10: mỗi bảng có đúng một mô-đun sở hữu và chỉ mô-đun đó ghi. Mô-đun khác gọi service công khai qua `index.ts`, hoặc đọc read model (AD-33). CI kiểm hướng phụ thuộc bằng dependency-cruiser.
- AD-11: `apps/web` không chạm DB, chỉ gọi REST `/v1`.
- AD-25: luồng ghi chạm nhiều mô-đun nằm ở `flows/` (`createTicketType`, `changeCapacity`, `cancelEvent`, `lockEvent`/`lockOrganization`, `cancelLockedEvent`, `deleteAccount`, `acceptCheckerInvite`). *(12/12/2026: `cancelLockedEvent` thay `voidTickets`)*
- AD-5: không gọi HTTP, email hay Google API bên trong transaction DB. Tạo Đơn có phí = TX1 → commit → tạo link Tingee (timeout 5 giây) → TX2.
- AD-12: hiệu ứng phụ (email, Sheets, cảnh báo) là job pg-boss enqueue bằng chính `tx`. Payload chỉ chứa id. Handler idempotent. Hết retry thì vào dead-letter, có requeue từ `/admin`.
- AD-13: mọi bảng của BTC có `organization_id NOT NULL`, truy vấn qua `orgScope(ctx)`. Chỉ có 4 đường đọc chéo: `buyerScope`, `shareScope`, `systemScope`, `platformAdminScope`. Có bộ test cách ly chạy trong CI.
- AD-17: realtime bằng Postgres `NOTIFY` → SSE chỉ là tín hiệu, REST mới là sự thật. Có 5 topic (`order_changed`, `event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`, `org_status_changed`). Một hook `useLiveResource` lo SSE, `visibilitychange` và polling dự phòng (2 giây ở màn chờ thanh toán, 10 giây ở dashboard).
- AD-18: `audit_events` chỉ cho INSERT, ghi trong cùng transaction, không chứa giá trị PII.
- AD-26: `AccessResolver` + `@RequirePermission`. Ma trận quyền khai báo trong `packages/contracts`. Endpoint BTC dưới `/v1/orgs/:orgId/…`, endpoint CTV dưới `/v1/checkin/events/:eventId/…`. Tài khoản đã bật 2FA nhập TOTP sau mỗi lần đăng nhập (hiệu lực hết session); Quản trị Tingee bắt buộc 2FA; thao tác nhạy cảm cần xác nhận lại (`REAUTH_REQUIRED`). Mã lỗi quyền: `NOT_A_MEMBER`, `FORBIDDEN_ROLE`, `TOTP_REQUIRED`, `REAUTH_REQUIRED`, `CHECKER_REVOKED`, `EVENT_ENDED`.
- AD-31: các `POST` từ trình duyệt dùng `Idempotency-Key`. Mỗi người mua tối đa một Đơn `pending` cho mỗi Sự kiện. Giới hạn tốc độ tạo Đơn và tra tay, đếm trong Postgres.
- Quy ước chung: UUIDv7, `snake_case` cho DB, lỗi dạng `{error:{code,message,details}}`, phân trang cursor, `x-request-id`, response có hạn chót thì kèm `serverNow`, cô lập READ COMMITTED + UPDATE có điều kiện.

**Lõi tiền, tồn kho và Vé:**

- AD-1: Vé chỉ được phát trong `ordering.markPaid(tx, orderId, source, paidAmount)`, với `source` ∈ {`ipn`, `reconciliation`, `manual`, `free`}. Không bao giờ phát Vé từ `returnUrl` hay request của trình duyệt.
- AD-2: tồn kho nằm ở `ticket_type_inventory(capacity, sold, held)` có CHECK. Giữ/bán có điều kiện bằng UPDATE. Đơn nhiều Hạng vé cập nhật theo id tăng dần. Có bảng phép tồn kho cho từng chuyển trạng thái. Có job đối chiếu định kỳ (chỉ cảnh báo, không tự sửa).
- AD-3: Đơn là máy trạng thái compare-and-set gồm `pending`/`paid`/`expired`/`review`/`cancelled`/`refunded`.
- AD-4: `expires_at` = now + 60 giây; gắn link xong thì bằng hạn link (15 phút). Hết hạn khi gặp điều kiện đầu tiên trong số (a) chưa có link sau 60 giây, (b) Tingee xác nhận chưa trả, (c) quá `expires_at` + 5 phút. Màn người mua: đồng hồ về 0 → "Đang xác nhận thanh toán", chỉ hiện "Hết hạn" khi API trả `expired`.
- AD-6: Tingee Payment Gateway `create-link` ký bằng credential của BTC (`vaAccountNumber` = VA của tài khoản nhận tiền mặc định, không gửi `merchantId`, `orderId` = mã Đơn, `expireInMinute` = 15, `returnUrl` = `/orders/:code`), mở bằng redirect toàn trang. Giá Hạng vé có phí ≥ 2.000đ. Không cho chọn tài khoản VietinBank làm tài khoản nhận tiền (`BANK_NOT_SUPPORTED`).
- AD-7: IPN nhận ở URL riêng của mỗi BTC (`/v1/payments/tingee/ipn/:ipnKey`), kiểm HMAC-SHA512 bằng Secret Token của BTC đó trên raw body, lệch timestamp quá 10 phút thì từ chối. `payment_events` có whitelist field và khóa unique. Trả mã `00` trong dưới 5 giây. Bảng xử lý 7 trường hợp. `review_items` có `open`/`resolved` và `resolution`.
- AD-8: Đối soát bù tra trạng thái Gateway theo `orderId` sau 2 phút (backoff) và tại `expires_at`, đi chung đường xử lý với IPN.
- AD-9: chỉ mô-đun `tingee` gọi Tingee, mỗi lời gọi nhận credential của một BTC làm tham số: ký request, đổi mã lỗi Tingee thành lỗi miền (gồm `TINGEE_CREDENTIAL_INVALID`), chuyển giờ UTC+7. Env chỉ có `TINGEE_BASE_URL` và `TINGEE_CREDENTIAL_KEYS`; Secret Token của BTC mã hóa AES-256-GCM, không trả về web, không ghi log. Có Tingee fake (nhiều cặp key) cho test.
- AD-15: check-in đúng một lần bằng UPDATE có điều kiện + `scanId`, không có đỏ giả. Schema `ScanResult` gồm các lý do `BAD_SIGNATURE`, `CANCELLED`, `VOIDED`, `OTHER_EVENT`, `EXPIRED`, `CHECKER_REVOKED`, `EVENT_ENDED`.
- AD-16: Mã QR vé dạng `t<k>.<ticketId>.<sig>` (HMAC-SHA256, khóa có phiên bản).
- AD-20: mã Đơn = `TK` + 8 ký tự Crockford base32, cũng là `orderId` gửi Gateway.
- AD-21: `ordering.sellability(eventId)` là nguồn duy nhất cho trạng thái bán.
- AD-29: link chia sẻ Vé bằng `share_token` 128 bit (DB chỉ lưu hash). `GET /v1/shared-tickets/:token` không cần đăng nhập. Email gửi Vé dùng link này.
- AD-30: `checker_invites` (mỗi Sự kiện tối đa 1 link đang hoạt động, hạn = min(7 ngày, `effective_end_at`)) và `checkers` (CTV đã bị thu hồi không tự nhận lại được).
- AD-32: `payment_service_status` (`active`/`suspended`, lý do `token`/`tingee_disabled`/`credential_invalid`). Job dò mỗi 5 phút khi `suspended`, có nút "Kiểm tra lại"; `credential_invalid` tắt khi Owner lưu key mới hợp lệ. Mở lại dịch vụ → Đối soát bù mọi Đơn còn mở. Token đọc trực tiếp từ Tingee bằng credential của BTC (timeout 3 giây).
- AD-34: `reporting.notices(scope)` là nguồn duy nhất cho `status-banner`. `event.publishReadiness(eventId)` liệt kê điều kiện mở bán.
- AD-35: bản chụp bất biến trên Đơn/Vé (`unit_price`, `total_amount`, thông tin người mua, câu trả lời form kèm nhãn, `payout_account_id`, `seq`, `holder_name`…). Credential và tài khoản nhận tiền cũ không xóa khi đổi hay hủy liên kết (gỡ mềm). Tra tay khớp đầy đủ sau chuẩn hóa.

**Thời gian và trạng thái:**

- AD-14: `events.effective_end_at` tính theo `Asia/Ho_Chi_Minh` và được so tại thời điểm request. Có `ended_manually_at`.
- AD-27: máy trạng thái Sự kiện `draft` → `published` ↔ `hidden` → `cancelled`. "Đã kết thúc" không lưu mà tính ra. Khóa là trục riêng (`locked_at`…). Vé `valid` → `cancelled` (`event_cancelled` | `voided`).
- AD-28: `flows.cancelEvent` chạy trong một transaction. Danh sách hoàn tiền là truy vấn động. Khóa chỉ chặn bán. Quản trị Tingee hủy Sự kiện đang bị khóa bằng `flows.cancelLockedEvent` (cùng các bước của `cancelEvent`, bỏ kiểm khóa); không có trạng thái `voided` *(12/12/2026)*.

**Tích hợp:**

- AD-19: Better Auth (Google + `emailOTP`), session lưu DB, cookie `httpOnly`/`Secure`/`SameSite=Lax` trên domain cha, API ở `api.<domain>`, CORS chỉ cho origin web, `returnTo` trong URL.
- AD-22: hạ tầng không phụ thuộc nhà cung cấp: Docker, PG 18 có PITR/failover, object storage S3 với presigned upload, `EmailTransport` (SMTP; Mailpit ở local).
- AD-23: Google Sheets OAuth riêng với scope `drive.file`; Tickee tạo Sheet mới. Refresh token mã hóa AES-GCM. Đánh dấu dòng bẩn rồi flush theo kết nối, debounce 45 giây (P95 ≤ 1 phút). Tìm dòng theo mã Đơn, cột theo metadata `tickee.column`. Trạng thái kết nối `active`/`syncing`/`retrying`/`auth_revoked`.
- AD-24: `flows.deleteAccount` + `<module>.anonymize_user`. Từ chối xóa khi người dùng là Owner hoặc còn Đơn `pending`.
- AD-37: trang công khai SSR có cache (revalidate 30 giây). `GET /v1/events/:slug/availability` cache tối đa 2 giây.

**Vận hành (AD-36):**

- CI GitHub Actions: typecheck, dependency-cruiser, Vitest với Postgres thật, bộ test cách ly, Playwright với Tingee fake. Image tag theo SHA. Staging tự deploy từ `main`, production deploy thủ công theo tag. Migration chạy bằng vai `migrate` và luôn tương thích ngược.
- Topology: ≥ 2 instance api và ≥ 1 worker. `/healthz`, `/readyz`. Graceful shutdown khi nhận SIGTERM.
- Sao lưu: RPO ≤ 5 phút, RTO ≤ 1 giờ, giữ 14 ngày, diễn tập khôi phục trước Sự kiện thật đầu tiên. Secret lấy từ secret store, kiểm bằng schema Zod; env không có credential Tingee. Hai role DB: `tickee_migrator` và `tickee_app`.
- Ba môi trường `local` (Tingee fake), `staging` (UAT), `production` (PROD), mỗi nơi một `TINGEE_BASE_URL` và một bộ `TINGEE_CREDENTIAL_KEYS` riêng; credential Tingee là của từng BTC. Test hợp đồng với Tingee UAT chạy ở staging bằng một tài khoản merchant UAT để thử.
- Đo lường sản phẩm: bảng `checkout_funnel_events` không chứa PII (`buy_clicked`, `login_completed`, `order_created`, `paid`).
- Giám sát: OpenTelemetry và các cảnh báo theo NFR-10.

**Phụ thuộc bên ngoài và rủi ro:**

- Câu hỏi mở với Tingee (API Token và trạng thái dịch vụ gọi bằng key merchant, API tra trạng thái theo `orderId`, gọi lại `create-link`, hủy link, `create-link` với VA ngoài "Tài khoản cho phép thanh toán", URL IPN qua API) không chặn việc chia Epic, nhưng chặn test hợp đồng ở staging. Riêng câu key merchant có giới hạn quyền được không (không cho Chi hộ) chặn bán Vé có phí trước Sự kiện thật đầu tiên.
- Nhà cung cấp hạ tầng/email/giám sát đang hoãn chờ pháp chế (NĐ 53/2022). Phải chốt trước Sự kiện thật đầu tiên (Epic 9 đã đóng không làm, 06/12/2026).

### UX Design Requirements

**Điều chỉnh do Architecture (các UX-DR dưới đây đã được sửa theo):** bỏ `payment-qr-card` tự render QR và bỏ luồng Deep Link/chọn app ngân hàng. Thay bằng màn xác nhận thanh toán rồi redirect sang Tingee Gateway, và màn `/orders/:code` (chờ/xác nhận/thành công/hết hạn). Thêm trạng thái "Đang xác nhận thanh toán", màn đăng ký TOTP và step-up TOTP, trường liên hệ BTC. Mã Đơn ví dụ 10 ký tự (`TK8F3Q2AXM`).

**Design tokens và nền tảng giao diện**

- UX-DR1: Cài đặt design tokens "Rạp tối" vào `globals.css` + Tailwind 4. Ánh xạ biến shadcn cho light/dark theo theme đang dùng (bảng Colors của DESIGN.md). Thêm biến riêng `--stage`, `--stage-foreground`, `--stage-muted`, `--bar`, `--brand-text`, các cặp `--success/warning/danger/neutral-(text|subtle)`, `--scan-success`, `--scan-danger`. Có nút chuyển giao diện Sáng ↔ Tối ở header; lựa chọn lưu trên trình duyệt, chưa chọn thì theo `prefers-color-scheme` (đổi 02/11/2026; trước đó không có công tắc theme).
- UX-DR2: Typography Be Vietnam Pro (400/500/700, `font-display: swap`) thay Geist qua `--font-sans`. Có các token display/headline/title/body/input(16px)/label/meta/eyebrow/button/amount/total/scan-result/scan-detail/code. Số tiền, đếm ngược và số Vé dùng `tabular-nums`. Tiền định dạng "300.000đ".
- UX-DR3: Token bo góc (sm 10, md 12, lg 18, xl 20, full), spacing có tên (gutter-mobile 16, card-padding 14, stack 10, section 24, control-height 50, stepper-button 34, tab-bar-height 64, sidebar-width 256, content-max-buyer 480, icon-button 40). Elevation: light dùng bóng ấm không viền; dark dùng vòng 1px `stage-line`.
- UX-DR4: Ràng buộc màu bắt buộc: coral `brand` chỉ đặt trên nền tối; chữ trên coral luôn là `on-brand`; chữ thương hiệu trên nền sáng dùng `brand-text`; QR luôn module đen trên tấm trắng; không dùng coral để báo lỗi. Có lint hoặc review checklist theo bảng Do's and Don'ts.
- UX-DR5: Wordmark tạm "tickee" (chữ thường, weight 700) kèm ô vuông coral xoay 45°.

**Component dùng chung**

- UX-DR6: `button-primary` / `button-primary-on-light` / `button-secondary` / `button-destructive`. Gọi mạng → spinner trong nút, giữ nguyên độ rộng, chặn bấm lặp. Không disable mà không có lý do hiển thị. `button-primary-on-light` ở dark mode trở thành coral. Hành động phá hủy luôn qua `Dialog` nêu hậu quả cụ thể.
- UX-DR7: `stage-block`, `event-card`, `status-badge`. Badge luôn có chữ. Ánh xạ tone theo bảng DESIGN.md cho Đơn, loại Cần xử lý, Vé, Sự kiện, BTC và tài khoản nhận tiền (Đã liên kết → success, Key không còn dùng được → danger).
- UX-DR8: `status-banner` gồm 4 tone, icon khác hình theo tone, tối đa một hành động. Banner chặn bán hoặc danger không đóng được. Hiện tối đa 2 banner, còn lại gộp "+N thông báo" (mở `Sheet`). Thông báo qua `aria-live="polite"`. Thứ tự ưu tiên 11 mức. Dữ liệu lấy từ `reporting.notices()`, web chỉ ánh xạ `code` sang nội dung.
- UX-DR9: `empty-state` (một câu + tối đa một hành động). `otp-input` 6 ô, dán mã tự điền, `autocomplete="one-time-code"`, đủ 6 số tự gửi. `google-signin-button`. Toast `Sonner` không dùng cho lỗi chặn luồng.

**Bề mặt Người mua**

- UX-DR10: Trang Sự kiện `/e/{slug}`. `event-hero` dạng stage (ảnh hoặc nền fallback gradient coral, eyebrow, tên, hàng icon ngày-giờ/địa điểm; địa điểm chạm được để mở bản đồ). Có hàng BTC và nút chia sẻ (Web Share API, fallback sao chép link). Desktop ≥ lg: 2 cột, thẻ chọn vé dính khi cuộn. Có Skeleton khi tải.
- UX-DR11: `ticket-tier-row` hiện "Còn N vé" chính xác; ≤ 10 vé thì đổi sang chữ `brand-text` đậm. Biến thể `ticket-tier-row-unavailable` (viền nét đứt; "Hết vé" / "Chưa mở bán" kèm giờ mở / "Đã đóng bán"). `quantity-stepper` bắt đầu ở 0, nút "+" chặn ở min(số còn lại, giới hạn Vé/Đơn còn lại của cả Đơn) kèm dòng giải thích. Nút có aria-label "Giảm/Tăng số vé {Hạng vé}".
- UX-DR12: `purchase-bar` dính đáy, nổi, tôn trọng safe-area. Tổng tiền cập nhật tức thì. Chưa chọn vé → disabled + "Chọn vé để tiếp tục". Sự kiện miễn phí hiện "Miễn phí" / "Đăng ký". Mọi Hạng vé hết → thay bằng thông báo "Hết vé". Có `scroll-padding-bottom` để focus không bị che.
- UX-DR13: Các trạng thái trang Sự kiện: không tìm thấy (slug sai hoặc Nháp, trả cùng 404), Tạm ngừng bán, Ẩn, Bị khóa ("Sự kiện tạm thời không nhận Đơn."), Đã hủy, Đã kết thúc. Mỗi trạng thái là một `status-banner` dưới stage, kèm stepper/"Mua" bị tắt. Availability gọi lại khi `visibilitychange`.
- UX-DR14: Màn đăng nhập (Google một chạm + OTP email) với các trạng thái: đã gửi mã (đếm ngược gửi lại), sai mã ("còn N lần"), hết hạn ("Gửi mã mới"), hủy Google (ở lại màn, không báo lỗi đỏ). Quay lại đúng lựa chọn qua `returnTo`.
- UX-DR15: Checkout gồm form một lần cho cả Đơn và tóm tắt Đơn. Email tự điền, SĐT tự điền nếu đã có. Lỗi hiện tại từng trường khi rời trường và khi gửi; cuộn và focus vào trường lỗi đầu tiên; `aria-describedby`. Có dòng ghi rõ thông tin được chia sẻ cho BTC. Các trạng thái: hết chỗ khi gửi (báo đúng Hạng vé, quay lại trang với số lượng hạng đó về 0), Tạm ngừng bán, gửi lỗi mạng (thử lại cùng `Idempotency-Key`, Đơn đã có thì chuyển thẳng tới Đơn).
- UX-DR16: Màn thanh toán (thay `payment-qr-card`): stage hiện số tiền, `countdown-chip` (theo `serverNow`, màu coral bình tĩnh, không đổi đỏ), mã Đơn. `recipient-trust-block` ghi "Tiền chuyển thẳng cho {BTC}". Link chính sách hoàn vé mở trong `Sheet`. Chân trang "Tickee không giữ tiền của bạn". Nút "Thanh toán" redirect toàn trang sang Gateway. Lỗi tạo link → "Chưa tạo được link thanh toán" + "Thử lại" cho cùng Đơn trong cửa sổ 60 giây.
- UX-DR17: Màn `/orders/:code`: lấy trạng thái qua REST + `useLiveResource`, không tin tham số trên URL. Các trạng thái theo `buyerStatus`: `awaiting_payment` (đang chờ), `confirming` ("Đang xác nhận thanh toán" khi đồng hồ về 0), `paid` → Thành công, `expired` → Hết hạn, `under_review` → "BTC đang kiểm tra thanh toán", `event_cancelled`. Sau ~2 phút chờ thì hiện `reassurance-line`. Kiểm tra ngay khi `visibilitychange`. Mất mạng → dòng nhỏ trấn an.
- UX-DR18: Màn Thành công: stage chứa wordmark, tên Sự kiện, "Vé của bạn đã sẵn sàng!", "Đã gửi Vé tới {email}". `ticket-card` đầu tiên chồng mép stage khoảng 30px với hiệu ứng trượt lên và rung nhẹ (tắt khi reduced motion). Mỗi Vé có "Chia sẻ Vé". Nút "Xem Vé của tôi". Thông báo `polite`.
- UX-DR19: Màn Hết hạn: "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" + dòng phụ "Nếu bạn đã chuyển tiền, đừng chuyển lại".
- UX-DR20: `ticket-card` dáng cuống vé (đường xé nét đứt + hai khuyết), khác hẳn màn thanh toán. Nhãn "Mã QR vé · đưa cho CTV ở cổng". QR tối thiểu 200×200. Đã check-in/Đã hủy → QR mờ (.25) + badge. Mở Chi tiết Vé thì giữ màn hình không tối bằng Screen Wake Lock nếu trình duyệt cho phép (không có API chỉnh độ sáng; spec 3.9).
- UX-DR21: Vé của tôi có ba nhóm (Vé còn hiệu lực · Đơn đang chờ · Lịch sử), Skeleton và empty-state không có nút khám phá. `order-card` không bao giờ có QR: Chờ thanh toán (đếm ngược + "Tiếp tục thanh toán" mở lại đúng Đơn), "BTC đang kiểm tra thanh toán" (liên hệ BTC), Đã hủy. Tự cập nhật khi trạng thái đổi.
- UX-DR22: Chi tiết Vé qua link chia sẻ (AD-29): xem được không cần đăng nhập. Vé đã check-in → QR mờ + badge. Vé đã hủy hoặc hết hiệu lực, hay link sai → `empty-state` chung, không lộ thông tin. Chủ Vé tạo lại link được (link cũ mất hiệu lực).
- UX-DR23: `social-ticket-card` 9:16 (1080×1920) trên nền stage. Không có QR, mã Vé, mã Đơn hay tên Người mua, không có hình cuống vé. Chỉ hiện với Vé hợp lệ. Spinner khi đang tạo ảnh; lỗi → toast "Chưa tạo được ảnh. Thử lại." Chia sẻ bằng Web Share API, fallback tải ảnh.
- UX-DR24: Quản trị Tingee › Yêu cầu dữ liệu: tìm người theo email hoặc SĐT, xóa dữ liệu / rút đồng ý qua `Dialog` liệt kê Vé còn hiệu lực và Đơn còn giữ liên hệ trước khi xác nhận. Báo rõ khi bị chặn (đang là Owner, còn Đơn pending). Màn đồng ý và trang chính sách dữ liệu chỉ cách gửi yêu cầu. *(12/12/2026, thay thao tác trên trang Tài khoản)*
- UX-DR25: Form báo cáo Sự kiện (chọn lý do + mô tả, yêu cầu đăng nhập). Gửi xong: "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này." Lỗi → giữ nội dung + "Thử lại".
- UX-DR26: `tickee-referral-line` ở chân trang Sự kiện và email Vé (Could).

**Màn quét CTV**

- UX-DR27: Nhận lời mời: màn xem trước (tên Sự kiện + BTC) + "Nhận soát vé" → vào Màn quét. Link hết hạn/bị thu hồi → "Link mời đã hết hạn. Liên hệ BTC để nhận link mới."
- UX-DR28: Quyền camera: màn giải thích có nút "Bật camera" trước khi trình duyệt hỏi. Bị từ chối → hướng dẫn bật lại theo Safari iOS/Chrome Android, kèm nút "Tra tay".
- UX-DR29: `scanner-viewport`: camera chạy liên tục. Nhận được QR thì khóa quét cho tới khi kết quả đóng. Đỉnh màn hiện tên Sự kiện + số đã check-in, đáy có nút "Tra tay" ở vùng ngón cái.
- UX-DR30: `scan-result-overlay` phủ toàn màn hình. Xanh (`scan-success`, icon tích tròn 96px, "Thành công", "{tên} · Vé k/N · {Hạng vé}") tự đóng sau ~1,5 giây kèm tiếng bíp nhẹ. Đỏ (`scan-danger`, icon X bát giác, "Đã check-in lúc HH:MM · bởi {người}" hoặc "Vé không hợp lệ" + một dòng lý do) có âm thanh, giữ tới khi chạm, nút "Chạm để quét tiếp". Kết quả trung tính "Bạn vừa check-in Vé này". Đọc bằng `aria-live="assertive"`. Reduced motion → hiện tức thì.
- UX-DR31: `offline-banner` cố định trên cùng, không đóng được: "Mất kết nối — chưa quét được". Camera tạm dừng (khung mờ 50% + "Camera tạm dừng · tự thử lại"), tự thử lại cùng `scanId` (timeout 3 giây), tự ẩn khi có mạng.
- UX-DR32: `manual-lookup` dạng `Sheet` từ dưới lên. Ô tìm tự focus, nhãn luôn hiện "SĐT hoặc email Người mua". Kết quả hiện khi gõ (debounce ~200ms) và có dòng "N Vé khớp". Mỗi hàng gồm tên, Hạng vé · Vé k/N, badge, nút "Check-in" (hàng đã check-in không có nút). Không bao giờ hiện QR hay SĐT. Không có kết quả → "Không tìm thấy Vé khớp."
- UX-DR33: Màn hết quyền: "Bạn không còn quyền soát vé cho Sự kiện này." (thêm "Sự kiện đã kết thúc." khi đúng lý do đó), hiện ở lượt quét kế tiếp.

**Dashboard BTC**

- UX-DR34: Khung điều hướng responsive. ≥ lg dùng `dashboard-sidebar` (stage, BTC switcher ở đầu, mục đang chọn có thanh coral 3px; mục chỉ dành cho Owner bị ẩn với Admin). md–lg thì sidebar thu thành icon. < md dùng `bottom-tab-bar` (Sự kiện · Cần xử lý (badge realtime) · Quét vé · Thêm → `Sheet`). Tabs cấp Sự kiện: Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Cài đặt.
- UX-DR35: Tổng quan Sự kiện: banner ở đầu; hàng số liệu gồm 2 `stat-card` (doanh thu; check-in đã vào/tổng, có thanh tiến độ) và `needs-action-card` (link sang tab Đơn đã lọc Cần xử lý); `recent-orders-block` hiện 5 Đơn mới nhất, realtime (< md hiển thị dạng thẻ). Mất mạng → toast một lần + nhãn "Cập nhật lúc HH:MM".
- UX-DR36: `wizard-stepper` tạo Sự kiện 4 bước (Thông tin → Hạng vé → Form mua → Xem trước & mở bán). Quay lại không mất dữ liệu, "Lưu nháp" ở mọi bước. Trên mobile hiện "Bước 2/4 · Hạng vé". Bước 4 liệt kê điều kiện còn thiếu theo `publishReadiness`, kèm link sửa nhanh. "Mở bán" chỉ bật khi đủ điều kiện, mở bán xong thì có link + "Sao chép link".
- UX-DR37: Tab Đơn: bảng (< md là danh sách thẻ), phân trang (không cuộn vô hạn), bộ lọc "Cần xử lý", xuất CSV. Empty-state: "Chưa có Đơn nào. Gửi link Sự kiện để bắt đầu bán." + "Sao chép link".
- UX-DR38: Hàng Cần xử lý (cấp BTC, có badge số) và `needs-action-row`: badge loại + mã Đơn + Người mua + số nhận/số Đơn (phần chênh tô `danger-text`) + tên Sự kiện. Mở ra `Sheet` chi tiết (giao dịch, Đơn liên quan, nhật ký). Thao tác theo loại; xong thì hàng rời hàng đợi + toast nêu kết quả. Trống → "Không có gì cần xử lý."
- UX-DR39: Tab Check-in: `checkin-progress` theo từng Hạng vé (realtime), link mời CTV chung ("Sao chép link", tạo link mới), danh sách CTV có "Thu hồi"/"Khôi phục", trạng thái link còn hạn/hết hạn.
- UX-DR40: Các trạng thái dashboard: Chờ duyệt Closed Beta, Closed Beta bị thu hồi, chưa liên kết tài khoản (Owner thấy "Liên kết ngay", Admin thấy "Nhờ Owner…"), key Tingee sai hoặc không còn dùng được (Owner thấy "Nhập lại key", Admin thấy "Nhờ Owner cập nhật key Tingee."), chưa có tài khoản trên Tingee (hướng dẫn đăng ký; Tingee chưa liên kết ngân hàng nào → `empty-state` + "Tải lại"), Token dưới ngưỡng/chạm hạn mức, mất quyền Google Sheets, BTC/Sự kiện bị khóa, Đã hủy kèm "{n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền", đã hoàn tay hết. Admin mở URL dành cho Owner → empty-state "Chỉ Owner xem được mục này." Bị xóa khỏi BTC giữa phiên → `Dialog` rồi chuyển BTC.
- UX-DR41: Form Hạng vé có lỗi tại trường "Tối thiểu {n} — đã bán và đang giữ chỗ." và kiểm giá ≥ 2.000đ. Sửa thời gian/địa điểm khi đã phát Vé → `Dialog` báo sẽ gửi email cho Người mua. "Hủy Sự kiện" yêu cầu gõ tên Sự kiện.
- UX-DR42: Trang "Bảo mật tài khoản" bật/tắt 2FA (QR, khóa nhập tay, mã khôi phục); màn nhập mã TOTP khi API trả `TOTP_REQUIRED`; màn xác nhận lại (TOTP hoặc OTP email) khi API trả `REAUTH_REQUIRED` (bổ sung theo Architecture, sửa theo Sprint Change Proposal 30/10/2026).

**Landing và Quản trị Tingee**

- UX-DR43: Landing `/`: `landing-hero` (stage, display title có cụm từ nhấn coral, 4 `value-tile`, CTA "Đăng ký Closed Beta" → đăng nhập → tạo BTC; đã có BTC thì CTA thành "Vào dashboard"), các section theo hành trình BTC, CTA cuối trang.
- UX-DR44: Quản trị Tingee (desktop, shadcn mặc định): hàng duyệt Closed Beta (Duyệt/Thu hồi qua `Dialog` nêu hậu quả), danh sách báo cáo vi phạm, `Dialog` khóa (chọn khóa Sự kiện hay BTC, lý do bắt buộc), chi tiết có badge "Bị khóa" + nhật ký, mở khóa, nút Hủy Sự kiện ở chi tiết Sự kiện đang bị khóa (`Dialog` nêu số Vé, số Người mua nhận email, lý do bắt buộc), Yêu cầu dữ liệu (UX-DR24), requeue dead-letter.

**Accessibility và responsive (áp dụng cho mọi story UI)**

- UX-DR45: WCAG 2.2 AA. Focus ring 2px `ring` dùng `:focus-visible`. Vùng chạm ≥ 24px. Không chỉ dựa vào màu. Nhãn form luôn hiển thị. Dùng tốt ở 200% chữ và 320px không cuộn ngang. `lang="vi"`. Tôn trọng `prefers-reduced-motion`. Đếm ngược chỉ thông báo ở mốc 5 phút và 1 phút.
- UX-DR46: Ràng buộc tương tác: một hành động chính mỗi màn, đặt ở vùng ngón cái. Không thao tác chỉ-hover. Cấm carousel tự chạy, cuộn vô hạn, kéo-thả, modal chồng modal, xác nhận "Bạn có chắc?" cho thao tác không phá hủy. Sao chép luôn kèm toast "Đã sao chép".

### FR Coverage Map

| FR | Epic | Ghi chú |
|---|---|---|
| FR-1 | E1 | Đăng ký/đăng nhập Google + OTP email; 2FA ở E2; Đặt lại TOTP ở E7 (Story 7.7) |
| FR-2 | E2, E10 | BTC, Owner, chuyển BTC (E2); Thành viên Sự kiện, lời mời theo Sự kiện, chuyển quyền Owner qua email (E10, thay phần Admin của E2) |
| FR-3 | E3 | Đăng nhập khi bấm Mua, giữ lựa chọn |
| FR-4 | E2, E10 | Ma trận quyền; áp dụng xuyên suốt mọi epic; giới hạn IP `/admin` ở Story 4.7. Từ E10: quyền theo từng Sự kiện, bỏ vai Admin |
| FR-5 | E2 | Kết nối tài khoản Tingee của BTC, chọn tài khoản nhận tiền |
| FR-6 | — | BTC làm KYC trực tiếp với Tingee, Tickee không tham gia; không có story |
| FR-7 | E2 | Tạo/sửa/ẩn Sự kiện, kết thúc (hủy ở E7); ảnh Sự kiện ở Story 4.8 |
| FR-8 | E2 | Hạng vé |
| FR-9 | E2 | Form mua vé; trường dựng sẵn ngoài MVP |
| FR-10 | E2 | Trang Sự kiện công khai, OG; OG đúng ảnh ở Story 4.8, đo 4G ở Story 5.8 |
| FR-11 | E3 | Sự kiện miễn phí |
| FR-12 | E3 | Đơn nhiều Vé, nhiều Hạng vé |
| FR-13 | E3 | Không bán quá số suất |
| FR-14 | E3 | Giữ chỗ 15 phút, hết hạn, tiền về muộn |
| FR-15 | E4 | Tạm ngừng bán theo trạng thái dịch vụ (`sellability` dựng ở E2) |
| FR-16 | E3 | Thanh toán qua Gateway |
| FR-17 | E3 | Đã bị AD-6 thay (mọi thanh toán qua Gateway) |
| FR-18 | E3 | Tự chuyển Thành công |
| FR-19 | E3 | IPN đủ 7 nhánh AD-7 |
| FR-20 | E4 | Đối soát bù |
| FR-21 | E4 | Xử lý Cần xử lý (mục được tạo từ E3) |
| FR-22 | E3 | Vé, Mã QR vé, Vé của tôi, link chia sẻ |
| FR-23 | E3 | Email Vé |
| FR-24 | E3 | Vé sau khi Sự kiện kết thúc |
| FR-25 | E8 | Social Ticket Card (Should) |
| FR-26 | E5, E10 | Mời/thu hồi CTV (E5); CTV là Thành viên Sự kiện bộ Soát vé, người có Quản lý CTV mời và thu hồi (Story 10.3) |
| FR-27 | E5 | Quét Mã QR vé |
| FR-28 | E5 | Check-in một lần, song song |
| FR-29 | E5 | Tra tay |
| FR-30 | E5 | Check-in realtime |
| FR-31 | E3 + E6 | E3: doanh thu + Đơn gần đây; E6: tab Đơn, CSV |
| FR-32 | E6 | Google Sheets |
| FR-33 | E7 | Hủy Sự kiện, danh sách hoàn tiền |
| FR-34 | E4 | Token, ngưỡng cảnh báo |
| FR-35 | E7 | Báo cáo, khóa/mở khóa, hủy Sự kiện bị khóa |
| FR-36 | E8 | Dòng giới thiệu Tickee (Could) |
| FR-37 | E2 | Duyệt Closed Beta (thu hồi → Tạm ngừng bán ở E4) |
| FR-38 | E7 | Xử lý yêu cầu xóa dữ liệu, rút đồng ý |

Phủ 37/38 FR (FR-6 do Tingee đảm nhận).

**Phụ thuộc giữa các epic:**
- E1 → E2 → E3 → E4 (tuần tự).
- E5 chỉ dựa trên E1–E3.
- E6 dựa trên E3 và E4: Story 6.5 đồng bộ cả Đơn do `markPaid` của E4 phát (Đối soát bù, duyệt tay) và trạng thái Cần xử lý.
- E7 dựa trên E4 và E6: Story 7.1 dựa vào Đối soát bù (4.1); Story 7.2 dùng thao tác "Đã hoàn tay" (4.4) và chuẩn CSV (6.3); Story 7.4 dùng `notices` và banner của E4.
- E8 chỉ dựa trên E3.
- E9 dựa trên E4 (Story 4.7) và làm sau E5–E8, vì phải chốt nhà cung cấp hạ tầng trước. Story 9.2 cần staging của Story 9.1.

Phase 1 = E1–E4; Phase 2 = E5–E8. E7 thuộc Phase 2 về thứ tự làm, nhưng là điều kiện bắt buộc trước Sự kiện thật đầu tiên. E9 đóng không làm (06/12/2026); việc hạ tầng trước Sự kiện thật đầu tiên chưa có epic nhận (Sprint Change Proposal 12/12/2026). *(Mốc "trước Closed Beta" và "trước khi lên production" đổi thành "trước Sự kiện thật đầu tiên" từ 12/12/2026: Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí.)*

## Epic List

### Epic 1: Nền móng & Tài khoản Tickee
Người dùng đăng ký/đăng nhập bằng Google hoặc OTP email và đồng ý NĐ 13. BTC tìm hiểu Tickee qua landing. Epic dựng Structural Seed (monorepo, `packages/contracts`, khung `platform`, Tingee fake, docker-compose), design tokens "Rạp tối" và CI.
**FRs covered:** FR-1
**UX-DR chính:** UX-DR1–9, UX-DR14, UX-DR43, UX-DR45–46

### Epic 2: BTC thiết lập và mở bán Sự kiện
Owner tạo BTC, có thể bật 2FA (kèm mã khôi phục), mời Admin *(thay bởi Epic 10)*, liên kết, đặt mặc định và hủy liên kết tài khoản nhận tiền, đổi key Tingee, chuyển quyền Owner, được Quản trị Tingee duyệt Closed Beta. Sau đó tạo Sự kiện, Hạng vé, form mua, mở bán và chia sẻ link có OG preview.
**FRs covered:** FR-2, FR-4, FR-5, FR-7, FR-8, FR-9, FR-10, FR-37
**UX-DR chính:** UX-DR10–13, UX-DR34, UX-DR36, UX-DR40–42, UX-DR44 (phần duyệt Closed Beta)

### Epic 3: Người mua mua Vé và nhận Vé ngay
Người mua chọn Vé, đăng nhập, điền form, thanh toán qua Gateway, tự thấy "Thành công", nhận email, xem "Vé của tôi" và chia sẻ Vé. Sự kiện miễn phí đi trọn luồng. IPN xử lý đủ 7 nhánh AD-7 (tạo `review_item`), Người mua thấy "BTC đang kiểm tra thanh toán". Kết thúc bằng khung dashboard tối thiểu: `stat-card` doanh thu và "Đơn gần đây" realtime (không có bộ lọc, không CSV). Test đồng thời chạy trong CI.
**FRs covered:** FR-3, FR-11, FR-12, FR-13, FR-14, FR-16, FR-18, FR-19, FR-22, FR-23, FR-24, FR-31 (một phần)
**UX-DR chính:** UX-DR15–22, UX-DR35 (một phần)

### Epic 4: Thanh toán đáng tin khi có sự cố
Đối soát bù khi IPN trễ/mất; Sự kiện tự "Tạm ngừng bán" khi BTC hết Token hoặc bị ngắt dịch vụ và tự mở lại; BTC xử lý hàng Cần xử lý; Owner theo dõi Token và nhận cảnh báo; cảnh báo giám sát NFR-10; siết cấu hình production và CI trước khi deploy (phần hạ tầng ở Epic 9); giới hạn IP cho `/admin` và ảnh Sự kiện trên object storage (chuyển từ Epic 2, E2-4). Xong E4, bốn tiêu chí hoàn thành Phase 1 đạt trên Tingee fake; phần "trên sandbox Tingee" chờ Tingee và UAT (E3-3).
**FRs covered:** FR-15, FR-20, FR-21, FR-34; FR-4, FR-7, FR-10 (một phần)
**UX-DR chính:** UX-DR38, UX-DR40 (Token, Closed Beta bị thu hồi), UX-DR7 và UX-DR10 (ảnh Sự kiện, Story 4.8)

### Epic 5: Check-in tại cổng
CTV nhận link mời, quét Vé xanh/đỏ dưới 1 giây, tra tay; Owner/Admin theo dõi check-in realtime và thu hồi CTV *(từ Epic 10: Owner và Thành viên Sự kiện có quyền tương ứng)*. Kiểm thử tải phần quét (NFR-2) và đo p95 ở staging chuyển sang Story 9.2.
**FRs covered:** FR-26, FR-27, FR-28, FR-29, FR-30
**UX-DR chính:** UX-DR27–33, UX-DR39

### Epic 6: Báo cáo Đơn và Google Sheets
Tab Đơn đầy đủ (câu trả lời form, bộ lọc, phân trang, Vé theo Hạng vé), xuất CSV, đồng bộ Google Sheets một chiều.
**FRs covered:** FR-31 (phần còn lại), FR-32
**UX-DR chính:** UX-DR35, UX-DR37, UX-DR40 (Google Sheets)

### Epic 7: Niềm tin, an toàn và vòng đời dữ liệu *(bắt buộc trước Sự kiện thật đầu tiên)*
Người mua báo cáo Sự kiện; Quản trị Tingee khóa/mở khóa Sự kiện hoặc BTC và hủy Sự kiện đang bị khóa; BTC hủy Sự kiện kèm danh sách hoàn tiền; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý. *(Story 7.7 đóng 01/12/2026; 7.5 và 7.6 viết lại 12/12/2026.)*
**FRs covered:** FR-33, FR-35, FR-38; FR-1 (một phần)
**UX-DR chính:** UX-DR24, UX-DR25, UX-DR40 (khóa, đã hủy), UX-DR41 (hủy), UX-DR44

### Epic 8: Lan truyền *(Should/Could, cắt được)*
Social Ticket Card cho Story; dòng giới thiệu Tickee ở trang Sự kiện và email Vé.
**FRs covered:** FR-25, FR-36
**UX-DR chính:** UX-DR23, UX-DR26

### Epic 9: Lên môi trường thật *(đóng không làm 06/12/2026)*
Chốt nhà cung cấp hạ tầng, email và giám sát theo pháp chế (NĐ 53/2022); staging tự deploy, production deploy theo tag, diễn tập khôi phục (NFR-4, NFR-5); email vào hộp thư chính; test hợp đồng Tingee UAT; đo uptime; kiểm thử tải NFR-3 trên staging. *(Tách từ Story 4.7 và chuyển Story 5.8 sang, 19/11/2026.)*
**FRs covered:** không có FR mới (NFR-3, NFR-4, NFR-5, NFR-10)

### Epic 10: Phân quyền theo Sự kiện
Owner mời người vào từng Sự kiện với tập quyền tự chọn; người được mời chỉ thấy và thao tác đúng Sự kiện đó. Vai Admin toàn BTC bị bỏ; CTV thành Thành viên Sự kiện chỉ có quyền Soát vé. Làm sau Story 7.5, trước Story 7.6. *(Thêm 06/12/2026, thay một phần Story 2.4, 2.14, 5.1, 5.2, 5.6.)* (Đường vào bằng lời mời thay bởi Epic 11, 09/12/2026.)
**FRs covered:** FR-2, FR-4, FR-26 (sửa đổi 06/12/2026); NFR-7
**UX-DR chính:** UX-DR34, UX-DR39, UX-DR40 (sửa theo mô hình mới; EXPERIENCE.md cập nhật 06/12/2026: bảng IA theo quyền, `event-members`, các trạng thái lời mời và thiếu quyền)
**UX-DR chính:** không có

### Epic 11: Tài khoản Thành viên do BTC tạo *(bắt buộc trước Sự kiện thật đầu tiên)*
Owner tự tạo tài khoản cho người làm cùng, gán vào từng Sự kiện với tập quyền, khóa, xóa và đặt lại mật khẩu. Quyền tự hết khi Sự kiện kết thúc. Bỏ lời mời qua email và link soát vé chung. *(Thêm 09/12/2026, thay một phần Story 10.2, 10.3, 10.5.)*
**FRs covered:** FR-1, FR-2, FR-4, FR-26, FR-32 (sửa đổi 09/12/2026); NFR-7
**UX-DR chính:** UX-DR34, UX-DR39, UX-DR40 (sửa theo EXPERIENCE.md cập nhật 09/12/2026: hai loại tài khoản, `member-accounts`, `member-account-form`, trạng thái ân hạn)

## Epic 1: Nền móng & Tài khoản Tickee

Người dùng đăng ký và đăng nhập Tài khoản Tickee bằng Google hoặc OTP email, đồng ý xử lý dữ liệu theo NĐ 13/2023, và quay lại đúng trang đang dở. Epic dựng nền móng monorepo, cấu hình, CI và hệ thống giao diện "Rạp tối" mà mọi epic sau dùng chung.

### Story 1.1: Dựng monorepo theo Structural Seed

As a thành viên đội phát triển,
I want một monorepo chạy được ngay ở local và trong CI theo đúng Structural Seed của Architecture,
So that mọi story sau có chung cấu trúc, công cụ và quy ước, không ai phải tự dựng lại.

**Acceptance Criteria:**

**Given** repo mới clone về máy có Node 26 và pnpm 12.15
**When** chạy `pnpm install` rồi `pnpm turbo build`
**Then** build thành công `apps/web` (Next.js 16.4), `apps/api` (NestJS 12.3) và `packages/contracts` (Zod 4), với TypeScript 6.0 ở chế độ strict
**And** phiên bản thư viện khớp bảng Stack của Architecture

**Given** Docker đang chạy
**When** chạy `docker compose up`
**Then** có Postgres 18 và Mailpit ở local

**Given** image `apps/api` đã build
**When** khởi động với biến môi trường vai `api`, `worker` hoặc `migrate`
**Then** vai `api` mở HTTP với `/healthz` (liveness) và `/readyz` (kiểm DB); vai `worker` khởi động pg-boss; vai `migrate` chạy migration Drizzle, khởi tạo schema `pgboss` rồi thoát với mã 0
**And** nhận `SIGTERM` thì tắt êm (`boss.stop({ graceful })`)

**Given** thiếu hoặc sai một biến môi trường bắt buộc
**When** khởi động bất kỳ vai nào
**Then** tiến trình dừng ngay với thông báo nêu đúng tên biến (schema Zod của `config`), không in giá trị secret

**Given** mã nguồn `apps/api/src`
**When** xem cấu trúc thư mục
**Then** có `modules/`, `flows/`, `platform/` (db + tx, config, logging) theo Structural Seed; `platform/db` cung cấp `db.transaction(async (tx) => …)` với READ COMMITTED và PK UUIDv7 (`uuidv7()` của PG 18)
**And** migration dùng role `tickee_migrator`, app dùng role `tickee_app`; drizzle-kit bỏ qua schema `pgboss`

**Given** một request bất kỳ tới api
**When** request được log
**Then** log là JSON pino kèm `x-request-id`, và SĐT/email bị che (NFR-8)
**And** response lỗi có dạng `{ "error": { "code", "message", "details" } }`, mã lỗi khai báo trong `packages/contracts`

**Given** một PR được mở trên GitHub
**When** GitHub Actions chạy
**Then** pipeline chạy typecheck, dependency-cruiser (luật hướng phụ thuộc sinh từ sơ đồ mô-đun AD-10), Vitest với Postgres thật trong container, và build image gắn tag commit SHA
**And** một import vi phạm hướng phụ thuộc làm CI đỏ

### Story 1.2: Hệ thống giao diện "Rạp tối" và khung web

As a người dùng Tickee,
I want giao diện nhất quán, dễ đọc trên điện thoại, theo sáng/tối của máy hoặc tự chọn (đổi 02/11/2026),
So that mọi màn hình đều quen thuộc và dễ dùng.

**Acceptance Criteria:**

**Given** `apps/web` với shadcn/ui và Tailwind 4
**When** mở bất kỳ trang nào
**Then** biến CSS shadcn ánh xạ đúng bảng Colors của DESIGN.md cho light và dark theo theme đang dùng (chưa chọn thì theo `prefers-color-scheme`), kèm biến riêng `--stage`, `--stage-foreground`, `--stage-muted`, `--bar`, `--brand-text`, các cặp `--success/warning/danger/neutral-(text|subtle)`, `--scan-success`, `--scan-danger` (UX-DR1)
**And** có nút chuyển giao diện Sáng ↔ Tối ở header; lựa chọn lưu trên trình duyệt, chưa chọn thì theo hệ thống (đổi 02/11/2026; trước đó không có công tắc theme)

**Given** trang đã tải
**When** kiểm tra font
**Then** dùng Be Vietnam Pro 400/500/700 (`font-display: swap`) qua `--font-sans`; có đủ token typography của DESIGN.md; ô nhập 16px; số tiền định dạng "300.000đ" bằng một hàm dùng chung, hiển thị `tabular-nums` (UX-DR2)

**Given** bộ token bo góc, spacing có tên và elevation (UX-DR3)
**When** dựng các component dùng chung `button-primary`, `button-primary-on-light`, `button-secondary`, `button-destructive`, `stage-block`, `status-badge`, `status-banner`, `empty-state`
**Then** mỗi component theo đúng spec DESIGN.md và hành vi EXPERIENCE.md: nút gọi mạng hiện spinner trong nút, giữ độ rộng, chặn bấm lặp; `button-primary-on-light` ở dark mode hiện như `button-primary`; `status-badge` luôn có chữ; `status-banner` có 4 tone với icon khác hình theo tone (UX-DR6, UX-DR7, UX-DR8 phần hiển thị, UX-DR9)
**And** coral `brand` chỉ xuất hiện trên nền tối; chữ trên coral là `on-brand` (UX-DR4)

**Given** cấu trúc `apps/web`
**When** xem thư mục app
**Then** có route groups `(public)`, `(buyer)`, `(dashboard)`, `(checkin)`, `(admin)`; API client typed sinh từ `packages/contracts`; TanStack Query; `Sonner` cho toast; wordmark tạm "tickee" kèm ô vuông coral xoay 45° (UX-DR5)
**And** `apps/web` không có driver DB hay secret Tingee (AD-11)

**Given** trang dùng bàn phím hoặc trình đọc màn hình
**When** điều hướng
**Then** focus ring 2px `ring` hiện qua `:focus-visible`; `lang="vi"`; tôn trọng `prefers-reduced-motion`; dùng được ở 320px không cuộn ngang và ở 200% chữ (UX-DR45)

**Given** pipeline CI của Story 1.1
**When** chạy Playwright
**Then** có hai project mobile-first: WebKit giả lập iPhone (Safari iOS) và Chromium giả lập Android, viewport 375×667; mọi chuỗi giao diện là tiếng Việt (NFR-9)

### Story 1.3: Đăng nhập bằng OTP qua email

As a người dùng chưa có tài khoản hoặc đã có,
I want nhận mã OTP qua email để đăng ký hoặc đăng nhập,
So that tôi vào được Tickee mà không cần nhớ mật khẩu.

**Acceptance Criteria:**

**Given** màn đăng nhập
**When** tôi nhập email và bấm gửi mã
**Then** hệ thống gửi mã 6 số qua `EmailTransport` (Mailpit ở local) bằng Better Auth `emailOTP` (gắn vào NestJS qua `@thallesp/nestjs-better-auth`), và màn hiện "Mã đã gửi tới {email}" kèm đếm ngược gửi lại (FR-1, UX-DR14)
**And** bản ghi user chỉ được tạo khi OTP được xác minh đúng lần đầu, không tạo lúc gửi mã
**And** OTP lưu dạng hash, hiệu lực 5 phút, dùng một lần; gửi mã mới làm mã cũ hết hiệu lực
**And** giới hạn gửi mã: 1 lần mỗi 60 giây và tối đa 5 mã mỗi giờ cho mỗi email, kèm giới hạn theo IP (tối đa 20 mã mỗi giờ), đếm trong Postgres; vượt giới hạn hiện "Bạn đã yêu cầu quá nhiều mã. Thử lại sau {n} phút." (NFR-6)
**And** một email nhập sai hơn 15 lần trong 24 giờ thì bị khóa cả gửi mã lẫn xác minh mã tới khi lần sai cũ nhất ra khỏi cửa sổ 24 giờ; API trả `OTP_LOCKED`, màn hiện "Bạn đã nhập sai quá nhiều lần. Thử lại sau {n} giờ." (NFR-6)

**Given** ô `otp-input` 6 ô
**When** tôi dán cả mã vào ô đầu hoặc trình duyệt tự điền (`autocomplete="one-time-code"`)
**Then** cả 6 ô được điền và tự gửi khi đủ 6 số (UX-DR9)

**Given** tôi nhập sai mã
**When** gửi mã
**Then** ô hiện "Mã chưa đúng, còn N lần"; sau 5 lần sai mã bị vô hiệu
**And** mã hết hạn hiện "Mã đã hết hạn" kèm nút "Gửi mã mới"

**Given** lần đầu đăng nhập của một email mới
**When** OTP đúng
**Then** tôi phải đồng ý điều khoản xử lý dữ liệu cá nhân theo NĐ 13/2023 trước khi tài khoản được dùng, và thời điểm đồng ý được lưu (FR-3, NFR-8)
**And** chưa đồng ý thì mọi API ngoài màn đồng ý và đăng xuất trả `CONSENT_REQUIRED`; bấm "Không đồng ý" thì đăng xuất, quay về trang trước với thông báo "Bạn cần đồng ý để dùng Tickee."

**Given** OTP đúng
**When** đăng nhập thành công
**Then** session lưu DB; cookie `httpOnly`, `Secure`, `SameSite=Lax` trên domain cha; API ở `api.<domain>` chỉ cho CORS từ origin web (AD-19)
**And** tôi được chuyển về đúng `returnTo` trong URL nếu có (chỉ chấp nhận đường dẫn nội bộ), không thì về trang chủ

**Given** đã đăng nhập
**When** tôi bấm "Đăng xuất" ở menu tài khoản
**Then** session bị hủy ở server và cookie bị xóa

### Story 1.4: Đăng nhập bằng Google

As a người mua đang vội,
I want đăng nhập một chạm bằng Google,
So that tôi không phải chờ mã email.

**Acceptance Criteria:**

**Given** màn đăng nhập
**When** xem bố cục
**Then** có `google-signin-button` "Tiếp tục với Google" ở trên, ngăn với ô email OTP bằng `Separator` "hoặc" (UX-DR9)

**Given** tôi bấm "Tiếp tục với Google" và đồng ý trên Google
**When** quay về Tickee
**Then** tôi được đăng nhập và chuyển về đúng `returnTo`
**And** tài khoản mới vẫn phải đồng ý NĐ 13 như Story 1.3

**Given** email Google trùng email đã đăng ký bằng OTP
**When** đăng nhập bằng Google
**Then** vẫn là cùng một Tài khoản Tickee, không tạo bản ghi user thứ hai (FR-1)
**And** chiều ngược lại (đăng ký Google trước, sau đó dùng OTP) cũng ra cùng tài khoản
**And** chỉ tự liên kết khi Google trả `email_verified = true`; email chưa xác minh thì từ chối đăng nhập Google với thông báo "Email Google chưa được xác minh. Hãy dùng mã qua email.", không tạo hay nối tài khoản
**And** Tickee không lưu token của Google (`access_token`, `refresh_token`, `id_token` luôn null); `users.name` lấy theo Google

**Given** tôi hủy giữa chừng trên màn Google
**When** quay về Tickee
**Then** tôi ở lại màn đăng nhập, không có thông báo lỗi đỏ (UX-DR14)

## Epic 2: BTC thiết lập và mở bán Sự kiện

Owner tạo BTC, có thể bật 2FA, mời Admin, liên kết tài khoản nhận tiền và được Quản trị Tingee duyệt vào Closed Beta. Owner/Admin tạo Sự kiện, Hạng vé, form mua vé, mở bán và chia sẻ trang Sự kiện công khai có OG preview. Epic dựng guard quyền, audit, cách ly BTC và nguồn trạng thái bán mà mọi epic sau dựa vào.

### Story 2.1: Tạo BTC và khung dashboard

As a người dùng đã đăng nhập,
I want tạo BTC của mình và vào dashboard với vai Owner,
So that tôi bắt đầu chuẩn bị bán Vé cho CLB.

**Acceptance Criteria:**

**Given** tôi đã đăng nhập và chưa thuộc BTC nào
**When** tôi nhập tên BTC (và kênh liên hệ BTC) rồi bấm "Tạo BTC"
**Then** hệ thống tạo `organizations` và `members` (role `owner`) trong một transaction; unique index một phần bảo đảm mỗi BTC có đúng một Owner (FR-2, AD-26)
**And** `audit.record(tx, …)` ghi actor, `organization_id`, hành động, đối tượng, tên trường đổi, không ghi giá trị PII; role `tickee_app` không có UPDATE/DELETE trên `audit_events` (AD-18)

**Given** `platform` khai báo cổng `AccessResolver` và decorator `@RequirePermission(perm)`, `organizer` cài đặt cổng
**When** một request tới `/v1/orgs/:orgId/…`
**Then** guard dựng `ctx = { userId, organizationId, role, assignedEventIds, stepUpAt }` trước controller; ma trận quyền FR-4 và enum quyền khai báo một lần trong `packages/contracts`
**And** người không phải thành viên nhận `NOT_A_MEMBER`, sai vai nhận `FORBIDDEN_ROLE` (FR-4)

**Given** dữ liệu của hai BTC khác nhau
**When** chạy bộ test cách ly trong CI
**Then** bộ test đi qua mọi route có `@RequirePermission` và khẳng định thành viên BTC A không đọc hoặc ghi được dữ liệu BTC B; mọi bảng thuộc BTC có `organization_id NOT NULL` và truy vấn đi qua `orgScope(ctx)` (AD-13, NFR-7)
**And** route mới thêm ở các story sau tự động nằm trong bộ test này

**Given** tôi thuộc một hoặc nhiều BTC
**When** mở dashboard
**Then** `GET /v1/me/memberships` trả vai trò ở từng BTC; ≥ `lg` có `dashboard-sidebar` với BTC switcher ở đầu; < `md` có `bottom-tab-bar` (Sự kiện · Cần xử lý · Quét vé · Thêm); `md`–`lg` sidebar thu thành icon (UX-DR34)
**And** đổi BTC trong switcher đưa về danh sách Sự kiện của BTC đó; mục chỉ dành cho Owner bị ẩn với Admin
**And** danh sách Sự kiện trống hiện `empty-state` "Chưa có Sự kiện nào." + "Tạo Sự kiện"
**And** cuối BTC switcher có mục "Tạo BTC mới", mở cùng màn tạo BTC; người đã thuộc BTC khác vẫn tạo được BTC mới và trở thành Owner của BTC đó (FR-2)

### Story 2.2: Xác thực hai lớp tự bật (TOTP)

As a người dùng Tickee (đặc biệt là Owner),
I want tự bật hoặc tắt xác thực hai lớp bằng ứng dụng TOTP,
So that người khác không vào được tài khoản của tôi chỉ bằng email.

**Acceptance Criteria:**

**Given** tôi đã đăng nhập và chưa bật 2FA
**When** mở trang "Bảo mật tài khoản" và chọn "Bật xác thực hai lớp"
**Then** thấy mã QR và khóa nhập tay, nhập mã 6 số để xác nhận (Better Auth `twoFactor`, `allowPasswordless: true`); không ai bị buộc bật, kể cả Owner (FR-1, NFR-6, UX-DR42)
**And** Owner chưa bật 2FA thấy gợi ý bật trong dashboard, nhưng không bị chặn thao tác

**Given** tôi vừa bật 2FA thành công
**When** màn xác nhận hiện
**Then** hệ thống sinh 10 mã khôi phục dùng một lần (DB chỉ lưu hash), hiện một lần duy nhất kèm nút "Tải xuống" và "Sao chép", và yêu cầu tôi xác nhận "Tôi đã lưu mã khôi phục" trước khi tiếp tục
**And** session hiện tại coi như đã qua lớp hai; các session khác của tôi phải nhập mã ở request kế tiếp

**Given** tài khoản đã bật 2FA
**When** đăng nhập bằng Google hoặc OTP email
**Then** mọi request ngoài danh sách miễn trả `TOTP_REQUIRED` cho tới khi nhập đúng mã TOTP hoặc mã khôi phục; hiệu lực tới hết session; web hiện màn nhập mã, nhập đúng thì tiếp tục thao tác dở (AD-26)
**And** sai mã thì báo lỗi tại ô, không mất thao tác
**And** sai 5 lần liên tiếp thì khóa xác minh 15 phút theo user; ghi audit

**Given** luật `TOTP_REQUIRED`
**When** session chưa qua lớp hai gọi API
**Then** các endpoint sau được miễn: nhập mã (step-up), dùng mã khôi phục, đăng xuất, `GET /v1/identity/me`; danh sách miễn khai báo một chỗ trong `packages/contracts` và có test

**Given** tài khoản đã bật 2FA
**When** chọn "Tắt xác thực hai lớp" và nhập đúng mã TOTP hoặc mã khôi phục
**Then** 2FA tắt, secret và mã khôi phục bị xóa, email báo cho tôi, audit ghi lại

**Given** tôi mất thiết bị TOTP
**When** nhập một mã khôi phục ở màn nhập mã
**Then** qua được lớp hai, mã đó hết hiệu lực, 2FA cũ bị gỡ, tôi được đưa tới trang Bảo mật tài khoản để bật lại; audit ghi lại và email báo cho tôi

**Given** tài khoản chưa bật 2FA
**When** dùng Tickee ở bất kỳ vai nào
**Then** không bị hỏi TOTP (riêng Quản trị Tingee: xem Story 2.5)

### Story 2.3: Landing BTC

As a chủ nhiệm CLB biết đến Tickee qua Tingee,
I want một trang giới thiệu nói rõ lợi ích và cho tôi đăng ký Closed Beta,
So that tôi quyết định thử Tickee trong vài giây.

**Acceptance Criteria:**

**Given** khách mở `/`
**When** trang tải
**Then** hiện `landing-hero` (stage, tiêu đề `display` có một cụm từ nhấn coral, 4 `value-tile`: tiền về thẳng tài khoản, phí thấp, tạo trong vài phút, tự khớp giao dịch), các section theo hành trình BTC, và CTA cuối trang (UX-DR43)

**Given** khách chưa đăng nhập
**When** bấm "Đăng ký Closed Beta"
**Then** vào màn đăng nhập với `returnTo` là màn tạo BTC; đăng nhập xong vào thẳng màn tạo BTC (Story 2.1)
**And** đã đăng nhập nhưng chưa có BTC thì bỏ qua đăng nhập, vào thẳng màn tạo BTC

**Given** người dùng đã thuộc ít nhất một BTC
**When** mở `/`
**Then** CTA đổi thành "Vào dashboard"

### Story 2.4: Mời và xóa Admin

> **Thay bởi Epic 10 (06/12/2026):** vai Admin toàn BTC không còn. Mời người theo từng Sự kiện ở Story 10.2; mã lời mời Admin bị gỡ ở Story 10.5. AC dưới đây giữ làm lịch sử.

As a Owner,
I want mời người khác làm Admin và xóa họ khi cần,
So that tôi có người cùng quản lý Sự kiện mà không giao quyền tiền.

**Acceptance Criteria:**

**Given** tôi là Owner ở trang Thành viên
**When** tôi nhập email và bấm "Mời"
**Then** hệ thống tạo lời mời có token ngẫu nhiên (DB lưu hash) và hạn dùng, enqueue job gửi email bằng chính `tx` (pg-boss, `fromDrizzle(tx)`, payload chỉ chứa id, handler idempotent, hết retry vào dead-letter) (FR-2, AD-12)
**And** audit ghi thao tác mời

**Given** người được mời mở link
**When** họ đăng nhập (bất kỳ cách nào) bằng tài khoản có cùng email với lời mời và bấm nhận
**Then** họ thành `member` role `admin` của BTC; lời mời hết hiệu lực; audit ghi lại
**And** link hết hạn, đã dùng hoặc sai email hiện thông báo rõ, không tạo thành viên

**Given** tôi là Owner
**When** tôi xóa một Admin
**Then** bản ghi thành viên bị xóa, audit ghi lại; request kế tiếp của người đó vào BTC nhận `NOT_A_MEMBER`
**And** web của người đó hiện `Dialog` "Bạn không còn là thành viên của {BTC}." rồi chuyển sang BTC khác hoặc Vé của tôi (UX-DR40)

**Given** tôi là Admin
**When** tôi mở URL trang Thành viên
**Then** thấy `empty-state` "Chỉ Owner xem được mục này." + nút về Tổng quan; API trả `FORBIDDEN_ROLE` (FR-4)

### Story 2.5: Quản trị Tingee duyệt BTC vào Closed Beta

As a Quản trị Tingee,
I want duyệt hoặc thu hồi trạng thái Closed Beta của BTC,
So that chỉ BTC được tin cậy mới bán được Vé có phí khi chưa có KYC.

**Acceptance Criteria:**

**Given** tài khoản có cờ `platform_admin`
**When** truy cập `/v1/admin/*` hoặc `/admin` của web
**Then** API yêu cầu step-up TOTP cho mỗi session (tài khoản Quản trị Tingee chưa bật 2FA thì phải bật trước khi vào `/admin`); mọi lần đọc dữ liệu qua `platformAdminScope` đều ghi audit (FR-4, AD-26)
**And** tài khoản không có cờ nhận `FORBIDDEN_ROLE`

**Given** cần cấp hoặc thu hồi quyền Quản trị Tingee
**When** người vận hành chạy lệnh CLI `pnpm --filter api admin:grant <email>` hoặc `admin:revoke <email>` (chạy bằng role DB `migrate`, không có trên web)
**Then** cờ `platform_admin` được bật/tắt cho đúng user theo email; audit ghi người chạy lệnh, thời điểm, user bị đổi; không có UI hay API nào tự cấp quyền này

**Given** BTC mới tạo
**When** xem trạng thái
**Then** `closed_beta_status` = chờ duyệt; dashboard BTC hiện `status-banner` warning "Chờ duyệt Closed Beta" + hướng dẫn liên hệ Tingee, không đóng được (FR-37, UX-DR40)
**And** banner lấy từ `reporting.notices(scope)`, trả `[{code, severity, blocking, dismissible, scope, audience, data, version}]`; enum `code` và thứ tự ưu tiên khai báo trong `packages/contracts`; web chỉ ánh xạ `code` sang nội dung, hiện tối đa 2 banner, còn lại gộp "+N thông báo" mở `Sheet` (AD-34, UX-DR8)

**Given** màn "Duyệt Closed Beta" của Quản trị Tingee
**When** bấm "Duyệt" một BTC
**Then** `closed_beta_status` = đã duyệt, banner biến mất ở dashboard BTC; audit ghi lại
**And** hàng chờ rỗng hiện `empty-state` "Không có BTC chờ duyệt." (UX-DR44)

**Given** BTC đã được duyệt
**When** Quản trị Tingee bấm "Thu hồi" và xác nhận trong `Dialog` "Sự kiện có phí của {BTC} sẽ Tạm ngừng bán."
**Then** `closed_beta_status` = đã thu hồi; dashboard BTC hiện banner danger không đóng được; audit ghi lại (FR-37)

*(E2-4, 09/11/2026: giới hạn dải IP `ADMIN_ALLOWED_CIDRS` và trusted proxy chuyển sang Story 4.7; "Đặt lại TOTP" chuyển sang Story 7.7.)*

### Story 2.6: Liên kết tài khoản nhận tiền

As a Owner,
I want kết nối tài khoản Tingee của CLB và chọn tài khoản nhận tiền,
So that tiền vé chuyển thẳng vào tài khoản của tôi.

**Acceptance Criteria:**

**Given** mô-đun `tingee` là nơi duy nhất gọi Tingee
**When** gọi `POST /v1/get-va-paging`
**Then** adapter nhận credential của BTC làm tham số, ký request (`yyyyMMddHHmmssSSS` UTC+7, HMAC-SHA512), timeout có giới hạn, đổi mã lỗi Tingee thành lỗi miền (`TINGEE_CREDENTIAL_INVALID`, `MERCHANT_SUSPENDED`, `PAYMENT_PROVIDER_UNAVAILABLE`) (AD-9)
**And** env chỉ có `TINGEE_BASE_URL` và `TINGEE_CREDENTIAL_KEYS`; Tingee fake ở `apps/api/test/tingee-fake` có nhiều cặp key, mỗi cặp một danh sách tài khoản; mọi test tự động (trừ test hợp đồng) dùng fake

**Given** tôi là Owner ở trang Tài khoản nhận tiền, BTC chưa kết nối Tingee
**When** tôi nhập Client ID và Secret Token rồi bấm "Kết nối"
**Then** server gọi Tingee ngoài transaction DB (AD-5); key đúng thì lưu credential (Secret Token mã hóa AES-256-GCM, khóa có phiên bản) và hiện danh sách tài khoản `active` của BTC trên Tingee (ngân hàng, 4 số cuối, tên chủ tài khoản)
**And** key sai → lỗi tại chỗ "Client ID hoặc Secret Token không đúng." và không lưu gì; Tingee tạm lỗi → "Tingee tạm lỗi, thử lại sau ít phút." + "Thử lại", dữ liệu đã nhập giữ nguyên
**And** Secret Token không bao giờ trả về trình duyệt hay ghi log; Client ID hiện dạng che

**Given** danh sách tài khoản đã hiện
**When** tôi chọn một tài khoản và bấm "Dùng tài khoản này"
**Then** `organizer` lưu tài khoản nhận tiền (VA, ngân hàng, 4 số cuối, tên chủ tài khoản); tài khoản đầu tiên của BTC thành mặc định; dashboard hết banner "Chưa liên kết"; trang hiện thẻ tài khoản đã liên kết; audit ghi lại (không ghi giá trị)
**And** tài khoản VietinBank (`970415`) hiện mờ kèm "Chưa hỗ trợ VietinBank", không chọn được; API cũng từ chối với `BANK_NOT_SUPPORTED` (AD-6)
**And** Tingee chưa có tài khoản nào → `empty-state` "Tài khoản Tingee của bạn chưa liên kết tài khoản ngân hàng nào." + link tới portal Tingee + "Tải lại"

**Given** BTC đã có tài khoản nhận tiền
**When** Owner mở trang
**Then** thấy URL IPN riêng của BTC (`/v1/payments/tingee/ipn/{ipnKey}`) với nút "Sao chép" và các bước cấu hình cổng thanh toán trên portal Tingee: dán URL IPN, chọn mọi tài khoản đã liên kết trong "Các tài khoản cho phép thanh toán"

**Given** BTC đã có tài khoản nhận tiền
**When** Owner bấm "Thêm tài khoản" và chọn một tài khoản khác trong danh sách
**Then** tài khoản được thêm (không phải mặc định); tài khoản đã liên kết hiện "Đã liên kết" thay cho nút; chọn lại VA đang liên kết → `PAYOUT_ACCOUNT_ALREADY_LINKED`

**Given** BTC có nhiều tài khoản
**When** Owner bấm "Đặt làm mặc định" ở một tài khoản
**Then** tài khoản đó thành mặc định (badge "Mặc định"), tài khoản cũ thôi là mặc định; Đơn mới nhận tiền vào tài khoản mặc định; audit ghi lại

**Given** BTC đã có tài khoản nhận tiền
**When** Owner bấm "Hủy liên kết" và xác nhận trong `Dialog` nêu hậu quả
**Then** Tickee ngừng dùng tài khoản (gỡ mềm, không gọi Tingee); tài khoản mặc định bị hủy thì tài khoản liên kết sớm nhất còn lại thành mặc định; hủy hết thì banner "Chưa liên kết" hiện lại; trang nhắc bỏ chọn tài khoản đó trên portal Tingee

**Given** BTC đã từng liên kết tài khoản (kể cả đã hủy hết)
**When** Owner mở trang
**Then** không có "Dùng key khác"; API từ chối gửi key với `PAYOUT_ACCOUNT_ALREADY_LINKED` (đổi key là Story 2.13)

**Given** BTC chưa có tài khoản Tingee
**When** Owner mở trang
**Then** thấy hướng dẫn ngắn: đăng ký tài khoản merchant Tingee, liên kết tài khoản ngân hàng, lấy API key, kèm link tới Tingee

**Given** BTC chưa có tài khoản nhận tiền
**When** Owner hoặc Admin xem dashboard
**Then** Owner thấy banner danger "Liên kết tài khoản nhận tiền để bán Vé có phí." + "Liên kết ngay"; Admin thấy "Nhờ Owner liên kết tài khoản nhận tiền."; Admin mở trang Tài khoản nhận tiền nhận `empty-state` "Chỉ Owner xem được mục này."; API trả `FORBIDDEN_ROLE` (FR-4)

### Story 2.7: Tạo Sự kiện nháp

As a Owner hoặc Admin,
I want tạo Sự kiện với đầy đủ thông tin và chính sách hoàn vé,
So that tôi chuẩn bị trang bán vé cho giải đấu.

**Acceptance Criteria:**

**Given** tôi bấm "Tạo Sự kiện"
**When** mở `wizard-stepper` bước 1 "Thông tin"
**Then** tôi nhập tên, thời gian bắt đầu/kết thúc, địa điểm, mô tả và chính sách hoàn vé; "Lưu nháp" ở mọi bước; quay lại bước trước không mất dữ liệu; mobile hiện "Bước 1/4 · Thông tin" (FR-7, UX-DR36)

*(E2-4: ảnh Sự kiện, tách thành 2.7-b khi build, chuyển sang Story 4.8.)*

**Given** lưu Sự kiện
**When** dữ liệu được ghi
**Then** `events` có `organization_id`, slug duy nhất, `status` = `draft`, thời gian `timestamptz`; `effective_end_at` = max(23:59:59 ngày kết thúc, giờ kết thúc + 6 giờ) theo `Asia/Ho_Chi_Minh` (AD-14, NFR-12)
**And** audit ghi việc tạo

**Given** danh sách Sự kiện của BTC
**When** đã có Sự kiện
**Then** mỗi Sự kiện là `event-card` (tên, ngày-giờ, `status-badge` "Nháp"; thumbnail có từ Story 4.8); chạm cả hàng vào tab Tổng quan của Sự kiện (UX-DR7)

**Given** Sự kiện đang `draft` hoặc slug sai
**When** ai đó gọi API công khai theo slug
**Then** trả cùng `404 EVENT_NOT_FOUND` (AD-27)

### Story 2.8: Hạng vé và tồn kho

As a Owner hoặc Admin,
I want tạo các Hạng vé với giá, số suất và thời gian bán,
So that Người mua chọn đúng loại vé tôi muốn bán.

**Acceptance Criteria:**

**Given** wizard bước 2 "Hạng vé" hoặc tab Hạng vé
**When** tôi thêm Hạng vé (tên, mô tả, giá, số suất, thời gian mở/đóng bán)
**Then** `flows.createTicketType` tạo `ticket_types` (của `event`) và `ticket_type_inventory(capacity, sold, held)` (của `ordering`) trong một transaction, có `CHECK (held >= 0 AND sold >= 0 AND sold + held <= capacity)` (FR-8, AD-2, AD-25)
**And** giá lưu `bigint` theo đồng (NFR-12)

**Given** tôi nhập giá
**When** giá > 0 và < 2.000đ
**Then** không lưu được, lỗi tại trường (AD-6, UX-DR41)

**Given** Sự kiện ở bất kỳ trạng thái nào, kể cả có Hạng vé có phí
**When** tổng số suất của các Hạng vé 0đ vượt 200 (thêm, nâng số suất, hoặc đổi Hạng vé có phí thành 0đ)
**Then** không lưu được, báo "Tối đa 200 suất miễn phí mỗi Sự kiện"; phép kiểm khóa mọi dòng tồn kho của Sự kiện `FOR UPDATE` theo thứ tự id rồi mới cộng tổng (FR-11, AD-2)

**Given** Sự kiện đã mở bán (không còn nháp)
**When** tôi tạo Hạng vé có phí hoặc đổi Hạng vé 0đ thành có phí mà BTC chưa đạt `paidSalesAllowed` (Closed Beta, tài khoản nhận tiền); hoặc xóa Hạng vé cuối cùng
**Then** không lưu được: `409 PAID_TICKET_TYPE_NOT_ALLOWED` (`details.unmet`) hoặc `409 LAST_TICKET_TYPE` (E2-3, AD-21)

**Given** Hạng vé đã có
**When** tôi đổi số suất
**Then** `flows.changeCapacity` chạy `UPDATE … SET capacity = :c WHERE … AND sold + held <= :c`; 0 dòng thì lỗi tại trường "Tối thiểu {n} — đã bán và đang giữ chỗ." (FR-8, UX-DR41)

**Given** cài đặt Sự kiện
**When** tôi đặt giới hạn Vé/Đơn
**Then** mặc định 10, lưu ở `event` (FR-12)
**And** mọi thay đổi Hạng vé được ghi audit

### Story 2.9: Cấu hình form mua vé

As a Owner hoặc Admin,
I want thêm câu hỏi riêng vào form mua vé,
So that tôi thu được thông tin cần cho giải (ví dụ "Trình độ").

**Acceptance Criteria:**

**Given** wizard bước 3 "Form mua" hoặc tab Form mua
**When** tôi xem form
**Then** có trường mặc định: Tên, SĐT (chỉ hỏi nếu tài khoản người mua chưa có), email (tự điền từ tài khoản, không sửa được) (FR-9)

**Given** tôi thêm câu hỏi riêng
**When** chọn dạng văn bản hoặc lựa chọn (nhiều phương án), đặt bắt buộc hoặc không, sắp thứ tự
**Then** câu hỏi được lưu với id ổn định; sửa nhãn về sau không làm hỏng câu trả lời của Đơn cũ (câu trả lời sẽ chụp kèm nhãn lúc đặt, AD-35)
**And** thay đổi form được ghi audit

**Given** form đã cấu hình
**When** xem trước ở bước 4
**Then** thấy form đúng như Người mua sẽ thấy

### Story 2.10: Điều kiện mở bán và mở bán Sự kiện

As a Owner hoặc Admin,
I want thấy rõ còn thiếu gì và mở bán khi đủ điều kiện,
So that tôi không bao giờ mở bán một Sự kiện chưa sẵn sàng.

**Acceptance Criteria:**

**Given** `event.publishReadiness(eventId)`
**When** gọi cho một Sự kiện
**Then** trả `[{code, satisfied}]` cho: có chính sách hoàn vé; BTC không bị khóa; và với Hạng vé > 0đ: Closed Beta đã duyệt, đã liên kết tài khoản nhận tiền, giá ≥ 2.000đ (AD-34)

**Given** wizard bước 4 "Xem trước & mở bán"
**When** còn điều kiện chưa đạt
**Then** danh sách nêu từng điều kiện thiếu kèm link sửa nhanh (vd. "Thiếu chính sách hoàn vé — chưa mở bán được." → bước 1); nút "Mở bán" tắt và có lý do hiển thị gần đó (FR-7, FR-37, UX-DR36)

**Given** mọi điều kiện đạt
**When** bấm "Mở bán"
**Then** lệnh gọi lại đúng `publishReadiness` ở server; đạt thì `events.status` `draft` → `published` bằng compare-and-set; audit ghi lại
**And** web hiện link Sự kiện + "Sao chép link" (toast "Đã sao chép")

*(`ordering.sellability` làm ở Story 2.11, spec 2.11-a; xem AC ở đó.)*

### Story 2.11: Trang Sự kiện công khai

As a người nhận link trên Zalo,
I want mở trang Sự kiện thật nhanh trên điện thoại và thấy còn bao nhiêu vé,
So that tôi quyết định mua ngay.

**Acceptance Criteria:**

**Given** `ordering.sellability(eventId)` (spec 2.11-a)
**When** gọi cho một Sự kiện không còn nháp
**Then** trả trạng thái bán theo từng Hạng vé (`on_sale` / `not_started` / `closed` / `sold_out` / `paused` / `unavailable`, kèm số còn lại) và một `eventReason` theo thứ tự ưu tiên Đã hủy > Bị khóa > Đã kết thúc > Ẩn > Tạm ngừng bán; xét: trạng thái và khóa Sự kiện, khóa BTC, Closed Beta và liên kết tài khoản (chỉ Hạng vé > 0đ), chính sách hoàn vé, cửa sổ bán, tồn kho, `payment_service_status` (chỉ Hạng vé > 0đ; stub `active` tới Epic 4) (AD-21)
**And** dùng chung luật điều kiện với `publishReadiness`, không chép luật; Closed Beta bị thu hồi làm Hạng vé có phí "Tạm ngừng bán", Hạng vé 0đ vẫn bán (FR-37)
**And** giới hạn Vé/Đơn không nằm trong `sellability` của trang công khai; tạo Đơn kiểm ở Story 3.2

**Given** Sự kiện đã mở bán
**When** mở `/e/{slug}` trên điện thoại, chưa đăng nhập
**Then** phần nội dung tĩnh SSR có cache (revalidate 30 giây, revalidate ngay khi BTC sửa Sự kiện); mục tiêu tải dưới 2 giây trên 4G (FR-10, NFR-1, AD-37; đo ở Story 5.8)
**And** `event-hero` dạng stage: ảnh hoặc nền fallback gradient coral, eyebrow, tên, hàng icon ngày-giờ ("Chủ nhật, 16/11/2026 · 07:00 – 17:00") và địa điểm (chạm mở bản đồ); dưới stage là hàng BTC; nút chia sẻ dùng Web Share API, fallback sao chép link (UX-DR10)

**Given** trang đã tải
**When** web gọi `GET /v1/events/:slug/availability` (gọi `sellability`, cache tối đa 2 giây) lúc tải và khi `visibilitychange`
**Then** mỗi `ticket-tier-row` hiện giá và "Còn N vé" chính xác; ≤ 10 vé thì chữ `brand-text` đậm; Hạng vé không bán được dùng `ticket-tier-row-unavailable` với nhãn "Hết vé" / "Chưa mở bán" (kèm giờ mở) / "Đã đóng bán" (UX-DR11)

**Given** `eventReason` là Tạm ngừng bán, Ẩn, Bị khóa, Đã hủy hoặc Đã kết thúc
**When** trang hiển thị
**Then** `status-banner` tương ứng nằm dưới stage ("Sự kiện tạm dừng nhận Đơn", "Sự kiện tạm thời không nhận Đơn.", "Sự kiện đã hủy", "Sự kiện đã kết thúc"…); Người mua không bao giờ thấy banner hệ thống của BTC (UX-DR13)

**Given** chia sẻ link lên Facebook hoặc Zalo
**When** nền tảng đọc OG
**Then** preview hiện đúng tên và thời gian Sự kiện; ảnh OG do `apps/web` sinh, dùng nền gradient tới khi có ảnh Sự kiện (Story 4.8) (FR-10, AD-11)

**Given** desktop ≥ `lg`
**When** mở trang
**Then** bố cục 2 cột: trái ảnh bìa + mô tả, phải thẻ Hạng vé dính khi cuộn; trạng thái tải dùng `Skeleton` theo bố cục stage + 2 thẻ Hạng vé

**Given** slug sai hoặc Sự kiện nháp
**When** mở `/e/{slug}`
**Then** `empty-state` "Không tìm thấy Sự kiện này. Kiểm tra lại link BTC gửi bạn.", không có nút khám phá

### Story 2.12: Sửa, ẩn và kết thúc sớm Sự kiện

As a Owner hoặc Admin,
I want sửa thông tin, tạm ẩn hoặc kết thúc Sự kiện sớm,
So that tôi kiểm soát được Sự kiện khi kế hoạch thay đổi.

**Acceptance Criteria:**

**Given** Sự kiện bất kỳ trạng thái nào trừ `cancelled`
**When** tôi sửa thông tin ở Cài đặt Sự kiện
**Then** thay đổi được lưu và audit ghi danh sách trường đã đổi (FR-7, NFR-11)
**And** sửa giờ thì `effective_end_at` được tính lại, trừ khi `ended_manually_at` đã có (AD-14)

**Given** Sự kiện `published`
**When** tôi bấm "Ẩn"
**Then** `status` → `hidden` bằng compare-and-set; trang công khai vẫn mở được bằng link nhưng hiện "Sự kiện tạm dừng nhận Đơn" và không mua được; bấm "Hiện lại" thì về `published` (FR-7, AD-27)

**Given** Sự kiện đang diễn ra
**When** tôi bấm "Kết thúc" và xác nhận
**Then** `ended_manually_at` và `effective_end_at` = thời điểm bấm; từ đó `sellability` trả "Đã kết thúc"; sửa giờ về sau không đổi `effective_end_at` (FR-7, AD-14)
**And** "Đã kết thúc" không lưu thành `status` mà luôn tính từ `effective_end_at` tại thời điểm request (AD-27)

### Story 2.13: Đổi key Tingee và bảo vệ thao tác đổi nơi nhận tiền

As a Owner,
I want đổi key Tingee của CLB, và mọi thao tác đổi nơi nhận tiền đều phải xác nhận lại,
So that tiền vé về đúng tài khoản khi CLB thay key, và phiên đăng nhập bị lộ không tự đổi được nơi nhận tiền.

**Acceptance Criteria:**

*Làm thành hai spec: 2.13-a (xác nhận lại và email cảnh báo cho "Đặt làm mặc định" / "Hủy liên kết", `spec-2-13-a-xac-nhan-lai-doi-noi-nhan-tien.md`) và 2.13-b (Đổi key Tingee, `spec-2-13-b-doi-key-tingee.md`).*

**2.13-b — Đổi key Tingee:**

**Given** BTC đã từng liên kết tài khoản nhận tiền
**When** Owner bấm "Đổi key Tingee"
**Then** yêu cầu xác nhận lại ngay lúc thao tác (`REAUTH_REQUIRED`): TOTP nếu đã bật 2FA, chưa bật thì OTP email; rồi form key → danh sách tài khoản của key mới như Story 2.6; cùng quy tắc VietinBank và lỗi tại chỗ (FR-5, AD-6, AD-26)

**Given** key mới đúng và Owner chọn tài khoản (tài khoản đầu tiên thành mặc định)
**When** lưu
**Then** credential mới thành hiện hành; mọi tài khoản của credential cũ bị hủy liên kết (gỡ mềm); Đơn đã có link giữ `orders.payout_account_id` cũ, nên IPN và Đối soát bù của các Đơn đó vẫn dùng credential cũ (AD-35)
**And** credential cũ được giữ (secret vẫn mã hóa), không xóa; `ipnKey` của BTC không đổi (BTC không phải dán lại URL IPN)
**And** audit ghi người đổi, thời điểm, 4 số cuối tài khoản mặc định cũ và mới; email cảnh báo gửi Owner và mọi Admin

**Given** key mới sai hoặc Tingee lỗi
**When** lưu
**Then** key và các tài khoản cũ vẫn là hiện hành, không gián đoạn bán Vé

**2.13-a — Xác nhận lại khi đổi nơi nhận tiền:**

**Given** BTC có tài khoản nhận tiền
**When** Owner bấm "Đặt làm mặc định" hoặc "Hủy liên kết" (Story 2.6)
**Then** yêu cầu xác nhận lại như trên trước khi thực hiện; đổi tài khoản mặc định (kể cả do hủy tài khoản mặc định) gửi email cảnh báo Owner và mọi Admin kèm 4 số cuối cũ và mới

*(E2-4, 09/11/2026: AC "Đối soát bù bằng key cũ đã bị thu hồi" chuyển sang Story 4.1; "link luôn ký bằng credential hiện hành" ghi ở Story 3.4; điều kiện bật "Tạm ngừng bán" ở Story 4.2 và AD-32.)*

**Cả hai:**

**Given** Admin
**When** mở các thao tác trên
**Then** không thấy nút; API trả `FORBIDDEN_ROLE` (FR-4)

### Story 2.14: Chuyển quyền Owner

> **Thay bởi Story 10.5 (06/12/2026):** chuyển quyền Owner qua email người nhận, không còn "chọn một Admin". AC dưới đây giữ làm lịch sử.

As a Owner,
I want chuyển quyền Owner cho một Admin của BTC,
So that BTC vẫn có người chịu trách nhiệm khi tôi rời CLB hoặc muốn xóa tài khoản.

**Acceptance Criteria:**

**Given** tôi là Owner, BTC có ít nhất một Admin
**When** tôi chọn một Admin ở trang Thành viên và bấm "Chuyển quyền Owner"
**Then** yêu cầu xác nhận lại như Story 2.13; `Dialog` nêu hậu quả ("{tên} sẽ là Owner, quản lý tài khoản nhận tiền và Token. Bạn sẽ thành Admin.") và yêu cầu gõ tên BTC để xác nhận (FR-2, AD-26)

**Given** đã xác nhận
**When** gọi `MembersService.transferOwnership` của `organizer` (chỉ ghi bảng `members` của một mô-đun nên không qua `flows`, AD-25)
**Then** trong một transaction, dưới khóa BTC và sau khi kiểm lại vai trò: Owner cũ → `admin` trước, rồi Admin được chọn → `owner`; unique index "mỗi BTC đúng một Owner" vẫn đúng sau commit; audit ghi lại (FR-2, AD-26)
**And** email báo cho cả hai người và mọi Admin còn lại

**Given** BTC không có Admin nào
**When** Owner mở thao tác
**Then** thao tác bị tắt, kèm hướng dẫn "Mời một Admin trước rồi chuyển quyền." (Story 2.4)

## Epic 3: Người mua mua Vé và nhận Vé ngay

Người mua chọn Vé, đăng nhập, điền form một lần, thanh toán qua Tingee Payment Gateway và tự thấy "Thành công" cùng từng Mã QR vé. Vé đến email, nằm trong "Vé của tôi" và chia sẻ được. Sự kiện miễn phí đi trọn luồng không thanh toán. IPN xử lý đủ mọi nhánh của AD-7, không để tiền về mà im lặng. Epic kết thúc bằng khung dashboard tối thiểu để BTC thấy Đơn đầu tiên realtime.

### Story 3.1: Chọn Vé và đăng nhập khi bấm "Mua"

As a Người mua,
I want chọn số Vé theo từng Hạng vé rồi đăng nhập mà không mất lựa chọn,
So that tôi đi tiếp tới bước điền thông tin ngay.

**Acceptance Criteria:**

**Given** trang Sự kiện đang bán
**When** tôi dùng `quantity-stepper` của từng Hạng vé
**Then** stepper bắt đầu ở 0; nút "+" bị chặn ở min(số còn lại, giới hạn Vé/Đơn còn lại của cả Đơn) kèm dòng giải thích ("Tối đa 4 vé mỗi Đơn"); nút có aria-label "Giảm/Tăng số vé {Hạng vé}" (FR-12, UX-DR11)
**And** một Đơn chọn được nhiều Hạng vé

**Given** `purchase-bar` dính đáy (tôn trọng safe-area, `scroll-padding-bottom` để focus không bị che)
**When** tôi đổi số lượng
**Then** tổng tiền cập nhật tức thì; chưa chọn vé thì nút tắt kèm "Chọn vé để tiếp tục"; Sự kiện miễn phí hiện "Miễn phí" và nút "Đăng ký"; mọi Hạng vé hết thì thanh thay bằng thông báo "Hết vé" (UX-DR12)

**Given** tôi chưa đăng nhập
**When** bấm "Mua"
**Then** vào màn đăng nhập với `returnTo` mang Hạng vé và số lượng đã chọn; đăng nhập xong vào thẳng Checkout với đúng lựa chọn đó (FR-3, AD-19)
**And** đã đăng nhập thì vào thẳng Checkout

**Given** bảng `checkout_funnel_events` không chứa PII
**When** tôi bấm "Mua" và khi đăng nhập xong
**Then** ghi `buy_clicked` và `login_completed` (đo SM-C2)

### Story 3.2: Checkout và Giữ chỗ không bao giờ bán quá số suất

As a Người mua,
I want điền form một lần cho cả Đơn và được giữ chỗ ngay,
So that không ai lấy mất vé của tôi trong lúc tôi thanh toán.

**Acceptance Criteria:**

**Given** Checkout
**When** màn hiện
**Then** có tóm tắt Đơn và form của BTC điền một lần cho cả Đơn; email tự điền từ tài khoản; SĐT tự điền nếu tài khoản đã có; dòng ghi rõ "thông tin trong form sẽ được chia sẻ cho {BTC}" (FR-3, FR-9, UX-DR15)
**And** lỗi hiện tại từng trường khi rời trường và khi gửi; trường bắt buộc trống thì không gửi được; cuộn và focus vào trường lỗi đầu tiên; lỗi gắn `aria-describedby`

**Given** tôi bấm "Gửi Đơn"
**When** server xử lý TX1
**Then** gọi lại `sellability` trong TX1; giữ chỗ có điều kiện `UPDATE … SET held = held + :n WHERE … AND sold + held + :n <= capacity` theo `ticket_type_id` tăng dần; một dòng trả 0 thì rollback cả Đơn (FR-13, AD-2)
**And** tạo Đơn `pending` với mã Đơn `TK` + 8 ký tự Crockford base32 (sinh lại tối đa 3 lần nếu trùng), `orders.expires_at` = now + 60 giây, và bản chụp bất biến: `order_items.unit_price`, `orders.total_amount`, tên, SĐT (E.164), email, câu trả lời form kèm nhãn câu hỏi (FR-8, FR-12, AD-20, AD-35)
**And** TX1 không gọi Tingee, không gửi email, không `NOTIFY` (AD-5, AD-17); ghi `order_created` vào `checkout_funnel_events`

**Given** một Hạng vé trong Đơn đã hết
**When** gửi Đơn
**Then** không tạo Đơn; màn báo "Hạng vé {tên} vừa hết. Bạn chọn lại nhé." và quay về trang Sự kiện với số lượng hạng đó về 0, các hạng khác giữ nguyên (FR-13)

**Given** request gửi Đơn kèm `Idempotency-Key`
**When** mạng lỗi và tôi bấm "Thử lại" (cùng khóa)
**Then** `UNIQUE (user_id, idempotency_key)` bảo đảm không tạo Đơn thứ hai; request trùng khóa trả Đơn đã có với trạng thái hiện tại; form giữ nguyên dữ liệu (AD-31, UX-DR15)
**And** mỗi người mua tối đa một Đơn `pending` cho mỗi Sự kiện (unique index một phần); có giới hạn tốc độ tạo Đơn theo user và IP, đếm trong Postgres

**Given** Đơn `pending` chưa có link thanh toán
**When** quá `expires_at`
**Then** job hoãn của `ordering` (`startAfter` = `expires_at`) chuyển Đơn → `expired` bằng compare-and-set `WHERE status='pending' AND payment_link IS NULL AND expires_at < now()` và `held -= n` trong cùng transaction (AD-3, AD-4 (a))
**And** Đơn đã được TX2 gắn link (và `expires_at` đã lùi theo hạn link) thì câu compare-and-set trả 0 dòng và job không làm gì

**Given** tôi đã có một Đơn `pending` cho Sự kiện này
**When** gửi Đơn mới (đổi số lượng hoặc bấm "Mua lại" trước khi Đơn cũ hết hạn)
**Then** API trả `409 PENDING_ORDER_EXISTS` kèm mã Đơn đang có; web chuyển tới `/orders/:code` của Đơn đó với thông báo "Bạn đang có một Đơn chờ thanh toán cho Sự kiện này."

**Given** payload gửi Đơn
**When** server kiểm bằng schema Zod trong `packages/contracts`
**Then** từ chối khi không có dòng nào, khi số lượng một dòng không phải số nguyên ≥ 1, hoặc khi tổng số Vé vượt giới hạn Vé/Đơn của Sự kiện; client sửa request cũng không vượt được

**Given** test Vitest với Postgres thật trong CI
**When** hai Người mua cùng gửi Đơn cho chỗ cuối cùng, và khi Đơn nhiều Hạng vé thiếu chỗ ở một hạng
**Then** đúng một Đơn được giữ chỗ; Đơn thiếu chỗ không giữ bất kỳ hạng nào; `sold + held` không bao giờ vượt `capacity` (FR-13)

### Story 3.3: Đăng ký Sự kiện miễn phí và nhận Vé ngay

As a Người mua Sự kiện miễn phí,
I want gửi Đơn và nhận Vé có Mã QR vé ngay,
So that tôi có vé vào cổng mà không cần thanh toán.

**Acceptance Criteria:**

**Given** Đơn tổng 0đ
**When** gửi Đơn
**Then** trong một transaction: bán có điều kiện `sold += n`, Đơn `pending` → `paid` qua `ordering.markPaid(tx, orderId, 'free', 0)`; không gọi Tingee, không tiêu Token (FR-11, AD-1, AD-2)

**Given** `markPaid` trả `paid`
**When** phát Vé
**Then** tạo N `tickets` (`valid`) với bản chụp `seq` (1..N, `UNIQUE (order_id, seq)`), `order_ticket_count`, `holder_name`, `ticket_type_name`, `order_code`, `issued_at`; ghi audit — tất cả trong cùng transaction (FR-22, AD-35)
**And** Vé chỉ được tạo bên trong `markPaid`; không có đường nào khác phát Vé (AD-1)

**Given** một Vé
**When** sinh Mã QR vé
**Then** nội dung `t<k>.<ticketId>.<sig>`, `sig` = base64url(HMAC-SHA256(key_k, `t<k>.<ticketId>`)), khóa có phiên bản từ env, không chứa thông tin cá nhân (AD-16, NFR-6)

**Given** Đơn đã có Vé
**When** màn "Thành công" hiện
**Then** stage có wordmark, tên Sự kiện, "Vé của bạn đã sẵn sàng!"; mỗi Vé là một `ticket-card` dáng cuống vé (đường xé nét đứt + hai khuyết), nhãn "Mã QR vé · đưa cho CTV ở cổng", QR đen trên tấm trắng tối thiểu 200×200, "Vé k/N", Hạng vé, tên Người mua, ngày-giờ; thẻ đầu chồng mép stage ~30px với hiệu ứng trượt lên và rung nhẹ (tắt khi reduced motion); nút "Xem Vé của tôi"; thông báo `aria-live="polite"` (FR-22, UX-DR18, UX-DR20)

**Given** Sự kiện miễn phí đã phát đủ số suất (tối đa 200)
**When** có người gửi Đơn tiếp
**Then** báo "Hết vé" như Story 3.2

**Given** Đơn tổng 0đ, kể cả ở Sự kiện có Hạng vé có phí
**When** một Người mua gửi thêm Đơn
**Then** số Vé trong các Đơn `paid` tổng 0đ của Người mua đó trên Sự kiện, cộng số Vé xin thêm, không vượt giới hạn Vé/Đơn của Sự kiện; Vé có phí không tính; vượt thì 409 `FREE_TICKET_LIMIT_REACHED` "Bạn đã nhận đủ số Vé tối đa cho Sự kiện này."; kiểm trong cùng transaction với bán có điều kiện *(Mason chốt 10/11, spec 3.3)*

### Story 3.4: Tạo link thanh toán Gateway và màn thanh toán

As a Người mua Sự kiện có phí,
I want thấy rõ số tiền, người nhận tiền và thời gian giữ chỗ trước khi sang trang thanh toán,
So that tôi yên tâm chuyển tiền.

**Acceptance Criteria:**

**Given** TX1 đã commit một Đơn có phí
**When** server tạo link
**Then** `tingee.createPaymentLink()` gọi `POST /v1/payment-gateway/create-link` ngoài transaction (timeout 5 giây), ký bằng credential của tài khoản nhận tiền mặc định, `vaAccountNumber` = VA của tài khoản mặc định (không gửi `merchantId`), `orderId` = mã Đơn, `amount` = `orders.total_amount`, `expireInMinute` = 15, `returnUrl` = `/orders/:code`; header `x-request-timestamp` dạng `yyyyMMddHHmmssSSS` giờ Việt Nam như các API Tingee khác (Tingee production trả `90` cho UNIX ms, 10/11) (FR-16, AD-5, AD-6, AD-9)
**And** BTC không còn tài khoản nhận tiền nào → không tạo link, Hạng vé có phí "Tạm ngừng bán" (FR-5)
**And** TX2 lưu link bằng `WHERE status='pending' AND payment_link IS NULL`, chụp `orders.payout_account_id`, đặt `expires_at` = thời điểm giành lượt gọi (`payment_link_attempt_at`, đồng hồ DB) + 15 phút, vì Tingee không trả hạn link; checkout URL chỉ trả cho trình duyệt sau khi TX2 commit; p95 dưới 2 giây (NFR-1)
**And** nếu TX2 cập nhật 0 dòng (job hết hạn 60 giây đã thắng) thì không trả checkout URL; API trả Đơn (`BuyerOrderView`) ở trạng thái `expired` thay vì mã lỗi, và web hiện màn Hết hạn của Story 3.7; link Tingee đã tạo tự hết hạn sau 15 phút, tiền nếu vẫn về sẽ đi nhánh tiền về muộn của Story 3.6
**And** kết quả tạo link nằm ở `linkError` của Đơn (`provider_error` | `sales_paused` | `timeout` | null), lưu trong DB, nên tải lại trang vẫn hiện đúng màn (spec 3.4)

**Given** Tingee trả lỗi rõ ràng (không phải timeout)
**When** màn thanh toán hiện
**Then** "Chưa tạo được link thanh toán" + nút "Thử lại" gọi `POST /v1/me/orders/:code/payment-link` cho cùng Đơn trong cửa sổ 60 giây; `recipient-trust-block` và đếm ngược vẫn hiện (UX-DR16)
**And** timeout hoặc kết quả mơ hồ thì không thử lại với cùng `orderId`; Đơn chuyển `expired`, Người mua tạo Đơn mới (AD-5)

**Given** link đã có
**When** màn thanh toán hiện
**Then** stage có số tiền (`amount`), `countdown-chip` "Giữ chỗ còn mm:ss" tính theo `serverNow` (coral, không đổi đỏ, trình đọc màn hình chỉ thông báo ở mốc 5 phút và 1 phút), mã Đơn; `recipient-trust-block` "Tiền chuyển thẳng cho {BTC}"; link chính sách hoàn vé mở trong `Sheet`; chân "Tickee không giữ tiền của bạn" — tất cả thấy được không cần cuộn trên 375×667 (FR-16, UX-DR16)
**And** nút "Thanh toán" mở link Gateway bằng redirect toàn trang, không popup (AD-6)

**Given** Đơn `pending` có link nhưng chưa có xác nhận
**When** quá `expires_at` + 5 phút
**Then** job hoãn chuyển Đơn → `expired` và nhả chỗ (AD-4 (c))

**Given** tạo link trả `MERCHANT_SUSPENDED` hoặc `TINGEE_CREDENTIAL_INVALID`
**When** xử lý
**Then** Đơn chuyển `expired`, nhả chỗ, Người mua thấy "Sự kiện tạm ngừng bán. Bạn thử lại sau nhé." (FR-15; bật cờ `payment_service_status` làm ở Epic 4)

**Given** BTC đã đổi key Tingee hoặc đổi tài khoản mặc định (Story 2.13)
**When** tạo link cho Đơn mới
**Then** link luôn ký bằng credential hiện hành, vì tài khoản mặc định luôn thuộc credential hiện hành: đổi key gỡ mọi tài khoản của credential cũ
**And** Đơn đã có link giữ `orders.payout_account_id` đã chụp, nên IPN (Story 3.5) và Đối soát bù (Story 4.1) của Đơn đó vẫn dùng credential cũ (AD-35) *(chuyển từ Story 2.13, E2-4)*

### Story 3.5: Nhận IPN và phát Vé đúng một lần

As a Người mua đã chuyển khoản,
I want Vé được phát tự động ngay khi tiền về,
So that tôi không phải gửi ảnh chụp chuyển khoản cho BTC.

**Acceptance Criteria:**

**Given** endpoint IPN công khai, không qua guard đăng nhập người dùng
**When** Tingee gửi IPN
**Then** endpoint `POST /v1/payments/tingee/ipn/:ipnKey` tìm BTC theo `ipnKey` trước khi đọc body (`ipnKey` lạ → 404, log); server đọc raw body, kiểm `x-signature` = `HMAC_SHA512(x-request-timestamp + ':' + rawBody, secret)` bằng `timingSafeEqual`, với `secret` = Secret Token hiện hành của BTC, rồi tới các credential cũ còn giữ; sai chữ ký hoặc timestamp lệch quá 10 phút thì từ chối và ghi lại (FR-19, NFR-6, AD-7)

**Given** IPN hợp lệ
**When** lưu
**Then** `payment_events` chỉ giữ các field trong whitelist (bỏ dữ liệu ngân hàng của người trả), khóa unique `providerTransactionCode` cho sự kiện thanh toán và `(orderId, status)` cho sự kiện trạng thái; trùng khóa trả thành công mà không làm gì (FR-19, NFR-8)
**And** ghi event và gọi `ordering` trong một transaction, trả `{"code":"00","message":"Success"}` dưới 5 giây

**Given** IPN `success`, Đơn `pending`, `paidAmount` = `total_amount`
**When** xử lý
**Then** (sau khi đi qua thứ tự kiểm của Story 3.6) `markPaid(tx, orderId, 'ipn', paidAmount)` đọc Sự kiện `FOR SHARE`, compare-and-set `pending` → `paid`, `held -= n`, `sold += n`, ghi `paid_amount`, `paid_at` (giờ Tingee báo), phát N Vé như Story 3.3, enqueue email Vé, ghi audit và `checkout_funnel_events` `paid` — trọn gói hoặc không gì (FR-19, NFR-5, AD-1)

**Given** cùng IPN gửi lặp, hoặc hai IPN đến gần như đồng thời
**When** xử lý
**Then** chỉ một lần thắng compare-and-set; không phát thêm Vé, không enqueue thêm email (FR-19)

**Given** IPN `canceled` hoặc `expired` cho Đơn `pending`
**When** xử lý
**Then** `payment` gọi `ordering.markExpired(tx, …)`: Đơn → `expired`, nhả chỗ (AD-4 (b))
**And** IPN `canceled` hoặc `expired` cho Đơn không còn `pending` (đã `paid`, `expired`, `review`, `cancelled`, `refunded`) chỉ được lưu vào `payment_events`, không đổi trạng thái Đơn

**Given** endpoint IPN
**When** cấu hình route
**Then** route được đánh dấu `@Public` (bỏ qua guard đăng nhập người dùng) và dùng raw body parser riêng; body parser JSON toàn cục không áp vào route này; có test xác nhận chữ ký được kiểm trên đúng byte Tingee gửi

**Given** Tingee fake trong test
**When** chạy test tích hợp
**Then** fake ký IPN bằng secret của từng BTC, phủ: IPN đúng, sai chữ ký, lệch timestamp, lặp, đồng thời, IPN ký bằng secret của BTC khác gửi vào URL của BTC này (từ chối)

### Story 3.6: IPN cho các trường hợp biên

As a BTC,
I want mọi khoản tiền không khớp đều được ghi lại thành mục cần xử lý,
So that không có khoản tiền nào về tài khoản mà không ai biết.

**Acceptance Criteria:**

**Thứ tự kiểm cố định** cho mọi IPN `success` (và kết quả Đối soát bù ở Story 4.1), dừng ở nhánh đầu tiên khớp:
1. `orderId` không theo định dạng mã Đơn Tickee → lưu event, trả `00`, không tạo `review_item`; `orderId` đúng định dạng nhưng không tồn tại → nhánh `unmatched` gắn BTC sở hữu `ipnKey`
2. Đơn không thuộc BTC sở hữu `ipnKey` → nhánh Tài khoản lệch (IPN không có trường VA, AD-7)
3. Sự kiện đã hủy → nhánh `event_cancelled`
4. Đơn `paid`, `cancelled`, `refunded` hoặc `review` → nhánh `duplicate_payment`
5. `paidAmount` ≠ `total_amount` → nhánh `amount_mismatch`
6. Đơn `expired`, hoặc `now()` > `effective_end_at` → nhánh tiền về muộn
7. Đơn `pending` → `markPaid` (Story 3.5)

**Given** IPN `success` với `paidAmount` ≠ `total_amount` cho Đơn `pending` hoặc `expired`
**When** xử lý
**Then** Đơn → `review` loại `amount_mismatch`, `held -= n` nếu Đơn đang `pending`, không phát Vé, tạo `review_item` (`open`) cùng `organization_id` với Đơn trong cùng `tx` (FR-19, FR-21, AD-7)
**And** nhánh này được kiểm trước nhánh tiền về muộn, nên không bao giờ phát Vé khi số tiền lệch

**Given** IPN `success` đúng số tiền cho Đơn `expired`, Sự kiện chưa kết thúc (`now()` ≤ `effective_end_at`) và không bị khóa
**When** mọi Hạng vé trong Đơn còn chỗ
**Then** bán có điều kiện `+n` cho từng Hạng vé theo `ticket_type_id` tăng dần, Đơn → `paid`, phát Vé bình thường (FR-14)
**And** chỉ cần một Hạng vé trả 0 dòng thì rollback toàn bộ phần bán; Đơn → `review` loại `orphan`, không phát Vé (kể cả một phần), enqueue email báo Người mua; không bao giờ phát Vé vượt số suất (FR-14)

**Given** IPN `success` đúng số tiền nhưng Sự kiện đã kết thúc (`now()` > `effective_end_at`), dù Đơn đang `pending` hay `expired`
**When** xử lý
**Then** Đơn → `review` loại `orphan` (nhả `held` nếu còn), không phát Vé; `review_item` ghi lý do "Sự kiện đã kết thúc" để BTC hoàn tiền (FR-14, FR-24)

**Given** IPN `success` cho Đơn `expired` của Sự kiện đang bị khóa (Story 7.4)
**When** xử lý
**Then** Đơn → `review` loại `orphan`, không phát Vé; Đơn `pending` của Sự kiện bị khóa vẫn đi theo `markPaid` bình thường (AD-21, AD-28)

**Given** IPN `success` cho Đơn đã `paid`, `cancelled` (lý do `rejected`), `refunded` hoặc đang `review`
**When** xử lý
**Then** tạo `review_item` loại `duplicate_payment` gắn Đơn, không đổi trạng thái Đơn, không phát Vé

**Given** IPN `success` cho Đơn thuộc Sự kiện đã hủy
**When** xử lý
**Then** tạo `review_item` loại `event_cancelled` gắn Đơn, không phát Vé; Đơn `expired` → `review` loại `event_cancelled`; Đơn đã `cancelled` (`cancel_reason = event_cancelled`) **giữ nguyên** trạng thái, không chuyển sang `review` (AD-7, AD-28)
**And** nhánh này được kiểm trước nhánh `duplicate_payment`, nên một khoản tiền về Đơn bị hủy theo Sự kiện chỉ có một mục, và luôn vào danh sách hoàn tiền của Story 7.2
**And** *Điều chỉnh so với Architecture:* sơ đồ AD-3 không có chuyển `cancelled` → `review`; cần cập nhật bảng AD-7 cho khớp quy tắc "giữ `cancelled`, chỉ tạo `review_item`"

**Given** IPN có `orderId` không theo định dạng mã Đơn Tickee (AD-20)
**When** xử lý
**Then** lưu `payment_events` với `order_id` null, trả `{"code":"00","message":"Success"}`, không tạo `review_item` (BTC dùng tài khoản Tingee cho việc khác ngoài Tickee) (AD-7)
**And** `orderId` đúng định dạng nhưng không tồn tại thì lưu `payment_events` với `order_id` null, tạo `review_item` loại `unmatched` gắn BTC sở hữu `ipnKey` và log cảnh báo
**And** mọi IPN đã qua chữ ký đều xác định được BTC theo `ipnKey`, nên `review_item` luôn có `organization_id`

**Given** IPN cho Đơn không thuộc BTC sở hữu `ipnKey`
**When** xử lý
**Then** nhánh Tài khoản lệch: không chạy `markPaid` và không đổi trạng thái Đơn; lưu event; tạo `review_item` loại `unmatched` gắn BTC sở hữu `ipnKey` (không gắn Đơn của BTC khác); đẩy cảnh báo vận hành (AD-7)
**And** vẫn trả `{"code":"00","message":"Success"}` để Tingee không gửi lại vô hạn; event đã lưu là bằng chứng để xử lý

**Given** `review_items`
**When** tạo mục
**Then** mỗi khoản tiền (`payment_event_id`) có tối đa một mục; `amount_mismatch` và `orphan` có thêm ràng buộc tối đa một mục `open` mỗi Đơn mỗi loại; `duplicate_payment` và `event_cancelled` là một mục cho mỗi khoản (khoản trả thứ hai cho Đơn của Sự kiện đã hủy cũng vào `event_cancelled`, spec 3.6), nên BTC hoàn đủ từng khoản
**And** mục `duplicate_payment`, `unmatched` và `event_cancelled` chỉ kết thúc bằng `refunded` hoặc `dismissed`
**And** test tích hợp với Tingee fake phủ đủ 7 nhánh của bảng AD-7, cộng các trường hợp: trả trùng hai lần, Đơn `review` nhận thêm tiền, tiền về muộn nhiều Hạng vé thiếu chỗ một hạng, tiền về sau `effective_end_at`, `orderId` không theo định dạng mã Đơn Tickee, Đơn thuộc BTC khác BTC sở hữu `ipnKey`

### Story 3.7: Trang Đơn tự chuyển "Thành công" theo thời gian thực

As a Người mua vừa thanh toán xong,
I want quay lại trình duyệt là thấy Vé tự hiện,
So that tôi không phải tải lại trang hay đoán tiền đã về chưa.

**Acceptance Criteria:**

**Given** `platform/realtime`
**When** một thay đổi Đơn commit
**Then** `realtime.notify(tx, topic, ids)` phát Postgres `NOTIFY` trong cùng transaction với payload chỉ `{type, id, organizationId, eventId}`; mỗi instance api giữ một kết nối `LISTEN`, đẩy SSE sau khi lọc theo phạm vi người đăng ký, heartbeat 25 giây; danh mục topic khai báo trong `packages/contracts`; `/readyz` kiểm cả kết nối `LISTEN` (AD-17)
**And** topic `order_changed` chỉ đến Người mua của Đơn (`buyerScope`)

**Given** hook `useLiveResource` duy nhất ở web
**When** dùng trên `/orders/:code`
**Then** gọi `GET /v1/me/orders/:code` khi kết nối, khi nhận tín hiệu (gom trong 1 giây) và khi `visibilitychange` sang visible; không có SSE thì polling 2 giây; không bao giờ tin tham số trên URL `returnUrl` (AD-6, AD-17)

**Given** schema `BuyerOrderView` với `buyerStatus`
**When** trang hiển thị theo trạng thái
**Then** `awaiting_payment`: "Đang chờ thanh toán — vé sẽ tự hiện khi BTC nhận được tiền."; đồng hồ về 0 mà Đơn vẫn `pending`: `confirming` "Đang xác nhận thanh toán"; `expired`: màn Hết hạn "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" + "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra Vé của tôi hoặc email."; `under_review`: "BTC đang kiểm tra thanh toán" + liên hệ BTC, không lộ loại hay số tiền lệch (FR-14, UX-DR17, UX-DR19)
**And** `paid`: tự chuyển sang màn "Thành công" của Story 3.3, kèm "Đã gửi Vé tới {email}" (FR-18)
**And** `cancelled_by_organizer` (BTC từ chối ở Story 4.4): badge "Đã hủy" + "BTC đã hủy Đơn này. Liên hệ BTC để được hoàn tiền nếu bạn đã chuyển." + kênh liên hệ BTC
**And** `event_cancelled` (Story 7.1): "Sự kiện đã hủy — BTC sẽ liên hệ hoàn tiền." + kênh liên hệ BTC, không có Mã QR vé (UX-DR17)
**And** `buyerStatus` lạ mà client chưa biết thì hiện trạng thái an toàn "Chúng tôi đang cập nhật trạng thái Đơn." + kênh liên hệ BTC, không bao giờ để màn trống hay kẹt ở màn chờ

**Given** Người mua chờ khoảng 2 phút mà chưa có kết quả
**When** vẫn ở trạng thái chờ
**Then** `reassurance-line` "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại." thay dòng chờ, thông báo `polite`; mất mạng thì hiện dòng nhỏ "Mất kết nối — vé vẫn được gửi qua email và Vé của tôi."

**Given** đo từ lúc nhận IPN
**When** trang đang mở có SSE
**Then** Vé hiện trên trình duyệt dưới 3 giây (FR-18, NFR-2)
**And** có test Playwright với Tingee fake cho trường hợp tab ở nền khi IPN tới

### Story 3.8: Email Vé và link chia sẻ Vé

As a Người mua,
I want nhận Vé qua email và gửi từng Vé cho bạn đi cùng,
So that mỗi người tự vào cổng bằng Vé của mình.

**Acceptance Criteria:**

**Given** mỗi Vé
**When** được phát
**Then** có token link chia sẻ 128 bit, là HMAC của `share:<ticketId>:<share_version>` bằng khóa con suy từ khóa `TICKET_QR_KEYS` phiên bản `qr_key_version` của Vé; DB chỉ lưu `share_token_hash`; máy chủ tính lại token khi cần, nên chia sẻ lặp ra cùng một link (AD-29, Mason 11/11)

**Given** `markPaid` đã enqueue job email Vé
**When** worker xử lý
**Then** gửi qua `EmailTransport` một email cho Người mua, mỗi Vé một link chia sẻ; handler idempotent theo khóa (loại job + order id); lỗi thì tự retry, hết retry vào dead-letter; Vé vẫn hợp lệ dù email lỗi (FR-23, AD-12)
**And** Người mua không thấy lỗi email trên giao diện

**Given** ai đó mở link chia sẻ
**When** gọi `GET /v1/shared-tickets/:token` (không cần đăng nhập, `shareScope`)
**Then** thấy Mã QR vé, tên Sự kiện, Hạng vé, "Vé k/N", trạng thái; không có SĐT, email hay tên Người mua (FR-22, UX-DR22)
**And** Vé đã check-in hiện QR mờ + badge; token sai, Vé đã hủy hoặc quá `effective_end_at` trả `404` chung và web hiện `empty-state` không lộ thông tin
**And** người nhận link không thấy Vé trong "Vé của tôi" của mình

**Given** chủ Vé
**When** bấm "Chia sẻ Vé" trên `ticket-card`
**Then** Web Share API chia sẻ link; fallback sao chép link kèm toast "Đã sao chép"
**And** chủ Vé tạo lại được link; link cũ mất hiệu lực ngay
**And** tạo lại link chỉ thu hồi đường xem, **không** đổi Mã QR vé; `Dialog` xác nhận ghi rõ "Ai đã thấy hoặc chụp mã QR vẫn có thể dùng mã để vào cổng." *(Đã chốt 11/11/2026: không thêm `qr_version`; đổi mã khi gửi nhầm chưa có ở MVP. Xem AD-16, AD-29.)*

### Story 3.9: Vé của tôi và Chi tiết Vé

As a Người mua,
I want một nơi xem mọi Vé và Đơn đang chờ của mình,
So that tôi không bao giờ mất dấu Đơn hay Vé.

**Acceptance Criteria:**

**Given** tôi mở "Vé của tôi"
**When** trang tải
**Then** có ba nhóm: Vé còn hiệu lực · Đơn đang chờ · Lịch sử; tải lần đầu dùng `Skeleton` theo bố cục thẻ; trống hiện "Bạn chưa có vé nào. Vé bạn mua sẽ hiện ở đây." không có nút khám phá (FR-22, UX-DR21)
**And** chỉ thấy dữ liệu của chính tôi (`buyerScope`)

**Given** Đơn `pending`
**When** hiện trong nhóm Đơn đang chờ
**Then** `order-card` (không bao giờ có QR) có đếm ngược theo `serverNow` + "Tiếp tục thanh toán" mở lại đúng Đơn đó, không tạo Đơn mới; đồng hồ về 0 thì thẻ hiện "Đang xác nhận thanh toán" (`confirming`) và vẫn ở nhóm; chỉ khi API trả `buyerStatus` = `expired` (qua `order_changed` hoặc REST) thẻ mới đổi "Hết hạn" (không nút); API còn trả Đơn `expired` trong nhóm này 30 phút sau `expires_at` (đồng hồ DB), để tiền về muộn chuyển `paid` vẫn thấy được; quá mốc thì thẻ rời nhóm ở lần tải sau (AD-4, UX-DR17)
**And** Đơn `under_review` hiện "BTC đang kiểm tra thanh toán" + kênh liên hệ BTC; Đơn bị từ chối hiện badge "Đã hủy" + liên hệ BTC; thẻ tự cập nhật qua `order_changed`

**Given** Vé hợp lệ
**When** mở Chi tiết Vé
**Then** `ticket-card` + Mã QR vé đầy đủ; giữ màn hình không tối bằng Screen Wake Lock khi đang hiện QR (trình duyệt không có API chỉnh độ sáng; không hỗ trợ hoặc bị từ chối thì bỏ qua, không báo lỗi); Vé đã check-in hiện QR mờ (.25) + badge "Đã check-in" (UX-DR20)

**Given** `now()` vượt `effective_end_at` của Sự kiện (so tại request)
**When** mở Vé của tôi
**Then** Vé rời nhóm hiệu lực, chỉ còn hàng lịch sử: tên Sự kiện, ngày, "Đã tham dự"/"Chưa check-in"; Chi tiết Vé không còn Mã QR vé (FR-24, AD-14)
**And** dữ liệu Đơn và Vé phía BTC vẫn còn

**Given** tôi là Người mua
**When** tìm cách tra Vé theo SĐT
**Then** không có chức năng đó (FR-22)

### Story 3.10: Báo Người mua khi Sự kiện đổi giờ hoặc địa điểm

As a Người mua đã có Vé,
I want nhận email khi BTC đổi giờ hoặc địa điểm,
So that tôi không đến sai giờ, sai chỗ.

**Acceptance Criteria:**

**Given** Sự kiện không ở `draft` hay `cancelled`, có ít nhất một Người mua (một `user_id` có Đơn `paid` của Sự kiện, tính cả Đơn 0đ), và sau khi sửa Sự kiện chưa kết thúc (`effective_end_at` mới > `now()` của DB)
**When** Owner/Admin sửa thời gian hoặc địa điểm
**Then** trước khi lưu, `Dialog` báo "Email sẽ được gửi tới {n} Người mua.", `n` lấy từ `GET /v1/orgs/:orgId/events/:eventId/buyer-count` theo cùng định nghĩa Người mua (FR-7, UX-DR41)
**And** sau khi lưu, enqueue job email trong cùng transaction với khóa idempotent gồm phiên bản Sự kiện, để mỗi lần sửa gửi đúng một lượt (AD-12)
**And** mỗi Người mua nhận một email dù có nhiều Đơn, gửi tới `buyer_email` của Đơn `paid` mới nhất của người đó (spec 3.10)

**Given** Sự kiện chưa có Người mua nào, đã kết thúc sau khi sửa, hoặc chỉ sửa trường khác
**When** lưu
**Then** không gửi email

### Story 3.11: Tổng quan Sự kiện thấy Đơn đầu tiên ngay lập tức

As a Owner hoặc Admin,
I want thấy doanh thu và Đơn mới nhất tự cập nhật,
So that tôi biết tiền đã về mà không phải dò sao kê.

**Acceptance Criteria:**

**Given** tab Tổng quan của Sự kiện
**When** trang tải
**Then** có `stat-card` doanh thu (chỉ tính Đơn `paid`, đọc qua read model của `ordering`) và `recent-orders-block` 5 Đơn mới nhất mọi trạng thái: Mã Đơn · Người mua · Vé · Số tiền · Trạng thái (Đơn `review` kèm dòng loại, vd. "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ") · Thời gian; < `md` hiển thị dạng thẻ (FR-31, UX-DR35)
**And** `reporting` chỉ đọc qua view `<module>_read_*` hoặc hàm query xuất từ `index.ts`, không join thẳng bảng mô-đun khác (AD-33)

**Given** một Đơn đổi trạng thái
**When** commit
**Then** topic `event_orders_changed` báo cho Owner/Admin của BTC; `useLiveResource` tải lại; Đơn mới hiện đầu khối và doanh thu nhảy lên không cần reload; không SSE thì polling 10 giây (AD-17)
**And** mất mạng hiện toast một lần "Mất kết nối. Đang thử lại…" và nhãn "Cập nhật lúc HH:MM"

**Given** route mới của Tổng quan
**When** chạy bộ test cách ly
**Then** route nằm trong bộ test; BTC khác không đọc được, CTV không được đăng ký `event_orders_changed`

**Given** phạm vi story này
**When** xem khối "Đơn gần đây"
**Then** khối chưa có link "Xem tất cả Đơn"; link, tab Đơn đầy đủ, bộ lọc và CSV thuộc Epic 6

## Epic 4: Thanh toán đáng tin khi có sự cố

Tiền đã trả không bao giờ bị lạc: Đối soát bù khi IPN trễ hoặc mất, Sự kiện có phí tự "Tạm ngừng bán" khi BTC bị ngắt dịch vụ rồi tự mở lại, BTC xử lý hàng "Cần xử lý" bằng vài thao tác, Owner theo dõi Token, và đội vận hành được cảnh báo trước khi khách phàn nàn. Xong epic này, bốn tiêu chí hoàn thành Phase 1 đạt trên Tingee fake. Phần "trên sandbox Tingee" chờ Tingee trả lời các câu hỏi về API (action item Epic 4) và UAT với Tingee thật (E3-3). *(Sửa 21/11/2026, E4-7: retro Epic 4 xác nhận `accepted-with-open-items`.)*

### Story 4.1: Đối soát bù khi IPN trễ hoặc mất

As a Người mua đã chuyển khoản,
I want nhận Vé ngay cả khi thông báo từ Tingee bị trễ hoặc thất lạc,
So that tôi không bao giờ trả tiền mà không có Vé.

**Acceptance Criteria:**

**Given** TX2 vừa gắn link cho một Đơn
**When** commit
**Then** enqueue job hoãn để tra trạng thái giao dịch trên Gateway theo `orderId` (gọi Tingee bằng credential chụp trong `orders.payout_account_id`) theo lịch cố định: 2, 5 và 10 phút sau lần tạo link, rồi tại `expires_at`. Đơn rời `pending` thì bỏ các mốc còn lại, trừ các mốc sau hết hạn ở dưới (FR-20, AD-8)
**And** Đơn đã từng có link mà chuyển `expired` vẫn được tra tiếp thêm 3 lần (sau 30 phút, 2 giờ, 24 giờ kể từ khi hết hạn), để bắt khoản tiền về muộn mà IPN bị mất
**And** tra lỗi (Tingee tạm lỗi, timeout, `MERCHANT_SUSPENDED`, không tìm thấy đơn, kết quả không đọc được) thì tra lại cùng mốc sau 1, 2, 4 phút. Lỗi lần thứ 4 liên tiếp thì dừng chuỗi và đẩy cảnh báo vận hành `payment_reconciliation_stopped` kèm mã Đơn (Story 4.6), không lặp vô hạn

**Given** kết quả tra trạng thái
**When** xử lý
**Then** đi qua đúng hàm xử lý IPN của Story 3.5–3.6: cùng whitelist, cùng khóa unique `payment_events`, cùng bảng hành động AD-7; `markPaid` dùng `source` = `reconciliation` (AD-1)
**And** IPN và Đối soát bù cùng đến cho một giao dịch chỉ phát Vé một lần

**Given** tra trạng thái xác nhận Đơn chưa trả và link đã hết hạn
**When** xử lý
**Then** `payment` gọi `ordering.markExpired(tx, …)`, Đơn → `expired`, nhả chỗ (AD-4 (b))

**Given** BTC đã thu hồi key cũ trên Tingee, và còn Đơn `pending` có link tạo bằng key đó
**When** Đối soát bù gọi Tingee bằng credential đã chụp và nhận `TINGEE_CREDENTIAL_INVALID`
**Then** job dừng tra Đơn đó và cảnh báo vận hành kèm mã Đơn (Story 4.6); Đơn hết hạn theo trần cứng AD-4 (c)
**And** không bật `payment_service_status`, vì lời gọi không dùng credential hiện hành (AD-32), nên BTC vẫn bán bằng key mới; IPN đã ký bằng secret cũ vẫn kiểm được (Story 3.5) *(chuyển từ Story 2.13, E2-4)*

**Given** Tingee fake giả lập IPN không bao giờ tới
**When** chạy test tích hợp
**Then** Vé vẫn được phát qua Đối soát bù; giả lập IPN và Đối soát bù đến đồng thời thì chỉ một lần phát Vé

**Given** Tingee chưa công bố API tra đơn Gateway (adapter theo hợp đồng tạm, Tingee fake giả lập đúng hợp đồng đó)
**When** cờ worker `TINGEE_ORDER_STATUS_QUERY` tắt (mặc định; ở production luật cấu hình bắt buộc cờ tắt, E4-3)
**Then** job tra xong ngay, không gọi Tingee, không enqueue mốc kế; cờ chỉ bật ở local và test, và chỉ bật ở staging khi đã có hợp đồng thật và xong E4-1 *(spec 4.1)*

### Story 4.2: Tự "Tạm ngừng bán" và tự mở lại khi dịch vụ thanh toán của BTC bị ngắt

*(Story con: 4.2-a cờ và tự mở lại, 4.2-b giao diện Tạm ngừng bán, 4.2-c nhãn trạng thái bán trên dashboard, 4.2-d lý do tài khoản nhận tiền.)*

As a Owner,
I want Sự kiện có phí tự dừng bán khi Tingee ngắt dịch vụ và tự bán lại khi được mở,
So that không ai trả tiền vào lúc tôi không nhận được thông báo giao dịch.

**Acceptance Criteria:**

**Given** `organizer` sở hữu `payment_service_status` (`active` | `suspended`), `payment_service_reason` (`token` | `tingee_disabled` | `credential_invalid` | `gateway_permission_missing` | `payout_account_not_allowed`), `payment_service_since`, `payment_service_checked_at`
**When** `create-link` bằng credential hiện hành bị Tingee từ chối: 1033 (`token`), 1007/1034 (`tingee_disabled`), 92/97/1009 (`credential_invalid`), 1133 (`gateway_permission_missing`: key chưa được cấp quyền "Cổng thanh toán"), hoặc nhóm VA 2023/1023/1045/1024/1072 khi tài khoản vừa gọi vẫn là mặc định hiện hành (`payout_account_not_allowed`, 4.2-d)
**Then** trong transaction bù sau lời gọi, cờ chuyển `suspended` kèm lý do (đã `suspended` thì chỉ đổi lý do, giữ `since`); audit; phát `org_status_changed` (FR-15, AD-32)
**And** chỉ `create-link` bật cờ: lời gọi bằng credential cũ (Story 4.1), job dò, đọc Token và Đối soát bù không bật cờ. E4-1 sẽ thêm đường Đối soát bù bằng credential hiện hành nhận mã ngắt thì bật cờ
**And** `sellability` trả "Tạm ngừng bán" cho mọi Hạng vé > 0đ của BTC; Hạng vé 0đ vẫn bán; trang Sự kiện hiện banner warning "Tạm ngừng bán", stepper và "Mua" tắt

**Given** cờ `suspended` lý do `token`, `tingee_disabled` hoặc `credential_invalid`
**When** job dò `tingee.getMerchantServiceStatus(credential)` (`get-va-paging`) bằng credential hiện hành của BTC mỗi 5 phút, hoặc Owner bấm "Kiểm tra lại", hoặc Quản trị Tingee tắt cờ, hoặc (với `credential_invalid`) Owner lưu key mới hợp lệ
**Then** dịch vụ đã mở lại thì cờ chuyển `active` và enqueue Đối soát bù cho mọi Đơn còn mở của BTC (FR-20, AD-32)
**And** lời gọi Tingee chạy ngoài transaction, có timeout. Job dò và "Kiểm tra lại" giành lượt bằng `payment_service_checked_at`, nên chạy chồng nhau thì chỉ gọi Tingee một lần; "Kiểm tra lại" trong vòng 30 giây sau lần trước thì trả trạng thái hiện tại

**Given** cờ `suspended` lý do `gateway_permission_missing` hoặc `payout_account_not_allowed` (`get-va-paging` không phát hiện được hai lỗi này)
**When** Owner bấm "Kiểm tra lại", Quản trị Tingee tắt cờ, Owner lưu key mới hợp lệ, hoặc (với `payout_account_not_allowed`) Owner đổi hay hủy tài khoản nhận tiền mặc định
**Then** cờ chuyển `active` mà không cần Tingee xác nhận, và enqueue Đối soát bù như trên. Job dò bỏ qua BTC có hai lý do này. Nếu quyền hoặc VA vẫn chưa được cho phép thì lần tạo link kế tiếp bật lại cờ; banner theo lý do, câu chữ ở spec 4.2-a và 4.2-d *(4.2-a, 4.2-d)*

**Given** cờ `suspended` lý do Token
**When** Owner/Admin mở dashboard
**Then** `status-banner` danger không đóng được "Mọi Sự kiện có phí đang Tạm ngừng bán" theo thứ tự ưu tiên của `notices`; Owner có hành động "Mua thêm Token" (FR-34, UX-DR40)

**Given** cờ `suspended` lý do `credential_invalid`
**When** Owner/Admin mở dashboard
**Then** `status-banner` danger không đóng được "Key Tingee không còn dùng được"; Owner có hành động "Nhập lại key" (qua xác nhận lại, Story 2.13), Admin thấy "Nhờ Owner cập nhật key Tingee." (FR-5, AD-32, UX-DR40)

**Given** Closed Beta bị thu hồi
**When** tính trạng thái bán
**Then** dùng trường `closed_beta_status` riêng, không dùng cờ này (AD-32)

### Story 4.3: Hàng "Cần xử lý" của BTC

As a Owner hoặc Admin,
I want thấy ngay những Đơn hệ thống không tự phát Vé được,
So that tôi xử lý trước khi khách nhắn hỏi.

**Acceptance Criteria:**

**Given** BTC có `review_items` `open`
**When** mở mục "Cần xử lý" ở sidebar hoặc `bottom-tab-bar`
**Then** thấy hàng gộp mọi Sự kiện của BTC; mỗi mục là `needs-action-row`: `status-badge` loại ("Lệch số tiền", "Thanh toán mồ côi", "Giao dịch chưa khớp", "Thanh toán trùng", "Sự kiện đã hủy"), mã Đơn, Người mua, số tiền nhận / số tiền Đơn (chênh lệch tô `danger-text`), tên Sự kiện (FR-21, UX-DR38)
**And** trống hiện "Không có gì cần xử lý."

**Given** badge số trên "Cần xử lý" và `needs-action-card` ở Tổng quan Sự kiện
**When** có mục mới hoặc mục được xử lý
**Then** topic `org_review_items_changed` làm số cập nhật realtime, không reload (FR-21, AD-17)

**Given** tôi mở một mục
**When** `Sheet` chi tiết hiện
**Then** thấy giao dịch (từ `payment_events`), Đơn liên quan và nhật ký thao tác; dữ liệu đọc qua read model, trong `orgScope` (AD-33)

**Given** route mới
**When** chạy bộ test cách ly
**Then** BTC khác không đọc được mục của BTC này; CTV không truy cập được

### Story 4.4: Duyệt tay, từ chối và đánh dấu đã hoàn tay

*(Story con: 4.4-a Duyệt tay, Từ chối, Đã hoàn tay, Bỏ qua; 4.4-b Ghép với Đơn.)*

As a Owner hoặc Admin,
I want quyết định từng mục Cần xử lý bằng một thao tác,
So that khách được phát Vé hoặc được biết sẽ được hoàn tiền.

**Acceptance Criteria:**

**Given** mục `amount_mismatch` hoặc `orphan` đang `open`
**When** tôi bấm "Duyệt tay phát Vé" (kèm `Idempotency-Key`)
**Then** gọi `markPaid(tx, orderId, 'manual', paidAmount)`; compare-and-set có thêm `AND organization_id = :ctxOrg`; bán có điều kiện `+n`; thành công thì phát Vé, mục `resolved` (`approved`), toast "Đã phát {n} Vé cho Đơn {mã}." (FR-21, AD-3, AD-7, AD-31)
**And** hết chỗ thì Đơn giữ `review`, mục vẫn `open` kèm lý do "hết chỗ"
**And** Sự kiện đã hủy hoặc đã kết thúc (`now()` > `effective_end_at`) thì nút "Duyệt tay phát Vé" bị tắt và API từ chối; chỉ còn "Từ chối" hoặc "Đã hoàn tay"

**Given** mục `unmatched` đang `open` (tiền về không gắn được Đơn, ví dụ Người mua chuyển tiền với mã sai)
**When** tôi bấm "Ghép với Đơn", chọn một Đơn `expired` hoặc `review` của cùng BTC có `total_amount` bằng số tiền nhận, và xác nhận (kèm `Idempotency-Key`)
**Then** trong một transaction: gắn `payment_events.order_id` vào Đơn đó, gọi `markPaid(tx, orderId, 'manual', paidAmount)` với compare-and-set có `AND organization_id = :ctxOrg`, theo đúng quy tắc tồn kho và thứ tự kiểm của Story 3.6; thành công thì phát Vé, mục `resolved` (`approved`) (FR-21, AD-3)
**And** danh sách Đơn để chọn chỉ lấy trong `orgScope`, lọc theo số tiền và Sự kiện. Hết chỗ hoặc Sự kiện đã hủy/kết thúc thì không ghép được: mục vẫn `open` kèm lý do, Đơn giữ nguyên trạng thái (Đơn `expired` không sang `review`, không gửi email)
**And** audit ghi `review_item.match` (đối tượng: mục), `payment_event.match` (đối tượng: giao dịch, trường `order_id`) và `order.paid` kèm người ghép. Đơn được ghép đọc qua liên kết giao dịch → Đơn, không ghi trong audit (AD-18)

**Given** mục đang `open`
**When** tôi bấm "Từ chối" và xác nhận trong `Dialog` nêu hậu quả
**Then** Đơn → `cancelled` với `cancel_reason` = `rejected`. Mục vẫn `open` và ở lại hàng (badge vẫn đếm), chỉ còn thao tác "Đã hoàn tay", để khoản tiền khách đã trả luôn nằm trong danh sách hoàn tiền (AD-28). Người mua thấy `order-card` "Đã hủy" + liên hệ BTC và nhận email `order_rejected` (FR-21) *(4.4-a: không dùng `resolution` `rejected`)*

**Given** Đơn `cancelled` mà khách đã trả tiền
**When** tôi đánh dấu "Đã hoàn tay"
**Then** Đơn → `refunded`; mục liên quan `resolved` (`refunded`) (FR-21)

**Given** mục `duplicate_payment`, hoặc mục `unmatched` không ghép
**When** xử lý
**Then** chỉ có thao tác "Đã hoàn tay" (`refunded`) hoặc "Bỏ qua" (`dismissed`, bắt buộc ghi lý do); không phát Vé (AD-7)
**And** "Đã hoàn tay" trên mục `duplicate_payment` chỉ đóng mục đó; Đơn gốc giữ nguyên trạng thái (Đơn `paid` vẫn `paid`, Vé vẫn hợp lệ, doanh thu không đổi)
**And** mục `amount_mismatch` hoặc `orphan` còn `open` khi Đơn đã `paid` (nhờ Ghép một khoản khác) cũng chỉ có "Đã hoàn tay" hoặc "Bỏ qua", và chỉ đóng mục *(4.4-b)*

**Given** mọi thao tác ở story này
**When** thực hiện
**Then** audit ghi ai làm, lúc nào, quyết định gì; hàng rời hàng đợi và badge giảm realtime (NFR-11)
**And** mọi `POST` bắt buộc header `Idempotency-Key` UUID (thiếu hoặc sai → `400`) nhưng không lưu khóa. Chống trùng dựa vào trạng thái mục: gửi lại đúng thao tác cho mục đã ở kết quả đó thì trả `200` kèm trạng thái hiện tại; thao tác không còn hợp lệ thì trả `409 REVIEW_ACTION_NOT_ALLOWED` (AD-31) *(4.4-a)*

### Story 4.5: Token và cảnh báo Token

As a Owner,
I want xem số dư và hạn mức Token, đặt ngưỡng cảnh báo,
So that tôi nạp thêm trước khi Sự kiện bị Tạm ngừng bán.

**Acceptance Criteria:**

**Given** trang Token
**When** Owner hoặc Admin mở
**Then** số dư và hạn mức âm hoặc trả sau đọc trực tiếp từ Tingee qua adapter bằng credential của BTC (timeout 3 giây), không lưu; các lần xem cùng BTC, cùng credential dùng chung lời gọi đang chạy và kết quả của nó thêm 5 giây sau khi lời gọi xong (chỉ trong bộ nhớ tiến trình); lỗi hiện "Chưa đọc được số dư" (FR-34, AD-32)
**And** Admin chỉ xem; nút đặt ngưỡng và "mua thêm Token" chỉ hiện với Owner (FR-4)

**Given** tôi là Owner
**When** đặt ngưỡng cảnh báo
**Then** lưu `token_alert_threshold` của `organizer`; audit ghi lại

**Given** Token khả dụng xuống dưới ngưỡng
**When** hệ thống phát hiện (lúc xem trang Token hoặc job dò định kỳ)
**Then** Owner nhận email và dashboard hiện banner warning đóng được "Token khả dụng dưới ngưỡng cảnh báo." + "Mua thêm Token"; khóa chống gửi lặp theo `(organization, lần vượt ngưỡng)` trong danh mục thông báo của `packages/contracts` (FR-34)

**Given** Owner bấm "Mua thêm Token"
**When** chuyển hướng
**Then** mở portal Tingee của BTC; Tickee không bán Token

### Story 4.6: Giám sát và lưới an toàn vận hành

*(Story con: 4.6-a nền quan sát, 4.6-b kênh cảnh báo vận hành, 4.6-c lưới an toàn định kỳ, 4.6-d dead-letter ở `/admin`, 4.6-e luật cảnh báo nghiệp vụ.)*

As a đội vận hành Tickee,
I want được cảnh báo khi luồng tiền hoặc hàng đợi có dấu hiệu bất thường,
So that chúng tôi xử lý trước khi khách bị ảnh hưởng.

**Acceptance Criteria:**

**Given** api và worker
**When** chạy
**Then** xuất trace và metrics OpenTelemetry; log kèm `requestId`, `organizationId`, mã Đơn, không có secret hay chữ ký (NFR-10)

**Given** các điều kiện: IPN lỗi chữ ký hoặc xử lý lỗi tăng, tỉ lệ phát Vé giảm bất thường, hàng đợi pg-boss ùn hoặc có dead-letter, Đơn `pending` quá hạn chưa xác nhận, p95 tạo link > 2 giây
**When** một điều kiện xảy ra
**Then** cảnh báo được gửi tới đội vận hành (NFR-10)
**And** cảnh báo gửi email tới `OPS_ALERT_EMAILS`, bắt buộc ở production (E4-3). Mỗi loại chống lặp theo cooldown
**And** "IPN lỗi tăng" là ngưỡng tuyệt đối: trong 5 phút có từ `OPS_ALERT_IPN_FAILURES` (mặc định 5) IPN kết thúc bằng 401, 400 vì chữ ký đúng mà body hỏng, hoặc 5xx; không đếm `ipnKey` lạ (404). p95 tạo link chỉ xét khi có từ 20 lần gọi trong 5 phút. "Tỉ lệ phát Vé giảm" so với cùng cửa sổ 7 ngày trước. Hai luật đầu đếm riêng ở từng instance api, không cộng giữa các instance *(4.6-e)*

**Given** job đối chiếu tồn kho định kỳ
**When** chạy
**Then** so `held` với tổng Vé của Đơn `pending`, `sold` với số Vé đã phát; lệch thì cảnh báo, không tự sửa (AD-2)

**Given** quét định kỳ cấp phút
**When** tìm thấy Đơn `pending` đã quá mốc hết hạn mà job hoãn bỏ sót
**Then** xử lý như AD-4 (lưới an toàn)

**Given** Quản trị Tingee ở `/admin`
**When** xem dead-letter queue
**Then** thấy danh sách job lỗi và requeue được từng job; mọi thao tác ghi audit (AD-12)

### Story 4.7: Siết cấu hình production và CI trước khi deploy

*(Tách ngày 19/11/2026, `sprint-change-proposal-2026-11-19-tach-story-4-7.md`: phần cần nhà cung cấp hạ tầng chuyển sang Story 9.1. Story con: 4.7-a giới hạn IP admin, 4.7-b siết cấu hình production, 4.7-c CI e2e full-stack, 4.7-d giới hạn presign ảnh Sự kiện, 4.7-e khóa migrate, 4.7-f cấu hình production phía web và cảnh báo `NODE_ENV` sai giá trị, 4.7-g kiểm khóa QR lúc khởi động.)*

As a đội vận hành Tickee,
I want api, worker và web từ chối cấu hình sai, và CI chặn bản hỏng trước khi có môi trường thật,
So that khi lên staging và production ở Story 9.1 chỉ còn việc hạ tầng, không phải sửa code.

**Acceptance Criteria:**

**Given** vai `api`, `worker` hoặc `migrate` khởi động
**When** đọc env
**Then** mọi biến kiểm bằng schema Zod của `config`; thiếu `NODE_ENV`, sai định dạng, ở production mà dùng giá trị mẫu của `.env.example` hoặc origin không phải `https`, hoặc `TICKET_QR_KEYS` dùng chung khóa với `TINGEE_CREDENTIAL_KEYS` thì tiến trình dừng và nêu tên biến, không nêu giá trị *(4.7-b)*
**And** ở production, thiếu `OPS_ALERT_EMAILS` hoặc bật `TINGEE_ORDER_STATUS_QUERY` thì tiến trình dừng. `local` không nhận IPN thật: với `NODE_ENV=development`, api và worker từ chối `TINGEE_BASE_URL` có host không phải local, trừ khi đặt `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true` (AD-36) *(E4-3 phần A; 4.7-b chưa làm phần này)*

**Given** `/v1/admin/*` trên staging và production
**When** api khởi động và nhận request
**Then** chỉ nhận request từ dải IP trong env `ADMIN_ALLOWED_CIDRS`, kiểm bằng schema Zod khi khởi động; thiếu hoặc sai định dạng ở production thì api không khởi động (FR-4, AD-26)
**And** IP client lấy qua trusted proxy theo `TRUST_PROXY_HOPS`; có test *(chuyển từ Story 2.5, E2-4; 4.7-a)*. Đặt đúng số proxy thật và kiểm sau deploy thuộc Story 9.1

**Given** một PR
**When** CI chạy
**Then** CI gồm Playwright full-stack với api thật, worker, Tingee fake, Mailpit và bộ test cách ly; image chạy được vai `migrate`, và vai `worker` ở production từ chối cấu hình sai; hai tiến trình `migrate` chạy cùng lúc thì lượt sau chờ khóa, không chạy song song (AD-36) *(4.7-c, 4.7-e)*

**Given** Owner hoặc Admin xin URL upload ảnh Sự kiện
**When** vượt 50 lần mỗi BTC, hoặc 100 lần mỗi tài khoản (gộp mọi BTC), trong 24 giờ trượt
**Then** trả `429 EVENT_IMAGE_RATE_LIMITED` kèm `retryAfterSeconds`; chỉ lần cấp thành công được đếm; mỗi lần cấp log `userId`, `organizationId`, `key`, không log IP hay URL ký *(4.7-d)*

**Given** instance `api` hoặc `worker` nhận `SIGTERM`
**When** tắt
**Then** ngừng nhận SSE mới, đóng SSE đang mở để client tự nối lại, `boss.stop({ graceful })`; có test (AD-36, NFR-4) *(có từ Epic 1–3)*

**Given** web build hoặc chạy ở production
**When** thiếu `WEB_ORIGIN`, `WEB_ORIGIN` hoặc `NEXT_PUBLIC_API_BASE_URL` không phải `https`, hoặc `REVALIDATE_SECRET` là giá trị mẫu hay quá ngắn
**Then** build hoặc khởi động dừng và nêu tên biến; route revalidate không nhận giá trị mẫu *(4.7-f; kiểm font OG trong image chuyển sang Story 9.1)*
**And** api và worker cảnh báo khi `NODE_ENV` khác `production` mà `API_PUBLIC_URL` hoặc `WEB_ORIGIN` là `https` trên host không phải local *(4.7-f)*
**And** lúc khởi động, mọi `qr_key_version` của Vé `valid` thuộc Sự kiện còn mở (chưa kết thúc, chưa hủy) phải có trong `TICKET_QR_KEYS`. Thiếu thì log `error` kèm marker `ticket_qr_key_missing` và báo kênh cảnh báo vận hành; instance vẫn khởi động, chỉ cảnh báo (Mason chốt 20/11/2026) (AD-29) *(4.7-g)*

### Story 4.8: Ảnh Sự kiện trên object storage

*(Thêm 09/11/2026, E2-4: gộp AC ảnh của Story 2.7, AC OG "đúng ảnh" của Story 2.11 và mục 2.7-b trong `deferred-work.md`.)*

As a Owner hoặc Admin,
I want tải ảnh bìa cho Sự kiện,
So that trang Sự kiện và preview khi chia sẻ lên Zalo/Facebook hiện đúng ảnh của giải.

**Acceptance Criteria:**

**Given** hạ tầng ảnh
**When** cấu hình ở local, staging và production
**Then** dùng object storage tương thích S3 (MinIO trong docker-compose ở local), biến `S3_*` kiểm bằng Zod, `@aws-sdk/client-s3` cùng presigner; bucket ảnh bật CORS `GET` cho origin web; không dùng dịch vụ độc quyền của cloud nào (AD-22)

**Given** wizard bước 1 "Thông tin" hoặc Cài đặt Sự kiện
**When** tôi chọn ảnh
**Then** API cấp presigned PUT (JPEG/PNG/WebP ≤ 5 MB, key `orgs/{orgId}/events/{uuid}.{ext}`); web upload thẳng lên object storage; lưu Sự kiện chỉ nhận key đúng tiền tố BTC, lưu vào `events.image_key`; audit ghi lại (FR-7, AD-13, AD-22)
**And** sai định dạng hoặc quá dung lượng → lỗi tại chỗ; upload lỗi → giữ dữ liệu đã nhập, kèm "Thử lại"

**Given** Sự kiện có ảnh
**When** hiển thị
**Then** `event-card` có thumbnail; `event-hero` dùng ảnh thay nền fallback gradient (UX-DR7, UX-DR10)

**Given** chia sẻ link lên Facebook hoặc Zalo
**When** nền tảng đọc OG
**Then** ảnh OG do `apps/web` sinh, dùng ảnh Sự kiện; không có ảnh thì giữ nền gradient (FR-10, AD-11)
**And** Story 8.1 (Social Ticket Card) dùng lại ảnh này

## Epic 5: Check-in tại cổng

CTV nhận link mời, quét Vé xanh/đỏ dưới 1 giây, tra tay; Owner/Admin theo dõi check-in realtime và thu hồi CTV *(từ Epic 10: Owner và Thành viên Sự kiện có quyền tương ứng)*. Kiểm thử tải phần quét (NFR-2) và đo p95 ở staging chuyển sang Story 9.2.

### Story 5.1: Link mời CTV và tab Check-in

> **Epic 10 đổi nền quyền (06/12/2026):** "Owner hoặc Admin" đọc là "Owner hoặc Thành viên Sự kiện có quyền Quản lý CTV"; bảng `checkers` thành `event_members`; `CHECKER_REVOKED` thành `EVENT_ACCESS_REVOKED` (Story 10.1, 10.3).

As a Owner hoặc Admin,
I want tạo một link mời CTV cho Sự kiện và sao chép gửi đi,
So that người soát vé của tôi có quyền vào màn quét mà không cần làm thành viên BTC.

**Acceptance Criteria:**

**Given** Sự kiện đã đăng (`published` hoặc `hidden`) và chưa kết thúc
**When** Owner hoặc Admin mở tab Check-in
**Then** thấy link mời CTV chung với trạng thái còn hạn/hết hạn kèm thời điểm hết hạn, nút "Sao chép link" và "Tạo link mới" (UX-DR39)

**Given** Sự kiện chưa có link đang hoạt động
**When** bấm "Tạo link mới" lần đầu
**Then** tạo bản ghi `checker_invites` với token ngẫu nhiên 128 bit (chỉ lưu `token_hash`), `expires_at` = min(now + 7 ngày, `effective_end_at`); link chỉ hiện trọn một lần sau khi tạo và có thể sao chép lại ngay trong phiên đó (FR-26, AD-30)

**Given** đã có link đang hoạt động
**When** bấm "Tạo link mới"
**Then** link cũ có `revoked_at` trong cùng transaction; mỗi Sự kiện tối đa một link hoạt động (unique index một phần); mở link cũ hiện màn "Link mời đã hết hạn" (AD-30)

**Given** Sự kiện đã kết thúc hoặc bị hủy
**When** mở tab Check-in
**Then** nút "Tạo link mới" bị vô hiệu kèm lý do; link cũ hiện "Đã hết hạn"

**And** mọi thao tác tạo/thu hồi link ghi `audit_events`; endpoint nằm dưới `/v1/orgs/:orgId/events/:eventId/checker-invite` và qua bộ test cách ly BTC (AD-13, AD-26)

### Story 5.2: CTV nhận lời mời

> **Epic 10 đổi nền quyền (06/12/2026):** "Owner hoặc Admin" đọc là "Owner hoặc Thành viên Sự kiện có quyền Quản lý CTV"; bảng `checkers` thành `event_members`; `CHECKER_REVOKED` thành `EVENT_ACCESS_REVOKED` (Story 10.1, 10.3).

As a CTV,
I want mở link mời, đăng nhập và nhận soát vé,
So that tôi vào thẳng màn quét của đúng Sự kiện được giao.

**Acceptance Criteria:**

**Given** link mời còn hạn
**When** người chưa đăng nhập mở link
**Then** thấy màn xem trước chỉ có tên Sự kiện và tên BTC, nút "Nhận soát vé"; bấm thì sang đăng nhập (OTP email hoặc Google) với `returnTo` quay lại đúng link mời (UX-DR27, AD-30)

**Given** người dùng đã đăng nhập bấm "Nhận soát vé"
**When** gọi `flows.acceptCheckerInvite`
**Then** tạo `checkers(event_id, user_id, status=active)` trong một transaction, kiểm lại hạn link và `effective_end_at` tại request; chuyển vào Màn quét `/(checkin)/events/:eventId` (FR-26)

**Given** người dùng đã là CTV `active` của Sự kiện
**When** mở lại link
**Then** không tạo bản ghi mới, chuyển thẳng vào Màn quét

**Given** người dùng có bản ghi `checkers` `revoked`
**When** nhận lời mời bằng link mới
**Then** trả `CHECKER_REVOKED`, không kích hoạt lại; hiện "Bạn không còn quyền soát vé cho Sự kiện này." (AD-30, UX-DR33)

**Given** link hết hạn, bị thu hồi hoặc token sai
**When** mở link
**Then** hiện "Link mời đã hết hạn. Liên hệ BTC để nhận link mới." và không lộ tên Sự kiện khi token sai (UX-DR27)

**Given** CTV đã nhận
**When** đăng nhập lần sau
**Then** `checkin` cài đặt `AccessResolver` trả `assignedEventIds`; CTV chỉ truy cập được `/v1/checkin/events/:eventId/…` của Sự kiện được giao, không thấy dashboard BTC hay Sự kiện khác; bộ test cách ly có ca CTV truy cập Sự kiện khác → 403 (NFR-7, AD-26)

**And** Owner và Admin của BTC cũng vào được Màn quét của mọi Sự kiện trong BTC mà không cần lời mời (FR-29)

### Story 5.3: Quét Mã QR vé xanh/đỏ

As a CTV,
I want hướng camera vào Mã QR vé và biết ngay vé hợp lệ hay không,
So that hàng người ở cổng đi nhanh và không ai vào bằng vé giả hoặc vé đã dùng.

**Acceptance Criteria:**

**Given** lần đầu vào Màn quét
**When** trình duyệt chưa cấp quyền camera
**Then** hiện màn giải thích có nút "Bật camera" trước khi trình duyệt hỏi; bị từ chối → hướng dẫn bật lại theo Safari iOS/Chrome Android kèm nút "Tra tay" (UX-DR28)

**Given** camera đã bật
**When** ở Màn quét
**Then** `scanner-viewport` chạy liên tục; đỉnh màn hiện tên Sự kiện + số đã check-in; đáy có nút "Tra tay" ở vùng ngón cái; nhận được QR thì khóa quét cho tới khi kết quả đóng (UX-DR29)

**Given** client đọc được một mã
**When** gửi `POST /v1/checkin/events/:eventId/scans` với `{code, scanId}` (`scanId` UUID client sinh)
**Then** server kiểm chữ ký HMAC với khóa phiên bản `k` trước (khóa cũ còn verify được), sai → `BAD_SIGNATURE` mà không truy vấn DB; đúng → `ticketing.checkIn(tx, ticketId, eventId, userId, scanId)` gọi `event.assertCheckinOpen` rồi UPDATE có điều kiện (AD-15, AD-16)

**Given** UPDATE trả 1 dòng
**When** hiện kết quả
**Then** `scan-result-overlay` xanh toàn màn: icon tích tròn 96px, "Thành công", "{tên} · Vé k/N · {Hạng vé}" lấy từ bản chụp trên Vé, tiếng bíp nhẹ, tự đóng sau ~1,5 giây (FR-27, UX-DR30, AD-35)

**Given** UPDATE trả 0 dòng
**When** đọc lại Vé
**Then** cùng `scanId` → trả lại đúng kết quả lần đầu; cùng người quét trong 60 giây → kết quả trung tính "Bạn vừa check-in Vé này"; đã check-in bởi lượt khác → đỏ "Đã check-in lúc HH:MM · bởi {người}", với {người} là tên tài khoản nếu có (Google), "bạn" nếu là chính người đang quét, còn lại là nhãn vai trò Owner, Admin hoặc "CTV khác" (tài khoản OTP không có tên); không lộ email *(spec 5.3-a)*; Vé `cancelled`, của Sự kiện khác, Sự kiện đã kết thúc → đỏ "Vé không hợp lệ" + một dòng lý do theo `ScanResult` (`CANCELLED`, `VOIDED`, `OTHER_EVENT`, `EVENT_ENDED`…) (FR-27, FR-28, AD-15)

**Given** kết quả đỏ
**When** hiển thị
**Then** `scan-danger`, icon X bát giác, có âm thanh, giữ tới khi chạm "Chạm để quét tiếp"; mọi kết quả đọc bằng `aria-live="assertive"`; reduced motion → hiện tức thì (UX-DR30)

**And** response quét không bao giờ chứa Mã QR vé, SĐT hay email; schema `ScanResult` trong `packages/contracts` (AD-15)
**And** có metric riêng phía server cho lần quét (`tickee.checkin.scan.duration`). Phần "p95 từ lúc gửi tới lúc nhận kết quả < 1 giây ở staging" chuyển sang Story 9.2, vì Epic 5 chưa có staging (NFR-2) *(E5-4, retro Epic 5 F4)*

### Story 5.4: Quét song song và mất mạng

As a CTV đứng ở cổng có sóng yếu,
I want kết quả quét luôn đúng kể cả khi mạng chập chờn hoặc đồng nghiệp quét cùng vé,
So that không có "đỏ giả" làm khách bị chặn oan, và không vé nào vào hai lần.

**Acceptance Criteria:**

**Given** request quét không có phản hồi sau 3 giây
**When** client timeout
**Then** hiện `offline-banner` cố định trên cùng "Mất kết nối — chưa quét được", không đóng được; camera tạm dừng (khung mờ 50% + "Camera tạm dừng · tự thử lại"); tự thử lại với cùng `scanId`; tự ẩn khi có mạng (UX-DR31, AD-15)

**Given** request đầu đã check-in thành công nhưng phản hồi bị mất
**When** client thử lại cùng `scanId`
**Then** nhận lại kết quả xanh của lần đầu, không phải đỏ "đã check-in" (AD-15)

**Given** hai CTV quét cùng một Vé gần như đồng thời
**When** cả hai request tới server
**Then** đúng một người thấy xanh, người kia thấy đỏ kèm giờ và người quét lần trước (tên hoặc nhãn vai trò, như Story 5.3) (FR-28)

**And** có test tích hợp chạy N request check-in song song (khác `scanId`, khác người quét) trên cùng một Vé với Postgres thật: đúng 1 thành công, `checked_in_at` không đổi sau lượt đầu; và test thử lại cùng `scanId` trả cùng kết quả (FR-28, AD-15)
**And** không có hàng đợi quét offline; khi mất mạng chỉ báo, không ghi nhận cục bộ (ngoài phạm vi MVP)

### Story 5.5: Tra tay và check-in tay

As a CTV, Owner hoặc Admin,
I want tìm Vé theo SĐT hoặc email khi khách không mở được mã,
So that khách hợp lệ vẫn vào được mà tôi không phải đoán.

**Acceptance Criteria:**

**Given** ở Màn quét
**When** bấm "Tra tay"
**Then** `manual-lookup` mở dạng `Sheet` từ dưới lên, ô tìm tự focus, nhãn luôn hiện "SĐT hoặc email Người mua" (UX-DR32)

**Given** tôi gõ SĐT hoặc email
**When** dừng gõ ~200ms
**Then** server chuẩn hóa (SĐT về E.164, email chữ thường + trim) và khớp đầy đủ với thông tin Người mua trên bản chụp Đơn/Vé của Sự kiện này; không khớp một phần; hiện "N Vé khớp" và mỗi hàng gồm tên, Hạng vé · Vé k/N, badge trạng thái, nút "Check-in" (hàng đã check-in không có nút) (FR-29, AD-35)
**And** kết quả không bao giờ có Mã QR vé, SĐT hay email; không có kết quả → "Không tìm thấy Vé khớp."

**Given** tôi bấm "Check-in" trên một hàng
**When** gửi request kèm `Idempotency-Key`
**Then** đi qua cùng `ticketing.checkIn` như quét, tuân quy tắc một lần, `checked_in_by` = người bấm; kết quả hiện bằng cùng `scan-result-overlay` (FR-29, AD-15, AD-31)

**Given** CTV tra trong Sự kiện không được giao
**When** gọi API
**Then** 403; CTV chỉ tra trong Sự kiện được giao (NFR-7)

**Given** một người tra liên tục
**When** vượt giới hạn tốc độ tra tay theo user và IP (đếm trong Postgres)
**Then** trả `429` với thông báo thử lại sau (AD-31)


### Story 5.6: Thu hồi, khôi phục CTV và hết quyền

> **Epic 10 đổi nền quyền (06/12/2026):** "Owner hoặc Admin" đọc là "Owner hoặc Thành viên Sự kiện có quyền Quản lý CTV"; bảng `checkers` thành `event_members`; `CHECKER_REVOKED` thành `EVENT_ACCESS_REVOKED` (Story 10.1, 10.3).

As a Owner hoặc Admin,
I want thu hồi quyền của một CTV ngay lập tức,
So that người không còn làm việc cho tôi không quét được nữa.

**Acceptance Criteria:**

**Given** tab Check-in
**When** Owner hoặc Admin xem danh sách CTV
**Then** mỗi CTV có tên, email, thời điểm nhận, trạng thái và nút "Thu hồi" (đang hoạt động) hoặc "Khôi phục" (đã thu hồi) (UX-DR39)

**Given** tôi bấm "Thu hồi"
**When** xác nhận
**Then** `checkers.status` = `revoked`, ghi `revoked_by`, `revoked_at` và audit; lượt quét hoặc tra tay kế tiếp của CTV đó trả `CHECKER_REVOKED` vì quyền kiểm lại tại từng request, không cache (FR-26, AD-26)

**Given** CTV bị thu hồi hoặc Sự kiện đã quá `effective_end_at`
**When** CTV quét hoặc mở Màn quét
**Then** hiện màn hết quyền "Bạn không còn quyền soát vé cho Sự kiện này.", thêm "Sự kiện đã kết thúc." khi lý do là `EVENT_ENDED` (UX-DR33, AD-14)

**Given** tôi bấm "Khôi phục"
**When** xác nhận
**Then** `status` = `active`, audit ghi lại; CTV vào lại Màn quét được nếu Sự kiện chưa kết thúc (AD-30)

**And** Admin thu hồi được CTV; mọi endpoint qua bộ test cách ly BTC (AD-13)

### Story 5.7: Theo dõi check-in realtime

As a Owner hoặc Admin,
I want thấy số khách đã vào theo từng Hạng vé ngay khi CTV quét,
So that tôi biết cổng nào đông và còn bao nhiêu người chưa tới.

**Acceptance Criteria:**

**Given** tab Check-in
**When** mở
**Then** `checkin-progress` hiện "đã check-in / tổng Vé hợp lệ" tổng và theo từng Hạng vé, dạng số + thanh tiến độ (FR-30, UX-DR39)

**Given** một Vé được check-in (quét hoặc tay)
**When** transaction commit
**Then** `realtime.notify(tx, 'event_checkins_changed', …)` phát trong cùng transaction; tab Check-in và số ở đỉnh Màn quét của mọi CTV được giao cập nhật qua `useLiveResource` trong ~1 giây, không cần tải lại (FR-30, AD-17)

**Given** SSE bị cắt hoặc tab ẩn rồi hiện lại
**When** `visibilitychange`
**Then** refetch số liệu; mất SSE thì polling dự phòng theo `useLiveResource` (AD-17)

**And** CTV chỉ nhận topic của Sự kiện được giao; Owner/Admin chỉ nhận của BTC mình (NFR-7)

## Epic 6: Báo cáo Đơn và Google Sheets

Tab Đơn đầy đủ (câu trả lời form, bộ lọc, phân trang, Vé theo Hạng vé), xuất CSV, đồng bộ Google Sheets một chiều.

### Story 6.1: Tab Đơn đầy đủ

As a Owner hoặc Admin,
I want xem toàn bộ Đơn của Sự kiện kèm câu trả lời form và lọc được,
So that tôi tra cứu bất kỳ người mua nào mà không cần mở sao kê hay Sheet.

**Acceptance Criteria:**

**Given** tab Đơn của Sự kiện
**When** mở
**Then** bảng (< `md` là danh sách thẻ) gồm Mã Đơn · Người mua (tên, email, SĐT) · Vé theo Hạng vé · Số tiền · Trạng thái · Thời gian tạo/thanh toán; phân trang `cursor` + `limit`, không cuộn vô hạn (FR-31, UX-DR37, UX-DR46)
**And** dữ liệu đọc từ bản chụp trên Đơn qua read model của `ordering` (AD-33, AD-35)

**Given** tôi mở một Đơn
**When** xem chi tiết dạng `Sheet`
**Then** thấy câu trả lời form kèm nhãn câu hỏi lúc đặt, danh sách Vé (Vé k/N, Hạng vé, trạng thái check-in), lịch sử trạng thái; không hiện Mã QR vé (FR-31, AD-35)

**Given** bộ lọc
**When** chọn trạng thái (Đã thanh toán, Chờ thanh toán, Cần xử lý, Đã hủy, Đã hoàn tay) hoặc gõ mã Đơn/email/SĐT
**Then** danh sách lọc ở server, giữ bộ lọc trên URL; gõ SĐT/email khớp đầy đủ sau chuẩn hóa (FR-31, UX-DR37)
**And** tab Đơn chỉ để xem và lọc. Thao tác của Cần xử lý (duyệt tay, từ chối, hoàn tay, ghép) chỉ có ở hàng Cần xử lý (Story 4.3, 4.4) *(lệch có chủ đích so với `needs-action-row` của `EXPERIENCE.md`; Mason chốt 26/11/2026, spec 6.1)*

**Given** Sự kiện chưa có Đơn
**When** mở tab
**Then** empty-state "Chưa có Đơn nào. Gửi link Sự kiện để bắt đầu bán." + "Sao chép link" kèm toast "Đã sao chép" (UX-DR37)

**Given** tab Tổng quan
**When** story này xong
**Then** `recent-orders-block` có link "Xem tất cả Đơn" sang tab Đơn; `needs-action-card` dẫn sang tab Đơn đã lọc Cần xử lý (UX-DR35)

**And** route mới nằm trong bộ test cách ly; CTV bị 403 (AD-13, NFR-7)

### Story 6.2: Số liệu Vé theo Hạng vé trên Tổng quan

As a Owner hoặc Admin,
I want thấy mỗi Hạng vé đã bán, đang giữ và còn lại bao nhiêu,
So that tôi biết Hạng vé nào sắp hết để quyết định mở thêm suất.

**Acceptance Criteria:**

**Given** tab Tổng quan
**When** trang tải
**Then** có bảng Vé theo Hạng vé: đã bán · đang giữ chỗ · còn lại / sức chứa, đọc từ `ticket_type_inventory` qua read model (FR-31, AD-2, AD-33)
**And** bảng không có cột doanh thu theo Hạng vé (mockup `key-dashboard-event.html` có): `paid_amount` là của cả Đơn, nên không chia được theo Hạng vé khi duyệt tay lệch tiền *(lệch có chủ đích, spec 6.2)*
**And** hàng số liệu đủ bộ theo UX: `stat-card` doanh thu, `stat-card` check-in đã vào/tổng có thanh tiến độ, `needs-action-card` (UX-DR35)

**Given** một Đơn đổi trạng thái hoặc một Vé được check-in
**When** commit
**Then** số liệu cập nhật realtime qua `event_orders_changed` và `event_checkins_changed` bằng `useLiveResource` (AD-17)

**And** doanh thu chỉ tính Đơn `paid` theo `paid_amount` (tiền đã nhận, khớp danh sách hoàn tiền AD-28); Đơn `refunded` và `cancelled` không tính (FR-31)
**And** Story 3.11 dựng doanh thu bằng `total_amount`: story này đổi `ordering.eventRevenueOf` sang `SUM(paid_amount)` (spine AD-33) và thêm assert `revenue` vào test Duyệt tay lệch tiền (Đơn 300.000đ, nhận 250.000đ → doanh thu 250.000đ) *(Mason chốt 26/11/2026, E4-5 C1)*

### Story 6.3: Xuất CSV danh sách Đơn

As a Owner hoặc Admin,
I want tải toàn bộ Đơn ra file CSV,
So that tôi đối chiếu hoặc gửi kế toán bằng Excel.

**Acceptance Criteria:**

**Given** tab Đơn
**When** bấm "Xuất CSV"
**Then** tải file chứa mọi Đơn khớp bộ lọc hiện tại, mỗi Đơn một dòng, đủ các trường của danh sách cộng mỗi câu hỏi form một cột (nhãn lúc đặt), và hai cột số "Đã check-in" (số Vé `valid` đã check-in) và "Số Vé" (số Vé `valid` của Đơn). Không dùng một ô "k/N", vì Excel và Google Sheets đổi "2/3" thành ngày (FR-31) *(Mason chốt 27/11/2026, spec 6.3)*

**Given** file CSV
**When** mở bằng Excel
**Then** UTF-8 có BOM, tiếng Việt hiển thị đúng; số tiền là số nguyên VND; thời gian theo `Asia/Ho_Chi_Minh` (NFR-12)
**And** giá trị bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR được thoát để chống CSV injection

**Given** Sự kiện có nhiều Đơn
**When** xuất
**Then** server stream theo cursor, không nạp hết vào bộ nhớ; mã Đơn là `TK…`, không lộ id nội bộ (AD-20)

**And** mỗi lần xuất ghi `audit_events` (ai, Sự kiện, bộ lọc); BTC bị khóa vẫn xuất được (Architecture, câu hỏi mở UX #9)

### Story 6.4: Kết nối Google Sheets

As a Owner hoặc Admin,
I want nối Sự kiện với một Google Sheet,
So that đội của tôi xem danh sách Đơn ở nơi họ đã quen dùng.

**Acceptance Criteria:**

**Given** tab Cài đặt của Sự kiện chưa có kết nối
**When** bấm "Kết nối Google Sheets"
**Then** chạy OAuth riêng với scope `drive.file` (tách khỏi Google đăng nhập); xong thì Tickee tạo một spreadsheet mới trong Drive của người cấp, ghi hàng tiêu đề các cột Tickee quản lý và đẩy toàn bộ Đơn hiện có (FR-32, AD-23)

**Given** refresh token nhận được
**When** lưu
**Then** mã hóa AES-GCM với khóa có phiên bản (ciphertext tiền tố `v<k>:`), không bao giờ log hay trả về web (AD-23, NFR-6)

**Given** kết nối đã tồn tại
**When** xem tab Cài đặt
**Then** thấy link mở Sheet, trạng thái (`active` | `syncing` | `retrying` | `auth_revoked`), `last_synced_at` và nút "Ngắt kết nối"; mỗi Sự kiện tối đa một kết nối (AD-23)

**Given** tôi ngắt kết nối
**When** xác nhận
**Then** xóa token, dừng đồng bộ, Sheet giữ nguyên trong Drive; audit ghi lại

### Story 6.5: Đồng bộ Đơn và check-in lên Sheet trong 1 phút

As a Owner hoặc Admin,
I want Sheet tự cập nhật khi Đơn được thanh toán hoặc khách check-in,
So that số liệu trong Sheet luôn khớp dashboard mà không ai phải sửa tay.

**Acceptance Criteria:**

**Given** Sự kiện có kết nối Sheet
**When** Đơn chuyển `paid`, `review`, `cancelled`, `refunded` hoặc một Vé được check-in
**Then** enqueue `integration.sheet_row_changed {eventId, orderId}` trong cùng transaction (thêm vào `markPaid`, luồng Cần xử lý, hủy Đơn và `ticketing.checkIn`); handler đánh dấu dòng bẩn trong bảng của `integration` (AD-12, AD-23)

**Given** có dòng bẩn
**When** job flush theo kết nối chạy (mỗi Sự kiện tối đa một kết nối; singleton, debounce 45 giây để P95 ≤ 1 phút cả khi Đơn đổ liên tục) *(Quyết định 4 của spec 6.5, lệch có chủ đích với "tối đa một lần mỗi phút" ban đầu)*
**Then** tìm dòng theo cột mã Đơn, thiếu thì thêm; chỉ ghi các cột Tickee quản lý, không chạm cột BTC tự thêm; xóa đánh dấu sau khi ghi thành công; thay đổi tới trong lúc throttle không bị mất (FR-32, AD-23)

**Given** BTC chèn, xóa hoặc sắp xếp lại dòng trong Sheet
**When** flush lần sau
**Then** vẫn ghi đúng dòng theo mã Đơn

**Given** Google API lỗi tạm thời hoặc quota
**When** ghi thất bại
**Then** trạng thái `retrying`, ghi `last_error_code`, tự thử lại với backoff; không thông báo cho BTC; hết retry → dead-letter và cảnh báo vận hành (FR-32, AD-12, NFR-10)

**And** test với Google Sheets fake: P95 từ lúc Đơn `paid` tới lúc dòng xuất hiện ≤ 1 phút; dữ liệu đọc qua read model, không join chéo (AD-33)

### Story 6.6: Mất quyền Google Sheets và kết nối lại

As a Owner hoặc Admin,
I want được báo ngay khi Tickee không còn ghi được vào Sheet,
So that tôi kết nối lại trước khi đội mình làm việc với số liệu cũ.

**Acceptance Criteria:**

**Given** Google trả `invalid_grant` hoặc người cấp thu hồi quyền
**When** job flush chạy
**Then** kết nối chuyển `auth_revoked`, dừng thử lại; dòng bẩn vẫn được giữ (AD-23)

**Given** người cấp OAuth bị xóa khỏi BTC
**When** việc xóa commit
**Then** kết nối chuyển `auth_revoked` trong cùng luồng (AD-23)

**Given** kết nối `auth_revoked`
**When** Owner hoặc Admin mở dashboard
**Then** `reporting.notices` trả banner "Mất quyền ghi Google Sheets" kèm "Kết nối lại"; email báo một lần theo khóa chống gửi lặp (FR-32, UX-DR40, AD-34)

**Given** bấm "Kết nối lại"
**When** OAuth xong
**Then** dùng lại spreadsheet cũ nếu người cấp mới truy cập được, không thì tạo Sheet mới; flush mọi dòng bẩn và chuyển `active` (FR-32)
**And** sau `grantor_removed` (người cấp đã rời BTC), "Kết nối lại" luôn tạo Sheet mới, không dò Sheet cũ, vì Sheet cũ nằm trong Drive của người đã rời. Câu "Sheet nằm trong Drive của …" ghi đúng chủ file *(Mason chốt 28/11/2026, retro Epic 6 K1, K4; code ở action item E6-2)*

## Epic 7: Niềm tin, an toàn và vòng đời dữ liệu *(bắt buộc trước Sự kiện thật đầu tiên)*

Người mua báo cáo Sự kiện; Quản trị Tingee khóa/mở khóa Sự kiện hoặc BTC và hủy Sự kiện đang bị khóa; BTC hủy Sự kiện kèm danh sách hoàn tiền; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý. *(Story 7.7 đóng 01/12/2026; 7.5 và 7.6 viết lại 12/12/2026.)*

### Story 7.1: Hủy Sự kiện

As a Owner hoặc Admin,
I want hủy Sự kiện khi không thể tổ chức,
So that không ai mua thêm, Vé cũ không vào cổng được và mọi Người mua được báo ngay.

**Acceptance Criteria:**

**Given** Sự kiện `published` hoặc `hidden`
**When** bấm "Hủy Sự kiện"
**Then** `Dialog` nêu hậu quả (ngừng bán, vô hiệu mọi Vé, gửi email cho Người mua, BTC tự hoàn tiền) và yêu cầu gõ đúng tên Sự kiện mới bật nút xác nhận (FR-33, UX-DR41)

**Given** đã xác nhận
**When** gọi `flows.cancelEvent`
**Then** trong một transaction: khóa dòng Sự kiện `FOR UPDATE` và chuyển `cancelled` bằng compare-and-set; Đơn `pending` → `cancelled` (nhả chỗ); Đơn `paid` → `cancelled` với `cancel_reason = event_cancelled`; mọi Vé `valid` (kể cả đã check-in) → `cancelled`; enqueue email cho từng Người mua có Vé; audit ghi lại (FR-33, AD-27, AD-28, NFR-5)
**And** Đơn đang `review` → `cancelled` (`event_cancelled`) trong cùng transaction; `review_item` đang `open` của Đơn đó vẫn mở, và khoản tiền của mục nằm trong danh sách hoàn tiền của Story 7.2 (AD-28), vì Đơn `review` không ghi `paid_amount` *(Mason chốt 26/11/2026, E4-5 C3)*
**And** mục `open` gắn Đơn `cancelled` (`event_cancelled`) hoặc `refunded`, mọi loại, chỉ có "Đã hoàn tay" và "Bỏ qua". Cả hai chỉ đóng mục, Đơn giữ nguyên. Sửa `closesOnly` và `reviewActionsFor` (`payment/review-actions.ts`) cùng bảng thao tác chép ở web (`can-xu-ly/review-actions.tsx`). Có test cho kịch bản: Đơn `review` lệch tiền → Ghép đủ tiền → `paid` → hủy Sự kiện → "Đã hoàn tay" đóng được mục lệch tiền, kể cả sau khi Đơn đã `refunded` *(retro Epic 4 C2)*
**And** `cancelEvent` enqueue `integration.sheet_row_changed` bằng chính `tx` cho mọi Đơn mà lệnh đổi trạng thái hoặc có Vé đổi: Đơn `pending`/`paid`/`review` → `cancelled`, và Đơn có Vé `valid` → `cancelled` ("Đã check-in" và "Số Vé" trên Sheet chỉ đếm Vé `valid`). Nhánh `event_cancelled` của `markPaid` (Đơn `expired` → `cancelled`) cũng enqueue. Spec 7.1 chọn mỗi Đơn một job hay một job cấp Sự kiện đánh dấu mọi Đơn bẩn (Sự kiện 5.000 Đơn), miễn là cùng `tx`. Có test cho cả hai đường và cho rollback, như `sheet-row-changed.test.ts` (FR-32, AD-12, AD-23) *(retro Epic 6 F2)*
**And** Đơn `pending` bị hủy chưa từng trả tiền có trạng thái `cancelled`, thuộc `GOOGLE_SHEET_ORDER_STATUSES`, nên sẽ lên Sheet thành dòng mới "Đã hủy". Spec 7.1 chốt giữ hay loại các Đơn này khỏi Sheet, và lần đẩy đầu với flush dùng cùng một luật *(đối chiếu spec sau Epic 6)*

**Given** Sự kiện đã hủy
**When** người mua mở trang công khai, "Vé của tôi" hoặc link chia sẻ Vé
**Then** thấy "Sự kiện đã hủy", Vé hiện trạng thái Đã hủy và không còn Mã QR vé; quét Vé trả đỏ `CANCELLED` (AD-15)

**Given** tiền về cho Đơn của Sự kiện đã hủy sau thời điểm hủy
**When** IPN hoặc Đối soát bù xử lý
**Then** tạo `review_item` loại `event_cancelled`, không phát Vé; Đơn `expired` → `cancelled` (`event_cancelled`) thay vì `review` (sửa nhánh `event_cancelled` của `markPaid`); Đơn `cancelled`, `refunded` giữ nguyên (AD-3, AD-7, AD-28) *(E4-5 C3; đóng mục `deferred-work.md` "Đơn `review` chỉ có mục `event_cancelled`")*

**And** email hủy có tên Sự kiện, mã Đơn, số tiền đã trả và câu "BTC sẽ liên hệ hoàn tiền"; khóa idempotent theo `(event, order)` (AD-12)
**And** sửa Sự kiện, Hạng vé, link mời CTV đều bị chặn sau khi hủy; có test cho cả luồng hủy trong lúc có Đơn đang `pending`

### Story 7.2: Danh sách hoàn tiền và đánh dấu "Đã hoàn tay"

As a Owner hoặc Admin của Sự kiện đã hủy,
I want danh sách ai đã trả bao nhiêu và đánh dấu từng Đơn khi tôi hoàn xong,
So that tôi không sót người nào và biết lúc nào đã hoàn hết.

**Acceptance Criteria:**

**Given** Sự kiện `cancelled`
**When** mở dashboard của Sự kiện
**Then** banner "{n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền". Danh sách hoàn tiền là truy vấn động theo AD-28, mỗi khoản một dòng: (1) Đơn có `paid_amount` > 0 của Sự kiện chưa `refunded`; (2) mọi `review_item` còn `open` gắn Đơn của Sự kiện, mọi loại (`event_cancelled`, `amount_mismatch`, `orphan`, `duplicate_payment`), mở trước hay sau khi hủy, số tiền lấy từ `payment_events` của mục. `n` là số Đơn còn ít nhất một dòng (FR-33, UX-DR40, AD-28)

**Given** bấm "Xuất danh sách hoàn tiền"
**When** tải
**Then** CSV mỗi khoản một dòng: Người mua, SĐT, email, số tiền, mã Đơn, thời điểm thanh toán; cùng chuẩn CSV của Story 6.3 (UTF-8 BOM, chống CSV injection); audit ghi lại (FR-33)

**Given** một dòng Đơn (phần 1) trong danh sách
**When** bấm "Đã hoàn tay" và xác nhận
**Then** Đơn → `refunded` bằng compare-and-set kèm `Idempotency-Key`, ghi người thực hiện và thời điểm; `n` giảm ngay (FR-33, AD-3, AD-31, NFR-11)
**And** chuyển `cancelled → refunded` dùng lại `OrderReview.refund` của Story 4.4 (`ordering/order-review.ts`), vốn đã enqueue `integration.sheet_row_changed` bằng cùng `tx`. Viết đường chuyển mới thì phải enqueue như vậy (FR-32, AD-23) *(retro Epic 6 F2)*

**Given** danh sách không còn dòng nào
**When** mở dashboard
**Then** banner chuyển sang trạng thái "Đã hoàn tay hết" (UX-DR40)

**And** dòng `review_item` (phần 2) dùng chung thao tác "Đã hoàn tay" của Story 4.4 (mục → `resolved` `refunded`). Sau khi hủy, mọi Đơn có mục `open` đã ở `cancelled` (`event_cancelled`) hoặc `refunded` (Story 7.1). Vì vậy "Đã hoàn tay" bấm được ngay trên mọi dòng phần (2): BTC không phải "Từ chối" trước, và Người mua không nhận email "BTC đã hủy Đơn này" *(retro Epic 4 C3)*
**And** một khoản không bao giờ vào cả hai phần, vì "Duyệt tay phát Vé" của 4.4 đóng mục và ghi `paid_amount` qua `markPaid` trong cùng transaction

### Story 7.3: Người mua báo cáo Sự kiện

As a Người mua,
I want báo cáo một Sự kiện có dấu hiệu lừa đảo hoặc vi phạm,
So that Tingee xem xét trước khi có thêm người mất tiền.

**Acceptance Criteria:**

**Given** trang Sự kiện công khai
**When** bấm "Báo cáo Sự kiện"
**Then** yêu cầu đăng nhập (giữ `returnTo`), rồi mở form chọn lý do (danh mục trong `packages/contracts`) + mô tả (FR-35, UX-DR25)

**Given** gửi form
**When** thành công
**Then** tạo `event_reports(event_id, reporter_user_id, reason, description)`; hiện "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này."; lỗi → giữ nội dung + "Thử lại" (UX-DR25)

**Given** cùng người báo cáo lại cùng Sự kiện
**When** gửi
**Then** mỗi người tối đa một báo cáo mở cho mỗi Sự kiện; có giới hạn tốc độ theo user và IP (AD-31)

**And** BTC không thấy danh tính người báo cáo

### Story 7.4: Quản trị Tingee xem báo cáo và khóa/mở khóa

As a Quản trị Tingee,
I want xem các báo cáo và khóa ngay một Sự kiện hoặc cả BTC,
So that dừng bán ngay khi có dấu hiệu lừa đảo, mà không làm hỏng Vé của người đã mua hợp lệ.

**Acceptance Criteria:**

**Given** `/admin` (desktop, shadcn mặc định, yêu cầu step-up TOTP)
**When** mở mục Báo cáo
**Then** thấy danh sách báo cáo nhóm theo Sự kiện: tên Sự kiện, BTC, số báo cáo, lý do, thời gian, trạng thái xử lý; mở chi tiết thấy nội dung và nhật ký khóa (FR-35, UX-DR44, AD-26)

**Given** bấm "Khóa"
**When** `Dialog` mở
**Then** chọn khóa Sự kiện hay cả BTC, lý do bắt buộc (UX-DR44). *(12/12/2026: bỏ tùy chọn "Vô hiệu Vé đã phát"; Sự kiện lừa đảo xử lý bằng Story 7.5.)*

**Given** xác nhận khóa
**When** gọi `flows.lockEvent` hoặc `flows.lockOrganization`
**Then** ghi `locked_at`, `locked_by`, `lock_reason` (trục riêng, không đổi `status`); `sellability` trả `eventReason` = "Bị khóa" (trang Sự kiện hiện banner "Sự kiện tạm thời không nhận Đơn." như Story 2.10–2.11, UX-DR13) và tạo Đơn mới bị từ chối ngay; Đơn `pending` vẫn được trả tiền và phát Vé; Vé đã phát vẫn hợp lệ (FR-35, AD-21, AD-27, AD-28)

**Given** BTC bị khóa
**When** Owner hoặc Admin mở dashboard
**Then** banner "Bị khóa" kèm lý do; vẫn xem Đơn, check-in, xuất CSV nhưng không tạo hay mở bán Sự kiện (UX-DR40, Architecture câu hỏi mở UX #9)

**Given** bấm "Mở khóa"
**When** xác nhận
**Then** xóa khóa, `status` giữ nguyên như trước khi khóa; bán lại nếu Sự kiện còn bán được (AD-27)

**And** chi tiết Sự kiện/BTC có badge "Bị khóa" + nhật ký; mọi thao tác ghi `audit_events` (NFR-11)

### Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa

*(Viết lại 12/12/2026 theo Sprint Change Proposal 12/12/2026, thay "Vô hiệu Vé đã phát". Bỏ `flows.voidTickets` và `cancel_reason = voided`.)*

As a Quản trị Tingee,
I want hủy một Sự kiện lừa đảo đang bị khóa,
So that Vé của Sự kiện đó không vào cổng được và Người mua biết để đòi lại tiền.

**Acceptance Criteria:**

**Given** Sự kiện `published` hoặc `hidden` đang bị khóa, hoặc BTC của nó đang bị khóa
**When** Quản trị Tingee mở chi tiết Sự kiện ở `/admin` và bấm "Hủy Sự kiện"
**Then** `Dialog` hiện số Vé `valid` và số Người mua sẽ nhận email (cùng số liệu với `cancel-preview` của Story 7.1), nói rõ không hoàn tác được và bắt buộc ghi lý do (FR-35, UX-DR44)
**And** Sự kiện chưa bị khóa, và BTC của nó cũng không bị khóa, thì không có thao tác này. Quản trị Tingee khóa trước (Story 7.4)
**And** BTC bị khóa thì chi tiết BTC liệt kê các Sự kiện `published`/`hidden` kèm số Vé `valid`; Quản trị Tingee hủy từng Sự kiện

**Given** đã xác nhận
**When** gọi `POST /v1/admin/events/:eventId/cancel` (`@RequirePlatformAdmin`, dưới tiền tố `/v1/admin` để giới hạn IP phủ, bắt buộc `Idempotency-Key` như lock/unlock)
**Then** chạy trong một transaction đúng các bước của `flows.cancelEvent` (Story 7.1): Sự kiện → `cancelled`, Đơn, Vé, job `ordering.event-cancelled`, tín hiệu, revalidate trang (AD-28)
**And** chỉ khác hai điểm: bỏ bước kiểm khóa, và người làm là Quản trị Tingee. Kiểm khóa vẫn giữ nguyên cho lệnh hủy của BTC. Có test: BTC hủy Sự kiện đang khóa vẫn nhận `409`
**And** audit `event.cancelled` ghi người làm là Quản trị Tingee kèm lý do; `moderation_log` ghi một dòng; Sự kiện vẫn giữ trạng thái khóa
**And** gọi lại với Sự kiện đã `cancelled` thì trả `409 EVENT_STATUS_CONFLICT`

**Given** Sự kiện do Quản trị Tingee hủy
**When** job gửi email hủy cho Người mua
**Then** email nói Tingee đã hủy Sự kiện (không phải BTC) và Vé không còn dùng được. Email hướng dẫn đòi lại tiền: liên hệ BTC qua kênh liên hệ của BTC; nếu BTC không phản hồi thì liên hệ Tingee. Email vẫn idempotent theo `(event, order)` như Story 7.1 (AD-12)

**Given** Sự kiện đã hủy và đang bị khóa
**When** BTC mở danh sách hoàn tiền
**Then** danh sách, CSV và "Đã hoàn tay" chạy như Story 7.2, vì khóa không chặn hoàn tiền (7.4-a Quyết định 2). Có test cho `POST` "Đã hoàn tay" khi đang khóa *(retro Epic 7 C3)*
**And** Quản trị Tingee tải được CSV danh sách hoàn tiền của Sự kiện đó từ chi tiết Sự kiện ở `/admin`, cùng cột với CSV của Story 7.2, ghi audit `platform_admin.read`

**Given** quét hoặc tra tay Vé của Sự kiện này
**Then** đỏ `EVENT_CANCELLED` như Story 7.1
**And** mã `VOIDED` (chưa đường nào ghi) được gỡ khỏi contracts và check-in

### Story 7.6: Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý

*(Viết lại 12/12/2026 theo Sprint Change Proposal 12/12/2026. Từ 01/12/2026 Người mua không có tài khoản đăng nhập, nên bỏ thao tác tự phục vụ trên trang Tài khoản. Tài khoản Thành viên không đi qua story này; Owner xóa theo FR-2.)*

As a Người mua hoặc Owner,
I want yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý xử lý dữ liệu,
So that dữ liệu của tôi không còn được dùng, đúng quyền của tôi theo NĐ 13/2023.

**Acceptance Criteria:**

**Given** màn đồng ý (`/dong-y`), trang chính sách dữ liệu và chân email Vé
**When** người dùng đọc phần quyền của mình
**Then** thấy cách gửi yêu cầu xóa dữ liệu hoặc rút đồng ý qua kênh liên hệ của Tingee (kênh do Mason chốt cùng pháp chế, action item E7-2), thay cho câu hứa tự làm được "bất kỳ lúc nào" (FR-38)
**And** quy trình Tingee xác minh người yêu cầu (chủ email hoặc SĐT trên Đơn) ghi ở `docs/`

**Given** Quản trị Tingee nhận một yêu cầu đã xác minh
**When** mở `/admin` › "Yêu cầu dữ liệu" và tìm theo email hoặc SĐT
**Then** thấy các bản ghi khớp (`buyer_record`, `owner_account`), mỗi bản ghi có: số Đơn, Vé còn hiệu lực của Sự kiện chưa diễn ra, Đơn `pending`, Đơn `review`, Đơn trong danh sách hoàn tiền chưa `refunded`; mỗi lần tìm ghi audit `platform_admin.read` (AD-26, UX-DR24)
**And** Tài khoản Thành viên không hiện ở đây

**Given** người đó đang là Owner của một BTC, hoặc còn Đơn `pending`
**When** Quản trị Tingee chọn xóa
**Then** từ chối, báo rõ lý do: "Cần chuyển quyền Owner trước (Story 10.5)" hoặc "Chờ Đơn đang thanh toán kết thúc" (AD-24)

**Given** người đó có Đơn `review`, hoặc Đơn thuộc danh sách hoàn tiền chưa `refunded`
**When** xác nhận xóa
**Then** vẫn cho xóa, nhưng email và SĐT trên các Đơn đó được giữ lại (không ẩn danh) cho tới khi Đơn `refunded` hoặc mục Cần xử lý đóng, để BTC còn liên hệ hoàn tiền. `Dialog` nói rõ điều này. Job ẩn danh chạy lại khi Đơn đóng (NĐ 13: lưu giữ để thực hiện nghĩa vụ)

**Given** đủ điều kiện, lý do hoặc mã yêu cầu bắt buộc
**When** gọi `flows.deleteAccount` từ route dưới `/v1/admin` (`@RequirePlatformAdmin`, `Idempotency-Key`)
**Then** `identity` vô hiệu đăng nhập và xóa mọi phiên (với Owner cũ). Lệnh thay `users.email` và SĐT của bản ghi bằng giá trị ẩn danh duy nhất, gỡ mọi liên kết `accounts` ngay, không chờ job, rồi enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân khai báo trong `packages/contracts` (FR-38, AD-24)
**And** kết nối Google Sheets người đó cấp chuyển `auth_revoked` (`grantor_removed`) trong cùng transaction (AD-23)
**And** kết nối `auth_revoked` không giữ refresh token. Mọi lệnh chuyển `auth_revoked` (`invalid_grant`, người cấp thu hồi quyền, `grantor_removed`) xóa trắng `refresh_token` trong cùng UPDATE. Cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038), và migration xóa trắng token của các kết nối đang `auth_revoked`. "Kết nối lại" vẫn chạy vì luôn lấy token mới qua OAuth. Không gọi endpoint revoke của Google (AD-23, NFR-8) *(Mason chốt 28/11/2026, retro Epic 6 K5)*
**And** audit ghi người làm, mã yêu cầu và loại yêu cầu (xóa hay rút đồng ý), không ghi giá trị cá nhân

**Given** job `anonymize_user` chạy
**When** xong
**Then** tên, SĐT, email trên Đơn và Vé được thay bằng giá trị ẩn danh. Đơn, `payment_events` và `audit_events` không bị xóa cứng; số tiền, mã Đơn và thời điểm được giữ ở dạng tối thiểu (FR-38, NFR-8)
**And** giá trị ẩn danh của `orders.buyer_phone` và `orders.buyer_email` là giá trị mà `parseLookupQuery` (`packages/contracts/src/checkin.ts`) từ chối, nên tra tay không bao giờ ra Vé đã ẩn danh. Có test tra tay bằng chính giá trị ẩn danh *(retro Epic 5 S6)*
**And** người đó không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra. Vé đã phát vẫn check-in được bằng mã, nhưng không tra tay được (AD-24)
**And** handler `ordering.anonymize_user` dùng chính `tx` để enqueue `integration.sheet_row_changed` cho mọi Đơn bị ẩn danh, để lần flush kế tiếp ghi giá trị ẩn danh lên Sheet. Kết nối đang `auth_revoked` thì dòng được giữ trong hàng tồn đọng và ghi đè khi BTC kết nối lại (Story 6.5, 6.6, AD-12, AD-23) *(retro Epic 6 K2)*
**And** cột cá nhân ngoài Đơn được xử lý như sau:
  - `event_reports.reporter_user_id`, `reporter_ip_hmac`: gỡ; migration cho phép `NULL`, sửa `UPDATE_PROTECTED_COLUMNS`.
  - `event_reports.description`: ẩn danh.
  - `payout_accounts.created_by`, `account_name`, `account_last4` của các lần thử thất bại: xóa trắng.
  - Id Quản trị Tingee trên `moderation_log`, `event_reports.closed_by`, `events.locked_by`, `organizations.locked_by`: giữ nguyên, vì là tài khoản nội bộ và không đi qua luồng này.

**Given** người đó mua Vé lại bằng cùng email sau khi xóa
**When** tạo Đơn
**Then** tạo `buyer_record` mới, không nối với dữ liệu cũ. Unique email không trùng, vì email cũ đã được thay

**Given** yêu cầu là "Rút lại đồng ý" (không phải "Xóa dữ liệu")
**When** xác nhận
**Then** hệ quả giống xóa ở MVP; thời điểm rút đồng ý được lưu; `Dialog` nói rõ điều này (FR-38, NFR-8)

**And** có test kiểm mỗi cột cá nhân trong danh mục đều có handler ẩn danh; thiếu thì test fail
**And** thời hạn lưu dữ liệu Người mua (PRD Câu hỏi mở #8) chưa thuộc story này; chờ pháp chế (E7-2)

### Story 7.7: Quản trị Tingee đặt lại TOTP

*(Đóng 01/12/2026, không làm: TOTP đã gỡ, story hết đối tượng.)*

*(Thêm 09/11/2026, E2-4: chuyển AC "Đặt lại TOTP" từ Story 2.5; gộp hai mục "Đặt lại TOTP" trong `deferred-work.md`.)*

As a Quản trị Tingee,
I want đặt lại xác thực hai lớp cho người dùng mất cả thiết bị TOTP lẫn mã khôi phục,
So that họ lấy lại được tài khoản mà không phải tạo tài khoản mới.

**Acceptance Criteria:**

**Given** người dùng mất cả thiết bị TOTP lẫn mã khôi phục và liên hệ Tingee
**When** Quản trị Tingee (đã step-up) mở `/admin`, tìm user theo email và chọn "Đặt lại TOTP"
**Then** `Dialog` nêu hậu quả và bắt buộc ghi lý do; user chưa bật 2FA thì không có thao tác này (UX-DR44)

**Given** đã xác nhận
**When** thực hiện
**Then** trong một transaction: TOTP và mã khôi phục bị xóa, mọi session của user bị hủy, 2FA về trạng thái chưa bật; audit ghi người làm, user và lý do, không ghi giá trị cá nhân (FR-1, AD-18, AD-26)
**And** email báo cho user và Owner/Admin của các BTC user thuộc

**And** quy trình hỗ trợ (cách Tingee xác minh người yêu cầu) ghi ở `docs/` trước Sự kiện thật đầu tiên

## Epic 8: Lan truyền *(Should/Could, cắt được)*

Social Ticket Card cho Story; dòng giới thiệu Tickee ở trang Sự kiện và email Vé.

### Story 8.1: Social Ticket Card để đăng Story

As a Người mua,
I want tải một ảnh đẹp về Vé của mình để đăng Story,
So that bạn bè thấy tôi sắp đi Sự kiện mà không ai lấy được Vé của tôi.

**Acceptance Criteria:**

**Given** Chi tiết Vé của một Vé `valid` (trong "Vé của tôi")
**When** xem
**Then** có nút "Tải ảnh Story"; Vé Đã hủy, đã hết hiệu lực hoặc xem qua link chia sẻ không có nút (FR-25, UX-DR23)

**Given** bấm "Tải ảnh Story"
**When** `apps/web` sinh ảnh tại route ảnh của web (cùng cơ chế ảnh OG)
**Then** ảnh PNG 1080×1920 trên nền `stage`: ảnh Sự kiện (nếu có) bo `rounded.lg`, eyebrow, tên Sự kiện, ngày-giờ, địa điểm, Hạng vé, tên BTC, chân wordmark "tickee" + dòng giới thiệu Tickee; không có hình cuống vé (FR-25, UX-DR23, AD-11)

**Given** ảnh được tạo
**When** kiểm nội dung
**Then** không chứa Mã QR vé, mã Vé, mã Đơn, chữ ký hay tên Người mua; route ảnh chỉ nhận `ticketId` của chính người đăng nhập và đọc dữ liệu Sự kiện công khai, Vé không thuộc người dùng → 404 (FR-25, AD-16, NFR-7)
**And** có test kiểm ảnh/props đầu vào không mang trường nào trong danh sách cấm

**Given** trình duyệt hỗ trợ Web Share API có file
**When** ảnh sẵn sàng
**Then** mở bảng chia sẻ hệ thống; không hỗ trợ → tải ảnh về máy (UX-DR23)

**Given** đang tạo ảnh hoặc lỗi
**When** chờ
**Then** spinner trong nút; lỗi → toast "Chưa tạo được ảnh. Thử lại." (UX-DR23)

### Story 8.2: Dòng giới thiệu Tickee

As a Tingee,
I want mỗi trang Sự kiện và email Vé giới thiệu nhẹ Tickee,
So that người mua và BTC khác biết tới Tickee mà không làm phiền trải nghiệm mua.

**Acceptance Criteria:**

**Given** trang Sự kiện công khai
**When** cuộn tới chân trang
**Then** có `tickee-referral-line` với copy trong `packages/contracts` và link về `/` kèm tham số nguồn `utm_source=event_page` (FR-36, UX-DR26)

**Given** email Vé
**When** người mua mở
**Then** chân email có cùng dòng giới thiệu, link `/` kèm `utm_source=ticket_email` (FR-36)

**And** dòng giới thiệu không nằm trên `ticket-card`, màn thanh toán hay Màn quét; dùng `typography.meta`, không cạnh tranh với hành động chính (UX-DR46)
**And** tham số nguồn không chứa thông tin cá nhân hay mã Đơn (NFR-8)

## Epic 9: Lên môi trường thật *(đóng không làm 06/12/2026)*

Tickee chạy trên staging và production của nhà cung cấp đã chốt theo ý kiến pháp chế: deploy an toàn, sao lưu và khôi phục được, email vào hộp thư chính, uptime đo từ bên ngoài, và chịu được một đợt mở bán đông người. Epic làm sau Epic 5–8, vì phải chốt nhà cung cấp hạ tầng, email và giám sát (NĐ 53/2022) trước. Code không phụ thuộc nhà cung cấp nhờ AD-22. *(Tách từ Story 4.7 và chuyển Story 5.8 sang, 19/11/2026, `sprint-change-proposal-2026-11-19-tach-story-4-7.md`.)*

### Story 9.1: Môi trường staging/production, deploy và diễn tập khôi phục

*(Tách từ Story 4.7 ngày 19/11/2026. Điều kiện bắt đầu: đã chốt nhà cung cấp hạ tầng, email và giám sát theo ý kiến pháp chế về NĐ 53/2022, và ghi vào AD-22, AD-36. Các mục checklist deploy và hạ tầng ghi "Story 4.7" trong `deferred-work.md` thuộc story này.)*

As a đội vận hành Tickee,
I want deploy an toàn lên staging và production và chứng minh khôi phục được dữ liệu,
So that Checkout, IPN và check-in luôn chạy, và một sự cố DB không làm mất tiền hay Vé.

**Acceptance Criteria:**

**Given** ba môi trường `local` (Tingee fake), `staging` (Tingee UAT), `production` (Tingee PROD)
**When** cấu hình
**Then** mỗi nơi một `TINGEE_BASE_URL` và một bộ `TINGEE_CREDENTIAL_KEYS` riêng; credential Tingee là của từng BTC; secret tiêm từ secret store của nền tảng, danh sách biến khớp schema Zod của `config` (AD-36)

**Given** PR được merge vào `main` và CI xanh (Story 4.7)
**When** pipeline chạy
**Then** staging tự deploy image tag theo commit SHA: vai `migrate` chạy trước, rồi đổi phiên bản `api`/`worker`; migration luôn tương thích ngược; pipeline không chạy hai lượt deploy chồng nhau (AD-36)

**Given** một tag release
**When** người có quyền bấm deploy production
**Then** deploy thủ công theo tag với cùng trình tự; topology tối thiểu ≥ 2 `api` sau load balancer, ≥ 1 `worker`; load balancer dùng `/readyz` (DB và `LISTEN`); edge phục vụ API bằng HTTP/2 vì nhiều trang giữ SSE dài hạn (AD-36, NFR-4)

**Given** đang deploy
**When** instance cũ nhận `SIGTERM`
**Then** không mất IPN nào trong lúc deploy, kiểm bằng test gửi IPN liên tục trong một lượt deploy staging (AD-36, NFR-4)

**Given** staging
**When** chạy bộ test hợp đồng với Tingee UAT bằng một tài khoản merchant UAT để thử (tạo link, IPN ký thật, tra trạng thái theo `orderId`, đọc danh sách tài khoản (`get-va-paging`))
**Then** bộ test chạy được bằng một lệnh và theo lịch; lỗi thì cảnh báo vận hành (AD-36)

**Given** staging và production
**When** gửi email OTP, email Vé và cảnh báo vận hành
**Then** email đi qua nhà cung cấp SMTP đã chốt, qua `EmailTransport`; domain gửi có SPF, DKIM và DMARC; email OTP và email Vé thử gửi tới Gmail và Outlook không rơi vào spam (AD-22) *(mới, 19/11/2026)*

**Given** staging và production sau load balancer
**When** cấu hình api
**Then** `TRUST_PROXY_HOPS` bằng đúng số proxy thật trước api. Sau lần deploy đầu và mỗi lần đổi topology, kiểm IP client mà api thấy (log đã che, hoặc endpoint chẩn đoán chỉ cho Quản trị Tingee) trước khi mở traffic (FR-4, AD-26) *(E4-7, retro Epic 4 E2)*
**And** edge bỏ header `traceparent`/`tracestate` do client gửi trước khi tới api; chọn backend giám sát và nối endpoint OpenTelemetry. `OTEL_EXPORTER_OTLP_ENDPOINT` ra ngoài mạng nội bộ phải là `https` khi có `OTEL_EXPORTER_OTLP_HEADERS` (NFR-10) *(retro Epic 4 D6)*
**And** `SHOW TimeZone` của Postgres là `UTC` hoặc múi giờ không có DST (luật `ticket_issuance_drop` của 4.6-e lùi cửa sổ 7 ngày bằng `make_interval(days => …)`)

**Given** load balancer, ingress, CDN và server Next ở staging, production
**When** cấu hình log truy cập
**Then** log không ghi giá trị bộ lọc Người mua trên URL: `q` của `GET /v1/orgs/:orgId/events/:eventId/orders` và `…/orders/export`, `tim` của trang tab Đơn (`?tab=don`). Bỏ query string hoặc che hai tham số này; kiểm bằng một request thử rồi đọc log của từng tầng (AD-35, NFR-8) *(retro Epic 6 D1)*

**Given** image `web`
**When** pipeline build và deploy
**Then** web có image gắn tag theo commit SHA, deploy cùng trình tự với `api`/`worker` (api trước web khi contract thêm trường bắt buộc). Image có font OG `apps/web/assets/fonts/*.ttf`. Nếu dùng `output: 'standalone'` thì chạy test tiến trình `apps/web/test/start.process.test.ts` trên image, để chắc server vẫn gọi `register()` của `instrumentation.ts` *(retro Epic 4 E3)*

**Given** bucket ảnh Sự kiện trên nhà cung cấp đã chốt (staging, production)
**When** dựng bucket
**Then** bucket bật CORS `GET` cho origin web. Trước khi mở upload ảnh, lặp lại 8 bước kiểm tay presign của spec 4.8-a trên nhà cung cấp thật: PUT dư 1 byte hoặc khác `content-type` đã ký bị từ chối, liệt kê bucket ẩn danh bị từ chối, CORS đúng origin (AD-22) *(retro Epic 4 E3)*
**And** khi đặt CDN trước web, revalidate Sự kiện purge cả `/e/{slug}` lẫn đường dẫn ảnh OG của Sự kiện

**Given** runbook xoay khóa Mã QR vé (`TICKET_QR_KEYS`; `deferred-work.md`, mục "Quy trình xoay khóa QR")
**When** viết runbook và diễn tập ở staging
**Then** runbook chọn một phương án ký lại (giữ khóa cũ tới khi mọi Vé của nó qua `effective_end_at`, công cụ ký lại tính lại `share_token_hash`, hoặc tách khóa link chia sẻ) và có lệnh tra `SELECT qr_key_version, count(*) FROM tickets WHERE status = 'valid' GROUP BY 1`. Khóa đã lộ không bao giờ được giữ lại trong `TICKET_QR_KEYS`; giữ khóa cũ chỉ áp cho xoay định kỳ (AD-16) *(retro Epic 5 S2)*
**And** lệnh quét chỉ nhận Mã QR vé có phiên bản khóa `k` bằng `tickets.qr_key_version` (thêm điều kiện vào UPDATE check-in của AD-15)
**And** mã đúng dạng mà instance thiếu phiên bản khóa thì phát marker `ticket_qr_key_missing` và gắn thuộc tính `unknown_key` cho metric quét, thay vì trả đỏ `BAD_SIGNATURE` mà không log gì *(retro Epic 5 S2, S3)*

**Given** runbook xoay khóa `GOOGLE_SHEETS_TOKEN_KEYS` (gộp cùng tài liệu với runbook xoay khóa Mã QR vé)
**When** viết runbook và diễn tập ở staging
**Then** runbook có lệnh tra phiên bản khóa đang dùng (`SELECT split_part(refresh_token, ':', 1), count(*) FROM sheet_connections WHERE refresh_token IS NOT NULL GROUP BY 1`, và tương tự cho `sheet_oauth_states.code_verifier`). Runbook chọn một cách bỏ khóa cũ: giữ khóa cũ tới khi không còn ciphertext nào dùng nó, hoặc công cụ mã hóa lại. Khóa đã lộ phải mã hóa lại ngay rồi bỏ khỏi env (AD-23, AD-36) *(retro Epic 6 K6)*
**And** instance thiếu phiên bản khóa của một ciphertext đang dùng thì phát cảnh báo vận hành ngay, không chờ tới lúc flush vào dead-letter trong khi UI vẫn `active`

**Given** Postgres production có PITR và failover tự động
**When** cấu hình sao lưu
**Then** RPO ≤ 5 phút, RTO ≤ 1 giờ, giữ 14 ngày (NFR-5)
**And** trước Sự kiện thật đầu tiên có một lần diễn tập khôi phục về một thời điểm sang môi trường riêng, đo thời gian thực tế và ghi biên bản trong `docs/`; không đạt RTO thì chưa chạy Sự kiện thật

**And** uptime của Checkout, IPN và check-in được đo bằng kiểm tra từ bên ngoài, báo cáo theo tháng so với mục tiêu 99,9% (NFR-4, NFR-10)

### Story 9.2: Kiểm thử tải NFR-3 trên staging

*(Chuyển từ Story 5.8 ngày 19/11/2026, AC giữ nguyên. Các mục ghi "5.8" trong `deferred-work.md` thuộc story này. Cần staging của Story 9.1.)*

As a đội Tickee,
I want chứng minh hệ thống chịu được một đợt mở bán đông người trước Sự kiện thật đầu tiên,
So that chúng tôi biết không bán quá số suất và biết khi nào phải làm phòng chờ.

**Acceptance Criteria:**

**Given** staging với topology tối thiểu (≥ 2 `api`, ≥ 1 `worker`) và Tingee UAT hoặc fake Gateway có độ trễ giống thật
**When** chạy kịch bản tải 5.000 người dùng ảo cùng mua một Sự kiện 300 Vé (tải trang công khai → availability → tạo Đơn → IPN giả lập)
**Then** tổng Vé đã phát ≤ 300, `sold + held` không bao giờ vượt `capacity`, job đối chiếu tồn kho không báo lệch (NFR-3, AD-2)

**Given** cùng lượt chạy
**When** đo
**Then** báo cáo p95 trang công khai, availability, tạo Đơn, tạo link Gateway (< 2 giây) và IPN → Vé hiện trên trình duyệt (< 3 giây); tỉ lệ lỗi 5xx; số request bị giới hạn tốc độ (NFR-1, NFR-2, AD-31, AD-37)
**And** đo thời gian tải `/e/{slug}` với mạng 4G giả lập (throttling) trên cấu hình thiết bị di động tầm trung, mục tiêu dưới 2 giây; kết quả ghi trong cùng báo cáo (FR-10, NFR-1) *(chuyển từ Story 2.11, E2-4)*

**Given** kịch bản check-in song song (vd. 20 CTV quét 300 Vé, có quét trùng)
**When** chạy
**Then** p95 quét < 1 giây, đo phía client: script tải tính từ lúc gửi `POST /v1/checkin/events/:eventId/scans` tới lúc nhận đủ response (gồm mạng, session và guard), tính cả lượt đỏ; không Vé nào check-in hai lần (NFR-2, FR-28; chuyển từ AC 5.3)
**And** báo cáo ghi kèm p95 của `http.server.request.duration` cho route quét và của `tickee.checkin.scan.duration` để chẩn đoán, không dùng làm tiêu chí *(Mason chốt 26/11/2026, E5-4)*
**And** trong cùng lượt chạy, đo tải fan-out realtime: mỗi check-in làm mọi client đang mở tải lại `GET /v1/checkin/events/:eventId` (khoảng 7 câu SQL mỗi lần). Ghi p95 của GET này và tải DB (`deferred-work.md`, mục 5.7 có `story: 9.2`) *(retro Epic 5 R7)*

**And** script tải nằm trong repo, chạy lại được bằng một lệnh; kết quả lưu thành báo cáo trong `docs/`
**And** nếu không đạt, báo cáo ghi rõ điểm nghẽn và kích hoạt điều kiện xem lại phòng chờ (AD-37, Câu hỏi mở #5 của PRD)

## Epic 10: Phân quyền theo Sự kiện

Owner mời người vào từng Sự kiện với tập quyền tự chọn; người được mời chỉ thấy và thao tác đúng Sự kiện đó. Vai Admin toàn BTC bị bỏ; CTV thành Thành viên Sự kiện chỉ có quyền Soát vé. *(Thêm 06/12/2026 theo `sprint-change-proposal-2026-12-06-phan-quyen-theo-su-kien.md`.)*

**Thứ tự:** làm sau Story 7.5, trước Story 7.6. Các story làm theo thứ tự 10.1 → 10.5; mỗi story chạy được với những story trước nó.

**Thuật ngữ quyền cấp Sự kiện** (AD-26): `event.edit` (Sửa Sự kiện), `event.lifecycle` (Vòng đời Sự kiện), `orders.view` (Xem Đơn), `review_queue.handle` (Xử lý "Cần xử lý"), `checkers.manage` (Quản lý CTV), `checkin.scan` và `checkin.lookup` (Soát vé). Bộ quyền dựng sẵn: `scanner` (Soát vé), `manager` (mọi quyền cấp Sự kiện).

### Story 10.1: Nền quyền theo Sự kiện

As a Owner,
I want quyền của người khác trong BTC được tính theo từng Sự kiện,
So that người tôi nhờ lo một Sự kiện không đọc hay sửa được Sự kiện khác của tôi.

**Acceptance Criteria:**

**Given** `packages/contracts`
**When** khai báo quyền
**Then** quyền chia hai nhóm rời nhau: cấp BTC (`org.read`, `events.create`, `members.manage`, `payout_account.manage`, `token.view`, `token.purchase`, `token_alert.manage`, `org_reports.view`) và cấp Sự kiện (bảy quyền ở đầu epic); `ROLE_PERMISSIONS` và giá trị `admin` của `Role` bị bỏ; có `EVENT_PERMISSION_PRESETS` (`scanner`, `manager`) (FR-4, AD-26)
**And** `events.manage` cũ được thay ở mọi route: tạo Sự kiện và tải ảnh khi tạo → `events.create`; sửa thông tin, Hạng vé, form mua, giới hạn Vé/Đơn, Google Sheets → `event.edit`; mở bán, Ẩn, Hiện lại, Kết thúc, Hủy → `event.lifecycle`

**Given** mô-đun mới `event-access` (AD-10)
**When** chạy migration
**Then** có bảng `event_members(organization_id, event_id, user_id, permissions text[], status, invited_via, invited_by, revoked_by, revoked_at)` với unique `(event_id, user_id)`, CHECK `permissions` khác rỗng và chỉ chứa quyền cấp Sự kiện, CHECK trạng thái thu hồi như `checkers` hiện nay (AD-30)
**And** mọi dòng `checkers` được chép sang `event_members` với bộ `scanner`, `invited_via = link`, giữ `status`, `revoked_by`, `revoked_at`, `created_at`; bảng `checker_invites` chuyển quyền sở hữu sang `event-access`
**And** mọi dòng `members` vai `admin` bị xóa; mã không còn ghi vai `admin` (Q2: chưa có dữ liệu production)
**And** dependency-cruiser chấp nhận sơ đồ mới: `event-access → event`, `event-access → identity`, `checkin → event-access`; không có vòng (AD-10)

**Given** một route `@RequirePermission` có `:eventId` (dưới `/v1/orgs/:orgId/events/:eventId/…` hoặc `/v1/checkin/events/:eventId/…`)
**When** người gọi là Owner của BTC sở hữu Sự kiện
**Then** qua, với `EventAccessContext.isOwner = true`
**When** người gọi có dòng `event_members` `active` của đúng Sự kiện và có quyền route yêu cầu
**Then** qua, với `permissions` là tập quyền của dòng đó
**When** dòng `active` thiếu quyền route yêu cầu
**Then** `403 FORBIDDEN_ROLE`
**When** dòng là `revoked`
**Then** `403 EVENT_ACCESS_REVOKED`
**When** Sự kiện không tồn tại, không thuộc `:orgId`, `eventId` sai dạng, hoặc người gọi không có dòng nào
**Then** `403 NOT_A_MEMBER`, cùng một câu, không lộ Sự kiện có thật (AD-26)

**Given** một route chỉ có `:orgId` khai báo quyền cấp BTC
**When** người gọi không phải Owner
**Then** `403 NOT_A_MEMBER` nếu không có dòng `active` nào trong BTC, còn lại `403 FORBIDDEN_ROLE` (AD-26)

**Given** một route chỉ có `:orgId` khai báo quyền cấp Sự kiện (danh sách Sự kiện, hàng Cần xử lý, thông báo trạng thái, SSE cấp BTC)
**When** người gọi là Thành viên có quyền đó ở ít nhất một Sự kiện của BTC
**Then** qua với `AccessContext.eventPermissions`; service lọc bằng `eventScope(ctx, permission)` nên chỉ trả dòng của các Sự kiện có quyền; dòng không gắn Sự kiện nào chỉ Owner thấy (AD-13)
**And** `/v1/orgs/:orgId/review-items/:itemId` và mọi route cấp BTC khác trỏ tới đối tượng thuộc Sự kiện đọc đối tượng qua `eventScope`; đối tượng ngoài Sự kiện được giao trả mã "không tìm thấy" của route đó

**Given** người không phải Owner có `checkin.scan` hoặc `checkin.lookup`
**When** Sự kiện đã quá `effective_end_at` hoặc đã bị hủy
**Then** `403 EVENT_ENDED` hoặc `403 CHECKIN_EVENT_CANCELLED` như hiện nay; quyền cấp Sự kiện khác không bị chặn theo thời gian (AD-14)

**Given** CTV đã nhận link soát vé trước story này
**When** họ mở Màn quét, quét hoặc tra tay
**Then** mọi thứ chạy như trước trên `event_members`; nhận link soát vé mới ghi dòng `event_members` bộ `scanner`; thu hồi và khôi phục ở tab Check-in vẫn chạy (FR-26, NFR-2)

**Given** web
**When** Owner mở dashboard sau story này
**Then** mọi mục và thao tác vẫn dùng được; trang Thành viên không còn form mời Admin và hiện `empty-state` "Mời người vào từng Sự kiện ở tab Thành viên của Sự kiện." (tab đó có ở Story 10.2); điều hướng đọc quyền từ contracts mới, không còn nhánh theo vai `admin`

**And** `GET /v1/me/memberships` trả `{ organizations, events }`: BTC mà người gọi là Owner, và từng Sự kiện người gọi là thành viên `active` kèm BTC và tập quyền (AD-26)
**And** bộ test cách ly thêm hai lượt chạy trong CI: Thành viên của Sự kiện A gọi mọi route có decorator quyền với Sự kiện B cùng BTC (phải `403`; route danh sách không chứa dòng của B), và gọi mọi route cấp BTC chỉ dành cho Owner (phải `403`) (AD-13, NFR-7)
**And** mọi test và e2e cũ dùng vai Admin được chuyển sang Owner hoặc Thành viên Sự kiện có quyền tương ứng; không test nào bị bỏ mà không có test thay

### Story 10.2: Owner mời và quản lý Thành viên Sự kiện

> **Thay bởi Epic 11 (09/12/2026):** lời mời qua email và link soát vé chung không còn; Thành viên Sự kiện là Tài khoản Thành viên do Owner tạo. AC dưới đây giữ làm lịch sử.

As a Owner,
I want mời một người vào đúng một Sự kiện bằng email và chọn họ được làm gì,
So that tôi giao việc mà không giao cả BTC.

**Acceptance Criteria:**

**Given** tôi là Owner ở tab "Thành viên" của một Sự kiện
**When** tôi nhập email, chọn bộ quyền "Quản lý Sự kiện", "Soát vé" hoặc "Tùy chọn" (tích từng quyền; Soát vé là một ô gồm cả quét và tra tay) rồi bấm "Mời"
**Then** `POST /v1/orgs/:orgId/events/:eventId/invitations` (`members.manage`) tạo `event_invitations` với token ngẫu nhiên 128 bit (DB lưu hash), hạn 7 ngày; lời mời còn hiệu lực trước đó của cùng email ở Sự kiện này bị thu hồi; enqueue `event-access.send-invitation` bằng chính `tx` (FR-2, AD-12, AD-30)
**And** email nêu tên Sự kiện, tên BTC và danh sách quyền bằng tiếng Việt; audit `event_member.invited` ghi email dạng đã che và danh sách quyền (AD-18)
**And** tập quyền rỗng, quyền không thuộc nhóm cấp Sự kiện, hoặc chỉ một trong hai quyền `checkin.*` → `422`; mời chính email của Owner → `409`

**Given** người được mời mở link trong email
**When** chưa đăng nhập hoặc đã đăng nhập
**Then** màn xem trước hiện tên Sự kiện, tên BTC và danh sách quyền sẽ nhận; link sai, hết hạn, đã dùng hoặc đã bị thu hồi hiện một thông báo chung, không lộ tên Sự kiện (AD-30)
**When** họ đăng nhập bằng tài khoản có đúng email của lời mời và bấm "Nhận"
**Then** `flows.acceptEventInvitation` ghi dòng `event_members` `active`, `invited_via = email`, trong một transaction dưới khóa `FOR SHARE` của Sự kiện; lời mời được đánh dấu đã nhận; audit `event_member.joined`; web đưa họ vào Sự kiện đó
**When** tài khoản đang đăng nhập có email khác
**Then** không ghi gì; hiện "Lời mời này gửi cho {email đã che}. Đăng nhập bằng email đó để nhận."
**When** họ đã có dòng `active` ở Sự kiện (vd. đã nhận link soát vé)
**Then** tập quyền thành hợp của tập cũ và tập trong lời mời; audit `event_member.permissions_changed`
**When** họ có dòng `revoked` ở Sự kiện
**Then** `403 EVENT_ACCESS_REVOKED`, không kích hoạt lại (AD-30)
**When** họ là Owner của BTC
**Then** trả thành công, không ghi dòng nào

**Given** tab "Thành viên" của Sự kiện
**When** Owner mở
**Then** thấy danh sách thành viên (tên, email, các quyền, cách vào: email hay link, thời điểm nhận, trạng thái) và lời mời đang chờ (email, quyền, hạn) kèm "Thu hồi lời mời"; `GET` cần `members.manage`
**And** người chỉ có bộ `scanner` cũng nằm trong danh sách này

**Given** một thành viên `active`
**When** Owner sửa quyền và lưu
**Then** `PATCH …/members/:memberId` (`members.manage`) thay tập quyền; có hiệu lực ở request kế tiếp của người đó; audit `event_member.permissions_changed` ghi quyền trước và sau; gỡ `event.edit` của người cấp quyền Google Sheets thì kết nối chuyển `auth_revoked` như khi thu hồi
**When** Owner bấm "Thu hồi" và xác nhận
**Then** `flows.revokeEventMember` đặt dòng thành `revoked`, ghi `revoked_by`, `revoked_at`; nếu người đó là người cấp quyền Google Sheets của Sự kiện thì kết nối chuyển `auth_revoked` (mã `grantor_removed`) trong cùng transaction, thay cho `flows.removeMember` (AD-23, AD-30); request kế tiếp của người đó vào Sự kiện nhận `403 EVENT_ACCESS_REVOKED`; audit `event_member.revoked`
**When** Owner bấm "Khôi phục"
**Then** dòng về `active` với tập quyền trước khi thu hồi; audit `event_member.restored`

**Given** người gọi không phải Owner
**When** gọi bất kỳ endpoint nào của story này trừ xem trước và nhận lời mời
**Then** `403`; không Thành viên Sự kiện nào mời, sửa quyền hay thu hồi được người có quyền ngoài Soát vé, kể cả sửa quyền của chính mình (FR-4, AD-26)

**And** web của người vừa bị thu hồi hiện `Dialog` "Bạn không còn quyền ở Sự kiện {tên}." rồi về danh sách Sự kiện còn lại, hoặc trang chủ nếu không còn Sự kiện nào
**And** các endpoint không nhận `Idempotency-Key`; gửi lại lệnh thu hồi hay khôi phục khi đã ở trạng thái đích trả `204`, không ghi gì
**And** mọi endpoint mới qua bộ test cách ly của Story 10.1 (AD-13)

### Story 10.3: Soát vé trên mô hình mới

> **Thay bởi Epic 11 (09/12/2026):** lời mời qua email và link soát vé chung không còn; Thành viên Sự kiện là Tài khoản Thành viên do Owner tạo. AC dưới đây giữ làm lịch sử.

As a Thành viên Sự kiện có quyền Quản lý CTV,
I want tạo link soát vé và thu hồi người soát vé của Sự kiện tôi phụ trách,
So that tôi tự lo đội soát vé mà không cần Owner có mặt.

**Acceptance Criteria:**

**Given** tôi là Owner, hoặc Thành viên có `checkers.manage` ở Sự kiện
**When** tôi mở tab Check-in
**Then** tôi tạo, sao chép và tạo lại link soát vé như Story 5.1; danh sách bên dưới chỉ gồm thành viên có tập quyền nằm trong `scanner`, mỗi người có "Thu hồi" hoặc "Khôi phục" (FR-26, UX-DR39)

**Given** tôi là Thành viên có `checkers.manage` nhưng không phải Owner
**When** tôi thu hồi hoặc khôi phục một người chỉ có bộ `scanner`
**Then** thành công; audit ghi tôi là người thực hiện
**When** tôi gọi thu hồi, khôi phục hay sửa quyền với `memberId` của người có quyền ngoài `scanner`
**Then** `404`, cùng câu với `memberId` không tồn tại; người đó không hiện trong danh sách của tôi (AD-26)

**Given** một người mở link soát vé
**When** họ chưa là thành viên và bấm "Nhận soát vé"
**Then** ghi dòng `event_members` bộ `scanner`, `invited_via = link`; vào thẳng Màn quét (như Story 5.2)
**When** họ đã có dòng `active` với quyền khác (vd. `orders.view`)
**Then** tập quyền không đổi; nếu chưa có quyền Soát vé thì hiện "Bạn đã là thành viên của Sự kiện này. Nhờ Owner cấp thêm quyền Soát vé."
**When** họ có dòng `revoked`
**Then** `403 EVENT_ACCESS_REVOKED`, không kích hoạt lại

**Given** Thành viên có quyền Soát vé cùng với quyền khác
**When** Sự kiện kết thúc hoặc bị hủy
**Then** Màn quét và tra tay báo hết quyền như CTV; các tab khác của Sự kiện họ có quyền vẫn mở được (AD-14)

**Given** kết quả quét "đã check-in"
**When** hiện người quét lần trước
**Then** nhãn vai là `owner`, hoặc `member` cho mọi Thành viên Sự kiện ("Thành viên khác" khi không có tên); giá trị `admin` và `checker` của `ScanCheckerRole` bị bỏ

**And** `checkin` không còn đọc hay ghi `checkers` và `checker_invites`; mọi truy cập đi qua service công khai của `event-access`
**And** mã lỗi `CHECKER_REVOKED` bị bỏ khỏi contracts, web xử lý `EVENT_ACCESS_REVOKED` ở Màn quét và trang lời mời
**And** p95 của route quét không tăng so với trước epic, đo bằng `tickee.checkin.scan.duration` trên bộ test tải sẵn có (NFR-2)

### Story 10.4: Dashboard cho người được mời

As a Thành viên Sự kiện,
I want vào thẳng Sự kiện tôi được giao và chỉ thấy những gì tôi được làm,
So that tôi không lạc vào mục không phải của mình.

**Acceptance Criteria:**

**Given** tôi không là Owner của BTC nào và là thành viên của một hoặc nhiều Sự kiện
**When** tôi đăng nhập
**Then** tôi tới danh sách Sự kiện được giao, nhóm theo tên BTC; chỉ có một Sự kiện thì vào thẳng Sự kiện đó; chỉ có bộ `scanner` ở Sự kiện đó thì vào thẳng Màn quét

**Given** tôi vừa là Owner của BTC X vừa là thành viên Sự kiện của BTC Y
**When** tôi mở BTC switcher
**Then** thấy BTC X như hiện nay và một nhóm "Sự kiện được giao" chứa các Sự kiện của BTC Y; chọn một Sự kiện thì vào Sự kiện đó, không vào dashboard của BTC Y (UX-DR34)

**Given** tôi đang ở một Sự kiện với tư cách thành viên
**When** xem điều hướng của Sự kiện
**Then** mỗi tab chỉ hiện khi tôi có quyền của tab: Tổng quan và Đơn (`orders.view`), Hạng vé và Form mua (`event.edit`), Check-in (`orders.view` hoặc `checkers.manage`), Cài đặt (`event.edit` hoặc `event.lifecycle`), Thành viên (chỉ Owner), Quét vé (`checkin.scan`)
**And** trong tab Cài đặt, nhóm Ẩn/Hiện lại/Kết thúc/Hủy chỉ hiện khi có `event.lifecycle`; nhóm Google Sheets chỉ hiện khi có `event.edit`; phần tài khoản nhận tiền của Sự kiện chỉ Owner thấy
**And** nút "Mở bán" ở wizard và trang Sự kiện chỉ hiện khi có `event.lifecycle`; người chỉ có `event.edit` thấy "Nhờ Owner hoặc người có quyền mở bán."

**Given** tôi không phải Owner
**When** xem điều hướng cấp BTC
**Then** không có Tổng quan BTC, Đơn hàng, Thành viên, Tài khoản nhận tiền, Cài đặt BTC, nút "Tạo Sự kiện"; "Cần xử lý" chỉ hiện khi tôi có `review_queue.handle` ở ít nhất một Sự kiện và chỉ liệt kê việc của các Sự kiện đó, badge đếm theo cùng phạm vi

**Given** tôi mở thẳng URL của một tab tôi không có quyền
**When** trang tải
**Then** thấy `empty-state` "Bạn chưa được cấp quyền cho mục này. Liên hệ Owner của Sự kiện." kèm nút về tab đầu tiên tôi có quyền; URL của mục cấp BTC giữ câu "Chỉ Owner xem được mục này."
**When** tôi mở URL của một Sự kiện tôi không được giao
**Then** thấy trang "Không tìm thấy Sự kiện", giống hệt Sự kiện không tồn tại

**Given** quyền của tôi bị sửa hoặc thu hồi giữa phiên
**When** thao tác kế tiếp nhận `403 FORBIDDEN_ROLE` hoặc `403 EVENT_ACCESS_REVOKED`
**Then** web tải lại `GET /v1/me/memberships`; điều hướng cập nhật theo quyền mới; nếu bị thu hồi thì hiện `Dialog` của Story 10.2

**And** hiện/ẩn mọi mục suy ra từ quyền trong contracts và `GET /v1/me/memberships`, không viết tay danh sách theo vai; API vẫn là nơi chặn thật
**And** SSE: `event_orders_changed` cần `orders.view`; `event_checkins_changed` cần `orders.view` hoặc `checkin.scan`; `org_review_items_changed` chỉ đẩy cho thành viên sự kiện của Sự kiện họ có `review_queue.handle` (AD-17)
**And** có e2e cho ba hồ sơ: chỉ `scanner`; `orders.view` + `review_queue.handle`; `manager`. Mỗi hồ sơ kiểm tab thấy được, tab bị ẩn và URL trực tiếp

### Story 10.5: Chuyển quyền Owner, thông báo và dọn mô hình cũ

> **Epic 11 (09/12/2026):** chuyển quyền Owner giữ nguyên. "Rời Sự kiện" và phần lời mời đang chờ bị Epic 11 bỏ (Story 11.5).

As a Owner,
I want chuyển quyền Owner được dù không còn Admin, và thông báo về một Sự kiện đến đúng người lo Sự kiện đó,
So that BTC luôn có người chịu trách nhiệm và không ai nhận tin của Sự kiện không phải của mình.

**Acceptance Criteria:**

**Given** tôi là Owner ở Cài đặt BTC
**When** tôi nhập email người nhận, xác nhận lại (như Story 2.13) và gõ tên BTC
**Then** `organizer` ghi `ownership_transfers` (token 128 bit, DB lưu hash, hạn 7 ngày), thu hồi lời mời chuyển quyền còn hiệu lực trước đó, enqueue `organizer.send-ownership-transfer-invitation`; audit ghi lại (FR-2, AD-26)
**And** tôi thấy lời mời đang chờ và hủy được; trong lúc chờ tôi vẫn là Owner

**Given** người nhận mở link
**When** họ đăng nhập bằng tài khoản có đúng email và bấm "Nhận quyền Owner" sau khi đọc hậu quả ("Bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của {BTC}.")
**Then** `flows.acceptOwnershipTransfer`, trong một transaction dưới khóa BTC và sau khi kiểm lại lời mời còn hiệu lực: xóa dòng Owner cũ, ghi dòng Owner mới, xóa mọi dòng `event_members` của Owner mới trong BTC này; unique index "mỗi BTC đúng một Owner" vẫn đúng sau commit; audit ghi lại
**And** Owner cũ không còn quyền gì ở BTC; request kế tiếp của họ nhận `NOT_A_MEMBER`
**And** email báo cho cả hai người
**When** email không khớp, link hết hạn, đã dùng hoặc đã hủy
**Then** không đổi gì; thông báo rõ từng trường hợp

**Given** `NOTIFICATION_CATALOG` trong contracts
**When** khai báo người nhận của một loại thông báo
**Then** mỗi loại khai báo một quyền thay cho `recipients: Role[]`; thông báo về một Sự kiện (mất quyền Google Sheets, "Kết thúc" sớm, việc Cần xử lý) gửi Owner và Thành viên `active` của đúng Sự kiện đó có quyền ấy, đọc qua read model của `event-access`; thông báo cấp BTC (Token, tài khoản nhận tiền, đổi key) chỉ gửi Owner (FR-4)
**And** banner trạng thái (`notices`) lọc theo cùng luật: Thành viên Sự kiện không thấy banner cấp BTC hay banner của Sự kiện khác

**Given** tôi là Thành viên Sự kiện
**When** tôi bấm "Rời Sự kiện" ở menu tài khoản và xác nhận
**Then** `flows.revokeEventMember` đặt dòng của tôi thành `revoked` với `revoked_by` là chính tôi, kèm luật Google Sheets của Story 10.2; audit `event_member.left`; tôi không tự vào lại được bằng lời mời hay link cũ; Owner khôi phục được (FR-2)

**Given** mọi story trước của epic đã lên
**When** chạy migration của story này
**Then** bảng `checkers` bị xóa; CHECK `members.role` chỉ còn `owner`; cột và mã liên quan `flows.removeMember`, lời mời Admin (`org-invitations`, queue `organizer.send-admin-invitation`) bị gỡ; trang Thành viên cấp BTC thành bảng chỉ đọc "ai đang ở Sự kiện nào" (`members.manage`)
**And** không còn chuỗi `admin` chỉ vai BTC trong contracts, API và web (route và cờ của Quản trị Tingee không tính); có kiểm tự động trong CI

**And** Story 2.14 cũ ("chuyển cho một Admin") bị thay hoàn toàn bởi story này

## Epic 11: Tài khoản Thành viên do BTC tạo *(bắt buộc trước Sự kiện thật đầu tiên)*

Owner tự tạo tài khoản cho người làm cùng, gán từng tài khoản vào từng Sự kiện với một tập quyền, rồi khóa, xóa hoặc đặt lại mật khẩu khi cần. Quyền tự hết khi Sự kiện kết thúc. Lời mời qua email và link soát vé chung bị bỏ. *(Thêm 09/12/2026 theo `sprint-change-proposal-2026-12-09-tai-khoan-thanh-vien-do-btc-tao.md`. Thay một phần Story 10.2, 10.3, 10.5.)*

**Nguồn:** PRD FR-1, FR-2, FR-4, FR-26, FR-32 (sửa đổi 09/12/2026); AD-13, AD-14, AD-17, AD-19, AD-23, AD-24, AD-26, AD-30, AD-31 (spine cập nhật 09/12/2026); EXPERIENCE.md cập nhật 09/12/2026. Khi AC dưới đây lệch spine, spine thắng.

**Thứ tự:** 11.1 trước. Sau đó làm 11.2 rồi 11.3. 11.4 làm song song được với 11.2 và 11.3. 11.5 làm cuối. Đề xuất gốc có bốn story; PM tách story "Owner quản lý Tài khoản Thành viên" thành 11.2 (vòng đời tài khoản) và 11.3 (gán vào Sự kiện) cho vừa một lượt build.

**Thuật ngữ:** "Khóa" là Owner vô hiệu hóa tài khoản (`disabled_at`). "Tạm khóa đăng nhập" là sau nhiều lần sai mật khẩu (`sign_in_locks`). "Bị khóa" chỉ dùng cho Sự kiện hoặc BTC do Quản trị Tingee khóa (`locked_at`). Ba từ này không dùng lẫn trong code, API hay copy.

### Story 11.1: Nền Tài khoản Thành viên

As a Owner,
I want người làm cùng tôi đăng nhập bằng tài khoản do BTC cấp, và tài khoản đó chỉ chạm được những gì tôi giao,
So that tôi kiểm soát được ai vào dashboard mà họ không cần tự tạo Tài khoản Tickee.

**Acceptance Criteria:**

**Given** migration phiên bản 1 (AD-30)
**When** chạy trên DB đang có dữ liệu Epic 10
**Then** có cột `users.kind` (`owner_account` | `member_account` | `buyer_record`, mặc định `owner_account`, backfill theo `members`), `username`, `display_name`, `disabled_at`, `deleted_at`, `creation_idempotency_key`, `consent_basis`; CHECK `(kind = 'member_account') = (organization_id IS NOT NULL)`; `users.username` unique, tính cả dòng đã xóa (AD-19)
**And** có bảng `member_username_prefixes(organization_id PK, prefix unique)` của `identity`, không có FK sang `organizations` (dependency-cruiser vẫn thấy `identity` không phụ thuộc mô-đun nào)
**And** có `events.cancelled_at` (CHECK: có khi và chỉ khi `status = 'cancelled'`), backfill từ audit hủy, không có thì lấy `updated_at`; `flows.cancelEvent` đặt `cancelled_at` cùng lúc chuyển `cancelled` (AD-14, AD-28)
**And** có cột `event_members.assigned_by`
**And** migration tương thích ngược: bản api cũ vẫn chạy trên schema mới (AD-36)

**Given** `packages/contracts`
**When** khai báo
**Then** có regex `USERNAME` (`<tiền tố>.<tên>`, chỉ `[a-z0-9_-]`; tiền tố 3–16 ký tự, bắt đầu bằng chữ cái; tên 2–32 ký tự), `MEMBER_ACCOUNTS_PER_ORG` (200), `MEMBER_GRACE_DAYS` (30), quyền cấp BTC `sheets.manage`, danh sách mẫu route Tài khoản Thành viên được gọi, và các mã lỗi `EVENT_ACCESS_EXPIRED`, `EVENT_ACCESS_WINDOW_CLOSED`, `ACCOUNT_DISABLED`, `MEMBER_ACCOUNT_NOT_FOUND`, `USERNAME_TAKEN`, `USERNAME_PREFIX_TAKEN`, `USERNAME_PREFIX_LOCKED`, `MEMBER_ACCOUNT_LIMIT` (AD-26, AD-30)
**And** `Me` (`GET /v1/identity/me`) có `kind`; với `member_account` có thêm `username`, `displayName`, `organizationId`

**Given** `POST /v1/identity/sign-in { identifier, password }`
**When** `parseSignInIdentifier` chạy
**Then** trim và chuyển chữ thường, rồi phân loại theo thứ tự: có `@` → email; khớp `ContactPhone` → SĐT; khớp `USERNAME` → username; còn lại → lỗi chung (AD-19)
**And** nhánh email từ chối miền email nội bộ trước khi tra user
**And** `member_account` chỉ đăng nhập được qua nhánh username; tài khoản loại khác qua nhánh username, hay `member_account` qua nhánh khác, nhận lỗi chung
**And** tài khoản đã khóa hoặc đã xóa bị chặn trước khi so mật khẩu; mọi thất bại đếm như nhau và trả cùng một lỗi chung
**And** bộ đếm dùng khóa `username:<tên>` và `user:<id>` (5 lượt mỗi khóa, cửa sổ 15 phút); ngưỡng theo IP của nhánh username là 100, nhánh email/SĐT giữ 30; tạm khóa đăng nhập không đụng session đang mở

**Given** guard toàn cục
**When** một request tới
**Then** thứ tự là `SessionGuard` → `MemberAccountGuard` → `ConsentGuard` → `PlatformAdminGuard` → `PermissionGuard` (AD-26)
**And** `MemberAccountGuard` (`identity`) chỉ đọc `users` và mẫu route: session của tài khoản có `disabled_at` → `403 ACCOUNT_DISABLED` và session đó bị xóa; `member_account` gọi mẫu route ngoài danh sách cho phép, hoặc `:orgId` khác `users.organization_id` → `403 FORBIDDEN_ROLE`
**And** `ConsentGuard` cho `member_account` có `consent_basis = 'owner_attested'` qua
**And** `member_account` mở link chuyển quyền Owner hay gọi `acceptOwnershipTransfer` thì luôn bị từ chối, nhờ kiểm loại tài khoản ở flow, không chỉ dựa vào email (AD-26)

**Given** `event-access`
**When** cần biết một người còn quyền gì ở một Sự kiện
**Then** chỉ dùng **một** hàm `effectivePermissions(row, event, account, now)`. Ở story này hàm gộp `status`, `disabled_at`, `deleted_at` (đọc qua read model của `identity`) và bỏ qua dòng `event_members` của người không phải `member_account`; 11.4 thêm `accessEndsAt` và ân hạn (AD-30)
**And** guard, `GET /v1/me/memberships`, người nhận thông báo, bộ lọc SSE và danh sách thành viên đều gọi hàm này; không chỗ nào tự lọc theo `status`
**And** `memberAccountScope(ctx)` đọc và ghi Tài khoản Thành viên với `organization_id = ctx.organizationId AND kind = 'member_account'`; id của BTC khác, của `owner_account` hay của tài khoản đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND` (AD-13)
**And** `identity.lockMemberAccount(tx, userId, organizationId, mode)` khóa dòng `users` (`FOR SHARE` hoặc `FOR UPDATE`) và ném `MEMBER_ACCOUNT_NOT_FOUND` theo cùng luật

**Given** realtime (AD-17)
**When** một stream SSE được mở
**Then** đăng ký ở hub mang `userId`, `sessionId`, `organizationId`, `validUntil` (mốc hết sớm nhất của các quyền mà bộ lọc cần, theo `effectivePermissions`); hub đóng stream ở `validUntil`
**And** có topic nội bộ `access_changed {userId, organizationId, eventId?}`, không đẩy ra client; hub nhận thì đóng mọi stream của `userId` đó (khớp `eventId` nếu có); story này phát nó trong `acceptOwnershipTransfer`, 11.2 và 11.3 phát ở các lệnh của mình
**And** mọi stream có trần đời 15 phút cộng ngẫu nhiên tối đa 60 giây; client mở lại qua guard như khi mất kết nối

**Given** Google Sheets (FR-32, AD-23)
**When** gọi route kết nối, kết nối lại hay ngắt Sheets của một Sự kiện
**Then** route cần `sheets.manage` (chỉ Owner) thay cho `event.edit`; nhóm Google Sheets ở tab Cài đặt chỉ Owner thấy; email và banner mất quyền Sheets chỉ gửi Owner
**And** một job chạy một lần chuyển `auth_revoked` (`grantor_removed`) mọi kết nối do người không phải Owner cấp, không xóa thẳng; refresh token bị xóa trắng trong cùng UPDATE

**Given** web, màn đăng nhập
**When** mở
**Then** có một ô "SĐT, email hoặc tên đăng nhập" (`type="text"`, `autocomplete="username"`, `autocapitalize="none"`, `autocorrect="off"`, `spellcheck="false"`) và ô mật khẩu (`autocomplete="current-password"`); sai thì hiện một lỗi chung
**And** khi tạm khóa đăng nhập: "Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau {n} phút." Nếu ô định danh có dạng tên đăng nhập, thêm "Tài khoản do BTC cấp: BTC có thể gỡ tạm khóa cho bạn.", trừ khi là khóa theo IP `[ASSUMPTION: API báo được đây là khóa theo IP hay theo tài khoản; không báo được thì bỏ câu thứ hai]`
**And** màn "Quên mật khẩu" nhận SĐT hoặc email; gõ dạng tên đăng nhập → lỗi tại ô "Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC."

**Given** web, Tài khoản Thành viên vừa đăng nhập
**When** `GET /v1/me/memberships` trả `events`
**Then** không có Sự kiện nào → `empty-state` "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn." + "Đăng xuất"; một Sự kiện → vào thẳng tab đầu tiên có quyền, chỉ có Soát vé thì vào thẳng Màn quét; nhiều Sự kiện → màn "Sự kiện được giao" theo EXPERIENCE.md (đang diễn ra, rồi sắp diễn ra, rồi đã kết thúc) (UX-DR34)
**And** không có BTC switcher; đầu sidebar là tên BTC (không chevron) cùng bộ chọn "Sự kiện được giao"; `bottom-tab-bar` chỉ có các mục có quyền, chỉ một mục thì ẩn thanh
**And** menu tài khoản gồm tên hiển thị, tên đăng nhập, nút chuyển giao diện và "Đăng xuất"; không có đổi mật khẩu, xóa tài khoản hay "Rời Sự kiện"; Màn quét có header với tên Sự kiện và menu này
**And** gặp `ACCOUNT_DISABLED` thì về màn đăng nhập với "Tài khoản đã bị khóa. Liên hệ BTC."
**And** Tài khoản Thành viên đang đăng nhập mở Landing thì CTA đổi thành "Vào trang làm việc" và không có form đăng ký
**And** copy cho Tài khoản Thành viên gọi người cấp quyền là "BTC", không là "Owner"

**And** bộ test cách ly thêm lượt: Tài khoản Thành viên gọi mọi route có decorator quyền nằm ngoài danh sách cho phép (phải `403`), và gọi route của BTC khác (phải `403`) (AD-13, NFR-7)
**And** test dựng Tài khoản Thành viên bằng fixture của `identity` (route tạo có ở 11.2); Story 10.x chạy như cũ cho Owner

### Story 11.2: Owner quản lý Tài khoản Thành viên

As a Owner,
I want tạo, khóa, mở khóa, đặt lại mật khẩu và xóa tài khoản cho người làm cùng,
So that tôi cấp và lấy lại quyền vào Tickee mà không phải chờ ai nhận email.

**Acceptance Criteria:**

**Given** tôi là Owner ở trang "Thành viên" cấp BTC
**When** trang mở
**Then** `flows.listMemberAccounts` (`members.manage`) trả mọi Tài khoản Thành viên chưa xóa của BTC: tên hiển thị, tên đăng nhập, trạng thái (đang dùng, "Đã khóa", "Tạm khóa đăng nhập"), các Sự kiện đang gán (chỉ dòng còn quyền theo `effectivePermissions`), lần đăng nhập gần nhất
**And** đầu bảng có "Tạo tài khoản", dòng "Tiền tố tên đăng nhập: {tiền tố} (không đổi được)" khi đã có tiền tố, ô tìm theo tên hiển thị hoặc tên đăng nhập, bộ lọc trạng thái, bộ đếm "Đã dùng {n} trên 200 tài khoản" (từ 180 chuyển màu warning, kèm chữ)
**And** chưa có tài khoản nào → `empty-state` kèm "Tạo tài khoản"

**Given** tôi bấm "Tạo tài khoản"
**When** gửi `POST /v1/orgs/:orgId/member-accounts { name, prefix?, displayName, password, ownerAttested: true }` kèm `Idempotency-Key`
**Then** `flows.createMemberAccount`, dưới khóa dòng BTC, tạo `users` `kind = member_account` với `organization_id`, `consent_basis = 'owner_attested'`, mật khẩu theo schema `Password`; audit `member_account.created` (không ghi tên đăng nhập hay tên hiển thị) (AD-30)
**And** BTC chưa có tiền tố: `prefix` bắt buộc và được ghi vào `member_username_prefixes` trong cùng transaction; đã có mà gửi khác → `409 USERNAME_PREFIX_LOCKED`; tiền tố thuộc BTC khác, kể cả khi vỡ unique lúc commit → `409 USERNAME_PREFIX_TAKEN`; tên đã có, kể cả của tài khoản đã xóa → `409 USERNAME_TAKEN`
**And** đã có 200 tài khoản chưa xóa → `409 MEMBER_ACCOUNT_LIMIT`; thiếu `ownerAttested` → `400`; tạo quá nhanh → `429`, ngưỡng theo Owner trong contracts, đếm trong Postgres (AD-31)
**And** gửi lại cùng `Idempotency-Key` trả tài khoản đã tạo, không tạo tài khoản thứ hai và không trả mật khẩu
**And** có test đồng thời bằng barrier: hai lệnh tạo cùng lúc ở tài khoản thứ 200 chỉ một lệnh thành công; hai BTC giành cùng một tiền tố chỉ một BTC thành công

**Given** xác nhận lại theo nhóm (AD-26)
**When** tôi tạo, đặt lại mật khẩu hoặc mở khóa một Tài khoản Thành viên mà chưa có grant
**Then** API trả `REAUTH_REQUIRED`; tôi nhập mật khẩu; `identity` cấp grant nhóm tài khoản thành viên, phủ mọi thao tác của nhóm này trong 300 giây; sai 5 lần liên tiếp khóa 900 giây
**And** khóa, xóa, gỡ tạm khóa đăng nhập không cần xác nhận lại
**And** sau mỗi thao tác của nhóm, enqueue `organizer.notify-member-account-changed` bằng chính `tx`; Owner nhận một email tóm tắt cho mọi thao tác trong cửa sổ 5 phút (AD-12)

**Given** form tạo tài khoản ở web
**When** tôi điền
**Then** form theo `member-account-form` của EXPERIENCE.md: chữ hướng dẫn luật tiền tố, tên và mật khẩu luôn hiện; từ lần tạo thứ hai tiền tố là phần cố định; chữ hoa và chữ có dấu được chuẩn hóa khi rời ô; có bản xem trước tên đăng nhập; "Tạo mật khẩu" sinh mật khẩu không có ký tự dễ nhầm; ô mật khẩu `autocomplete="new-password"`; checkbox bắt buộc "Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ."
**And** xác nhận lại và kết quả là các bước trong cùng `Dialog`, không mở `Dialog` thứ hai
**And** bước kết quả lấy mật khẩu từ form trên máy, không từ response, nên lần thử lại sau lỗi mạng vẫn hiện đúng; có nút sao chép tên đăng nhập, mật khẩu, và cả hai kèm URL đăng nhập; nhắc "Mật khẩu chỉ hiện một lần. Gửi riêng cho từng người, không gửi vào nhóm chung."
**And** mỗi mã lỗi của lệnh tạo có trạng thái riêng theo EXPERIENCE.md; form giữ dữ liệu đã nhập

**Given** một Tài khoản Thành viên của BTC
**When** tôi "Khóa" và xác nhận ở `AlertDialog`
**Then** `identity` đặt `disabled_at` dưới `FOR UPDATE` của dòng `users`; dòng `event_members` giữ nguyên; phát `access_changed` trong cùng `tx`; request kế tiếp của người đó nhận `403 ACCOUNT_DISABLED`; audit `member_account.disabled`
**When** tôi "Mở khóa"
**Then** xóa `disabled_at` và mọi session còn sót trong cùng transaction; quyền còn hạn dùng lại ngay; audit `member_account.enabled`
**When** tôi "Đặt lại mật khẩu"
**Then** ghi mật khẩu mới và xóa mọi session của tài khoản trong cùng transaction; phát `access_changed`; bước kết quả dùng cùng mẫu sao chép; audit `member_account.password_reset`; web của người đó về màn đăng nhập với "Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC."
**When** tài khoản đang tạm khóa đăng nhập và tôi bấm "Gỡ tạm khóa"
**Then** xóa mọi `sign_in_locks`/`sign_in_attempts` khóa `username:<tên>` và `user:<id>`, không đụng khóa theo IP; toast "Đã gỡ tạm khóa. {tên} đăng nhập lại được ngay."; audit `member_account.sign_in_unlocked`
**When** tôi "Xóa" và xác nhận ở `AlertDialog` (nêu số Sự kiện đang gán, "Không hoàn tác được.")
**Then** `flows.deleteMemberAccount` đặt `deleted_at`, xóa mọi session, thu hồi mọi dòng `event_members` của tài khoản qua `flows.revokeEventMember`, phát `access_changed`, trong một transaction; dòng `users` giữ lại để lịch sử check-in vẫn có tên; audit `member_account.deleted`

**And** mọi lệnh ở trên tuân thứ tự khóa `organizations` → `member_username_prefixes` → `users` → `event_members` và kiểm lại Owner bằng `organizer.assertOwner(tx, …)` trong `tx` (AD-30)
**And** người không phải Owner gọi bất kỳ route nào của story này → `403`; Tài khoản Thành viên không tới được route nào (AD-26)
**And** bộ test cách ly thêm lượt: Owner BTC A gọi mọi route `member-accounts` với id tài khoản của BTC B hoặc của một `owner_account` (phải `404 MEMBER_ACCOUNT_NOT_FOUND`) (AD-13)
**And** bộ test cách ly có lượt mở stream SSE của Tài khoản Thành viên rồi khóa, xóa, đặt lại mật khẩu: stream phải đóng (AD-17)

### Story 11.3: Gán Tài khoản Thành viên vào Sự kiện

As a Owner,
I want gán một Tài khoản Thành viên vào từng Sự kiện với đúng tập quyền cần,
So that mỗi người chỉ làm được việc của họ ở Sự kiện họ phụ trách.

**Acceptance Criteria:**

**Given** tôi là Owner ở tab "Thành viên" của một Sự kiện
**When** tôi chọn một tài khoản trong `Combobox` (mọi Tài khoản Thành viên chưa xóa của BTC, tìm theo tên hiển thị hoặc tên đăng nhập), chọn bộ quyền "Quản lý Sự kiện", "Soát vé" hoặc "Tùy chọn" rồi bấm "Gán"
**Then** `POST /v1/orgs/:orgId/events/:eventId/members { username, permissions }` (`members.manage`) tra tài khoản trong `memberAccountScope` và ghi dòng `event_members` `active` với `assigned_by`; audit `event_member.assigned` (FR-2, AD-30)
**And** tài khoản có dòng `revoked` ở Sự kiện → khôi phục với tập quyền mới, audit `event_member.restored`; tài khoản đã `active` với cùng tập quyền → trả trạng thái hiện tại, không ghi gì; đã `active` với tập khác → `409` (web mở "Sửa quyền" của dòng đó) `[ASSUMPTION: mã lỗi cụ thể chốt lúc làm story]`
**And** tập quyền rỗng, có quyền không thuộc nhóm cấp Sự kiện, hoặc chỉ một trong hai quyền `checkin.*` → `422`; tên đăng nhập lạ, khác BTC hay đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`
**And** tập quyền có quyền ngoài `scanner` → cần xác nhận lại theo nhóm như Story 11.2; tập đúng bằng `scanner` thì không cần
**And** tài khoản đang bị khóa vẫn gán được; ô chọn hiện badge "Đã khóa" kèm "Mở khóa ở trang Thành viên để người này đăng nhập được."

**Given** danh sách thành viên của tab
**When** Owner mở
**Then** mỗi dòng có tên hiển thị, tên đăng nhập, tập quyền, trạng thái (không badge, "Đã thu hồi", "Hết quyền", "Tài khoản đã khóa"); "Sửa quyền" dùng cùng nhóm radio + checkbox như form gán; "Thu hồi" mở `Dialog` theo copy ở EXPERIENCE.md; "Khôi phục" cho dòng đã thu hồi
**And** `PATCH …/members/:memberId` thay tập quyền (cần xác nhận lại nếu tập mới có quyền ngoài `scanner`), có hiệu lực ở request kế tiếp; audit `event_member.permissions_changed`
**And** thu hồi qua `flows.revokeEventMember` (audit `event_member.revoked`), khôi phục giữ tập quyền trước khi thu hồi; gửi lại khi đã ở trạng thái đích trả `204`, không ghi gì (AD-31)
**And** không ai tự sửa quyền của chính mình

**Given** tôi có `checkers.manage` ở Sự kiện nhưng không là Owner, ở tab Check-in
**When** tôi gán người soát vé
**Then** ô chọn chỉ có Tài khoản Thành viên chưa có dòng nào ở Sự kiện này, mỗi mục chỉ có tên hiển thị và tên đăng nhập; gán ghi đúng bộ `scanner` (FR-26, AD-26)
**And** tôi thu hồi và khôi phục được dòng có tập quyền đúng bằng `scanner`; dòng có tập khác → `409`, và không hiện trong danh sách của tôi
**And** chưa có tài khoản nào → "Nhờ BTC tạo tài khoản."; mọi tài khoản đã có trong Sự kiện → "Mọi tài khoản của BTC đã có trong Sự kiện này."
**And** Owner ở tab Check-in thấy cùng ô chọn, kèm link "Tạo Tài khoản Thành viên" khi chưa có tài khoản nào

**And** mọi lệnh gán, sửa quyền, thu hồi, khôi phục chạy trong `flows`: kiểm lại quyền người thực hiện (`organizer.assertOwner` hoặc `event-access.assertPermission`, `FOR SHARE`), khóa tài khoản đích bằng `identity.lockMemberAccount(…, FOR SHARE)`, rồi mới ghi; phát `access_changed` (khớp `eventId`) trong cùng `tx` (AD-30, AD-17)
**And** có test đồng thời bằng barrier: xóa tài khoản và gán tài khoản đó chạy cùng lúc thì không còn dòng `event_members` `active` nào của tài khoản đã xóa
**And** web của người bị thu hồi hoặc sửa quyền giữa phiên hiện trạng thái theo EXPERIENCE.md; không còn Sự kiện nào thì về `empty-state` "Bạn chưa được giao Sự kiện nào…"
**And** bộ test cách ly thêm lượt: Owner BTC A gán `username` của BTC B → `404`; Thành viên của Sự kiện A gọi các route này với Sự kiện B → `403` (AD-13)

### Story 11.4: Hết quyền theo Sự kiện

As a Owner,
I want quyền của người làm cùng tự hết khi Sự kiện xong,
So that tôi không phải nhớ đi thu hồi từng người sau mỗi giải.

**Acceptance Criteria:**

**Given** `effectivePermissions` (AD-26, AD-30)
**When** tính quyền của người không phải Owner
**Then** `accessEndsAt` = min(`effective_end_at`, `cancelled_at`); `checkin.*` hết từ `accessEndsAt` (`403 EVENT_ENDED` hoặc `403 CHECKIN_EVENT_CANCELLED` như cũ); quyền cấp Sự kiện khác hết từ `accessEndsAt` + `MEMBER_GRACE_DAYS` → `403 EVENT_ACCESS_EXPIRED`
**And** tập quyền hết được từng phần: context chỉ chứa quyền còn hạn; route cần quyền đã hết trả mã hết hạn của quyền đó
**And** tính tại request (AD-14): sửa giờ kết thúc làm mốc dời theo; Owner bấm "Kết thúc" sớm thì mốc là lúc bấm

**Given** Sự kiện đã quá `effective_end_at`
**When** một Thành viên có `event.edit` sửa giờ bắt đầu hoặc kết thúc
**Then** `403`; chỉ Owner sửa giờ được, để Thành viên trong ân hạn không tự kéo dài quyền
**When** gán, khôi phục hay thêm một quyền đã hết hạn
**Then** `409 EVENT_ACCESS_WINDOW_CLOSED` kèm `details.permission`

**Given** `GET /v1/me/memberships`, người nhận thông báo, bộ lọc SSE, danh sách thành viên
**When** quyền của một người hết
**Then** Sự kiện không còn quyền nào biến khỏi `events` của người đó; thông báo về Sự kiện chỉ tới người còn quyền danh mục khai báo (`NOTIFICATION_CATALOG.<kind>.permission`); email chỉ gửi Owner, Tài khoản Thành viên chỉ nhận thông báo trên dashboard (FR-4)
**And** stream SSE đóng ở `validUntil`; bộ test cách ly có lượt mở stream rồi cho quá hạn bằng đồng hồ giả: stream phải đóng (AD-17)

**Given** web, Thành viên ở một Sự kiện đã kết thúc còn ân hạn
**When** mở bất kỳ trang nào của Sự kiện
**Then** mục và tab cần quyền đã hết bị ẩn ("Quét vé", ô gán ở `checkin-progress`); `status-banner` neutral, đóng được: "Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới {ngày giờ}."
**And** ô giờ ở Sửa Sự kiện chỉ đọc, kèm "Sự kiện đã kết thúc. Chỉ BTC đổi được giờ."
**And** gặp `EVENT_ACCESS_EXPIRED` giữa phiên thì hiện "Quyền của bạn ở Sự kiện {tên} đã hết hạn."; còn quyền khác thì chỉ tải lại điều hướng
**And** Màn quét khi Sự kiện bị hủy giữa ca: "Bạn không còn quyền soát vé cho Sự kiện này." kèm "Sự kiện đã hủy."

**Given** Owner ở tab Thành viên hoặc tab Check-in của Sự kiện đã kết thúc
**When** xem danh sách và form gán
**Then** mỗi dòng có chữ phụ "Còn quyền tới {ngày}", hoặc badge "Hết quyền" khi mọi quyền đã hết
**And** sau mốc kết thúc, ô chọn và "Gán soát vé" ở `checkin-progress` ẩn, thay bằng "Sự kiện đã kết thúc — không gán thêm người soát vé."; radio "Soát vé" và checkbox Soát vé, Quản lý CTV ở tab Thành viên tắt kèm lý do; sau ân hạn cả form gán ẩn: "Đã quá thời hạn cấp quyền cho Sự kiện này."

**And** test dùng đồng hồ giả cho các mốc: trước `accessEndsAt`, giữa ân hạn, sau ân hạn, Sự kiện bị hủy, Sự kiện bị dời giờ kết thúc

### Story 11.5: Dọn mô hình lời mời

As a đội phát triển,
I want gỡ hết đường vào bằng lời mời của Epic 10,
So that chỉ còn một cách để một người có quyền ở Sự kiện.

**Acceptance Criteria:**

**Given** 11.1–11.4 đã lên
**When** gỡ mã
**Then** không còn `register-invited`, trang xem trước và nhận lời mời Sự kiện, trang nhận link soát vé, endpoint tạo và tạo lại link soát vé, endpoint mời Thành viên Sự kiện, `flows.acceptEventInvitation`, `flows.acceptCheckerInvite`, queue và email `event-access.send-invitation`, "Rời Sự kiện" và route của nó (AD-25, AD-30)
**And** tên audit cũ (`event_member.invited`, `event_member.joined`, `event_member.left`) giữ trong union `AuditAction` vì `audit_events` chỉ cho INSERT, nhưng mã không còn ghi chúng (AD-18)
**And** test của các đường đã gỡ bị xóa hoặc viết lại theo Tài khoản Thành viên; không test cách ly hay e2e nào bị bỏ mà không có test thay

**Given** migration phiên bản 2 (AD-30)
**When** bản api cũ đã thoát hết
**Then** xóa mọi dòng `event_members` của người không phải `member_account`, bỏ bảng `event_invitations`, `checker_invites` và cột `invited_via`, `invited_by`
**And** chỉ chạy sau khi Mason xác nhận staging không có dữ liệu cần giữ `[ASSUMPTION: M11]`

**Given** chuyển quyền Owner (Story 10.5)
**When** người nhận đang là Owner của một BTC khác
**Then** vẫn nhận được: một `owner_account` có thể là Owner nhiều BTC; BTC switcher hiện mọi BTC họ là Owner (AD-26)
**And** Owner cũ không còn BTC nào thì dashboard hiện `empty-state` "Bạn không còn là Owner của BTC nào." `[ASSUMPTION: chưa có đường tạo BTC thứ hai; chờ PM]`
**And** người nhận là `member_account` luôn bị từ chối, như Story 11.1

**And** CI có kiểm tự động: không còn chuỗi `checker_invites`, `event_invitations`, `invited_via` hay route lời mời trong contracts, API và web
**And** runbook cập nhật: cách Owner cấp tài khoản cho CTV, cách gỡ tạm khóa đăng nhập, và không có đường tự đặt lại mật khẩu cho Tài khoản Thành viên
