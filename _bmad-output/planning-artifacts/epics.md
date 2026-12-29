---
status: final
stepsCompleted: [step-01-validate-prerequisites, step-02-design-epics, step-03-create-stories, step-04-final-validation]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/prd.md
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/addendum.md
  - _bmad-output/planning-artifacts/architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-10-27/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md
---

# Tickee - Epic Breakdown

## Overview

Tài liệu này chia toàn bộ epic và story của Tickee MVP v1. Nguồn là các yêu cầu trong PRD, UX Design (DESIGN.md + EXPERIENCE.md) và Architecture Spine. Mỗi story phải đủ cụ thể để Dev agent implement được.

**Thứ tự hiệu lực khi các nguồn khác nhau:** Architecture Spine (28/10) được viết sau PRD và UX (27/10), và đã chủ động thay đổi một số điểm. Hai thay đổi chính là chuyển sang **Tingee Payment Gateway (redirect)** thay cho QR động/tĩnh tự render, và **không cho chọn tài khoản VietinBank làm tài khoản nhận tiền**. Khi PRD hoặc UX mâu thuẫn với Architecture về cơ chế kỹ thuật, story theo Architecture. Hành vi sản phẩm không bị Architecture đổi thì vẫn theo PRD/UX. Các điểm bị thay đổi được ghi ở mục "Điều chỉnh do Architecture" bên dưới. Từ 09/11/2026, PRD và UX đã được cập nhật theo các điểm này (Sprint Change Proposal 09/11/2026, E2-4). Từ 26/12/2026, PRD, Architecture Spine và UX (bộ `ux-tickee-2026-12-15`) cùng một phiên bản nội dung; phần Requirements Inventory, FR Coverage Map và Epic List dưới đây theo PRD bản 26/12/2026.

**Story đã xong (`done`):** Từ 13/11/2026 (E3-5), spec đã duyệt của story (`implementation-artifacts/spec-*.md`) và `ARCHITECTURE-SPINE.md` là nguồn đúng về hành vi đã triển khai. AC ở đây lệch với spec hoặc spine của story đã `done` thì spec và spine thắng. AC trong tài liệu này ràng buộc story chưa làm; story mới chạm hành vi đã ship thì đọc spine và spec của story đó. Lệch có chủ đích phát hiện lúc build được ghi trong spec (Boundaries, Design Notes); lần đối chiếu sau mỗi retro gom các lệch đáng kể về đây.

## Requirements Inventory

### Functional Requirements

> **Viết lại 26/12/2026 theo PRD cùng ngày.** Đây là bản tóm tắt; PRD thắng khi lệch. Story đã `done` được viết theo bản cũ của danh sách này (bản cũ ở lịch sử git trước 26/12/2026). Story nào có hành vi đã bị thay thì mang ghi chú ngay dưới tiêu đề. Trong AC cũ, "Admin" của BTC đọc theo ma trận quyền ở PRD FR-4.

**4.1 Tài khoản và phân quyền**

- FR-1: BTC đăng ký Tài khoản Tickee bằng một form (tên BTC, SĐT, email, mật khẩu; địa chỉ không bắt buộc; email bắt buộc từ 29/12/2026), kèm đồng ý xử lý dữ liệu; tài khoản, BTC và Merchant con trên Tingee cùng được tạo. Đăng nhập bằng SĐT hoặc email cộng mật khẩu; Tài khoản Thành viên bằng tên đăng nhập cộng mật khẩu, cùng một ô. Không Google, không OTP để đăng nhập, không 2FA. Quên mật khẩu: mã gửi qua email. Sai nhiều lần thì tạm khóa. Thao tác nhạy cảm (đổi SĐT liên hệ, trừ khi Owner giữ nhiều BTC, đổi tài khoản mặc định, hủy liên kết, chọn tài khoản nhận tiền cho Sự kiện, chuyển quyền Owner) hỏi lại mật khẩu.
- FR-2: Owner tạo Tài khoản Thành viên cho người làm cùng, gán vào từng Sự kiện với tập quyền tự chọn, sửa quyền, thu hồi, khóa, xóa, đặt lại mật khẩu. Tài khoản Thành viên chỉ dùng trong một BTC. Chuyển quyền Owner qua email, chỉ chuyển khi người nhận đồng ý. Mọi thay đổi ghi nhật ký.
- FR-3: Người mua xem trang Sự kiện, đặt Đơn và trả tiền **không cần đăng nhập**. Đơn gắn với email trong form; mỗi email tối đa một Đơn Chờ thanh toán cho mỗi Sự kiện; giới hạn số lần tạo Đơn theo email và IP. Trang Đơn chỉ mở bằng link có mã truy cập. Gửi Đơn là đồng ý xử lý dữ liệu theo NĐ 13/2023, form ghi rõ chia sẻ cho BTC nào.
- FR-4: Quyền cấp BTC chỉ Owner có; quyền cấp Sự kiện gồm sáu quyền (Sửa Sự kiện, Vòng đời Sự kiện, Xem Đơn, Xử lý "Cần xử lý", Quản lý CTV, Soát vé), Owner chọn cho từng Thành viên ở từng Sự kiện. Quyền Soát vé tự hết khi Sự kiện kết thúc, quyền khác sau 30 ngày. Cảnh báo cấp BTC chỉ Owner thấy. Quản trị Tingee là ngoại lệ duy nhất xem được dữ liệu nhiều BTC, mọi lần truy cập ghi nhật ký; đăng nhập bằng mật khẩu, chỉ từ dải IP cho phép, không SSO, không 2FA.
- FR-38: Người mua và Owner yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý qua kênh liên hệ của Tingee; Quản trị Tingee xác minh rồi thực hiện bằng lệnh nội bộ, không có màn trong `/admin` *(26/12/2026)*. Sau khi xóa thì Owner cũ không đăng nhập được, và người đó không còn trong dữ liệu Người mua của các Sự kiện sắp diễn ra. Dữ liệu giao dịch phải lưu theo luật được giữ ở dạng tối thiểu. Đơn còn chờ hoàn tiền giữ email và SĐT tới khi hoàn xong. Đang là Owner thì phải chuyển quyền trước.

**4.2 Liên kết tài khoản nhận tiền**

- FR-5: Owner liên kết một hoặc nhiều tài khoản ngân hàng ngay trong Tickee (Bank Link). Tickee là Master Merchant, mỗi BTC là một Merchant con tạo lúc đăng ký; BTC không cần tài khoản Tingee, không nhập key, không cấu hình IPN. SĐT đã thuộc merchant khác: đổi SĐT hoặc chờ Quản trị Tingee xác nhận. Chưa liên kết được VietinBank. Tài khoản đầu tiên là mặc định; Owner đổi mặc định, hủy liên kết, và chọn tài khoản riêng cho từng Sự kiện; chỉ áp cho Đơn mới. Chưa có tài khoản thì không mở bán được Sự kiện có phí. Tickee không lưu số dư hay tiền của BTC.
- FR-6: MVP chưa có bước KYC. Trước khi mở công khai, mọi BTC bán Vé có phí phải hoàn tất KYC, không thì bị tạm ngừng bán Vé có phí. Quy trình sẽ đặc tả ở một bản cập nhật PRD. Chưa có story.
- FR-37: ~~Duyệt BTC vào Closed Beta~~ Bỏ (bước duyệt 01/12/2026, cả giai đoạn Closed Beta 26/12/2026). Giữ mã để truy vết.

**4.3 Sự kiện, Hạng vé, form mua vé**

- FR-7: Tạo, sửa, ẩn, hủy Sự kiện (tên, thời gian, địa điểm, mô tả, ảnh, chính sách hoàn vé). Thiếu chính sách hoàn vé thì không mở bán được. "Ẩn" vẫn mở được bằng link nhưng không nhận Đơn mới. Sửa thời gian hoặc địa điểm sau khi đã phát Vé thì gửi email cho Người mua. Sự kiện tự kết thúc theo mốc PRD §3, bấm "Kết thúc" sớm được. Mọi thay đổi ghi nhật ký. Người làm: Owner, hoặc Thành viên Sự kiện có quyền tương ứng (tạo mới chỉ Owner).
- FR-8: Mỗi Sự kiện có nhiều Hạng vé (tên, giá, số suất, thời gian mở/đóng bán). Ngoài thời gian bán hiện "Chưa mở bán" hoặc "Đã đóng bán". Số suất không giảm dưới đã bán + đang Giữ chỗ. Giá chốt vào Đơn lúc đặt. Giá có phí tối thiểu 2.000đ.
- FR-9: Form mua vé gồm năm trường mặc định bắt buộc (Họ tên, SĐT, Email, Giới tính, Tuổi) và câu hỏi riêng của BTC (văn bản hoặc lựa chọn, bắt buộc hoặc không). Điền một lần cho mỗi Đơn. Họ tên, SĐT, Email và câu trả lời hiện ở danh sách Đơn, CSV, Sheets; Giới tính và Tuổi chỉ ở chi tiết Đơn. Trường dựng sẵn khác ngoài phạm vi MVP.
- FR-10: Trang Sự kiện công khai không cần đăng nhập, tối ưu cho điện thoại, tải dưới 2 giây trên 4G. Chia sẻ lên Facebook/Zalo hiện đúng ảnh, tên, thời gian. Mỗi Hạng vé hiện số chỗ còn lại hoặc "Hết vé".
- FR-11: Sự kiện miễn phí: không thanh toán, không tiêu Token, không đăng nhập, phát Vé ngay khi gửi Đơn. Tổng Vé miễn phí của một Người mua (theo email) trong một Sự kiện không vượt giới hạn Vé/Đơn. Trần 200 suất miễn phí mỗi Sự kiện, áp cho mọi Sự kiện ở mọi trạng thái.

**4.4 Checkout và Giữ chỗ**

- FR-12: Một Đơn gồm nhiều Vé thuộc nhiều Hạng vé. Giới hạn Vé/Đơn do BTC đặt cho từng Sự kiện, mặc định 10. Tổng tiền bằng tổng giá đã chốt.
- FR-13: Số đã bán + số đang Giữ chỗ không bao giờ vượt số suất. Đơn nhiều Hạng vé Giữ chỗ được hết hoặc không được gì, và báo rõ Hạng vé nào hết. Vẫn đúng khi 5.000 người cùng mua một Sự kiện 300 Vé.
- FR-14: Giữ chỗ 15 phút có đếm ngược. Trả chỗ và chuyển "Hết hạn" theo điều kiện đến trước: 60 giây chưa có link; Tingee xác nhận chưa trả; quá hạn link 5 phút. Tiền về muộn: còn chỗ thì phát Vé, hết chỗ thì vào "Cần xử lý" loại Thanh toán mồ côi. Không bao giờ phát Vé vượt số suất.
- FR-15: Tingee từ chối tạo link vì dịch vụ bị ngắt thì tạm ngừng bán Vé có phí ở **đúng một trong ba cấp**: nền tảng (Master hết Token, key Master bị Tingee từ chối, hoặc cổng thanh toán của Tickee không dùng được; mọi BTC), BTC (Merchant con bị khóa), tài khoản nhận tiền (Tingee từ chối tài khoản đó; chỉ Sự kiện dùng nó). Mở lại thì Đối soát bù các Đơn bị ảnh hưởng. Sự kiện miễn phí không bị ảnh hưởng. *(AD-32)*
- FR-16: Thanh toán qua trang của Tingee (redirect toàn trang), đúng số tiền, vào tài khoản nhận tiền của Sự kiện. Trang Đơn ghi "Tiền chuyển thẳng cho [tên BTC]" và hiện chính sách hoàn vé. Tạo link dưới 2 giây; lỗi rõ ràng thì thử lại cùng Đơn trong 60 giây. Trạng thái luôn lấy từ Tickee. Không QR tự hiển thị, không QR tĩnh, không Deep Link. *(AD-6)*
- FR-17: ~~Thanh toán bằng QR tĩnh~~ Bỏ (09/11/2026, AD-6). Giữ mã để truy vết.
- FR-18: Đơn được thanh toán thì màn của Người mua tự chuyển "Thành công" và hiện mọi Vé, không cần tải lại. Từ lúc nhận IPN đến lúc Vé hiện dưới 3 giây.

**4.5 Thanh toán và đối soát**

- FR-19: Nhận IPN ở một địa chỉ chung, kiểm chữ ký bằng key Master Merchant, xác định BTC bằng mã Merchant con, khớp mã Đơn và số tiền rồi phát Vé. IPN chỉ tác động được tới Đơn của đúng BTC đó; mã Merchant con lạ thì không đổi Đơn, chỉ cảnh báo vận hành. Mỗi giao dịch chỉ xử lý một lần. Ghi thanh toán, phát Vé và lên lịch email trọn gói hoặc không gì cả.
- FR-20: Đối soát bù khi IPN trễ hoặc mất, và khi dịch vụ mở lại, theo cùng quy tắc xử lý một lần. **Phụ thuộc:** Tingee chưa có API tra trạng thái theo mã Đơn, nên chưa chạy được trên môi trường thật (PRD R-3, Câu hỏi mở #3).
- FR-21: Hàng "Cần xử lý" chứa Lệch số tiền, Thanh toán mồ côi, Giao dịch chưa khớp, Thanh toán trùng, tiền về cho Sự kiện đã hủy. Owner, hoặc Thành viên có quyền, ghép tay, duyệt tay phát Vé (khi còn chỗ), từ chối, đánh dấu "Đã hoàn tay". Giao dịch chưa gắn Sự kiện chỉ Owner thấy. Mọi thao tác ghi nhật ký.

**4.6 Vé và gửi Vé**

- FR-22: Mỗi Vé có Mã QR vé riêng được ký số, check-in độc lập. Trang Đơn hiện Mã QR vé **đúng một lần**; sau đó xem trong email. Không có "Vé của tôi", không link chia sẻ mới; link đã phát trước 01/12/2026 vẫn mở được tới khi Vé hết hiệu lực. Không tra được Vé theo SĐT hay email phía Người mua.
- FR-23: Email Vé có ảnh Mã QR nhúng cho từng Vé, thông tin Sự kiện và mã Đơn, **không có link nào**. Gửi lỗi thì tự thử lại; Vé vẫn hợp lệ, check-in tay được. Chưa có gửi lại theo yêu cầu (PRD R-15, Câu hỏi mở #13).
- FR-24: Sau mốc Sự kiện kết thúc, Mã QR vé không check-in được và Trang Đơn không còn hiện Vé. Dữ liệu phía BTC vẫn còn cho báo cáo.
- FR-25: ~~Ảnh Social Ticket Card~~ Bỏ (26/12/2026). Giữ mã để truy vết.

**4.7 Check-in**

- FR-26: Owner, hoặc Thành viên có quyền Quản lý CTV, gán Tài khoản Thành viên có sẵn vào Sự kiện với quyền Soát vé, thu hồi bất kỳ lúc nào, có hiệu lực ngay ở lượt quét kế tiếp. CTV chỉ thấy màn check-in của Sự kiện được gán.
- FR-27: Quét Mã QR vé bằng camera trình duyệt. Xanh: "thành công" + tên Người mua · Vé k/N · Hạng vé. Đỏ có âm thanh: Vé đã check-in (kèm giờ và người quét trước), hoặc "vé không hợp lệ". Không bao giờ hiện Mã QR vé. Kết quả dưới 1 giây.
- FR-28: Mỗi Vé chỉ check-in thành công một lần, kể cả khi nhiều CTV quét cùng lúc.
- FR-29: Người có quyền Soát vé tra Vé theo SĐT hoặc email rồi check-in tay. Kết quả chỉ có tên, Hạng vé, trạng thái check-in. Cũng theo quy tắc một lần và ghi người thực hiện.
- FR-30: Owner, và Thành viên có quyền Xem Đơn, xem số đã check-in trên tổng số Vé theo Hạng vé, cập nhật thời gian thực.

**4.8 Dashboard, dữ liệu, Token**

- FR-31: Doanh thu (chỉ Đơn "Đã thanh toán"), số Vé theo Hạng vé, danh sách Đơn kèm câu trả lời form, xuất CSV. Owner có thêm Tổng quan (7, 30, 90 ngày) và Đơn hàng gộp mọi Sự kiện của BTC.
- FR-32: Đồng bộ Google Sheets một chiều vào một Sheet mới trong Drive của Owner (chỉ Owner kết nối), mỗi Đơn một dòng, cập nhật trong 1 phút. Ghi lỗi thì tự thử lại; mất quyền thì báo Owner kết nối lại. Không ghi đè cột BTC tự thêm.
- FR-33: *(Should)* Hủy Sự kiện: ngừng bán, vô hiệu mọi Vé, email cho mọi Người mua, danh sách cần hoàn tiền gồm mọi khoản đã về mà chưa hoàn. BTC hoàn tiền ngoài hệ thống rồi đánh dấu "Đã hoàn tay".
- FR-34: Tickee chịu phí Token. BTC không xem, không mua, không đặt ngưỡng Token. Đội vận hành theo dõi Token của Master Merchant; hết Token thì cảnh báo ngay và tạm ngừng ở cấp nền tảng (FR-15). Không lưu số dư.

**4.9 Niềm tin và an toàn**

- FR-35: Người mở trang Sự kiện báo cáo được kèm lý do, **không cần đăng nhập**, giới hạn theo IP. Quản trị Tingee xem báo cáo, khóa/mở khóa Sự kiện hoặc BTC; bị khóa thì ngừng nhận Đơn ngay, Vé đã phát vẫn hợp lệ. Sự kiện lừa đảo: hủy Sự kiện đang bị khóa, Vé bị hủy, Người mua nhận email, Đơn vào danh sách hoàn tiền. Mọi thao tác ghi nhật ký.

**4.10 Lan truyền**

- FR-36: ~~Dòng giới thiệu Tickee~~ Bỏ (26/12/2026). Giữ mã để truy vết.

### NonFunctional Requirements

- NFR-1 (Hiệu năng): Trang Sự kiện tải dưới 2 giây trên 4G. Tạo link thanh toán dưới 2 giây.
- NFR-2 (Hiệu năng): Từ lúc nhận IPN đến lúc Vé hiện trên trình duyệt dưới 3 giây. Quét check-in phản hồi dưới 1 giây.
- NFR-3 (Chịu tải): 5.000 người cùng mua một Sự kiện 300 Vé mà không bán quá số suất. PRD yêu cầu phòng chờ cho Sự kiện đông Người mua: **chưa làm**, tiêu chí bật chờ PRD Câu hỏi mở #5. Hiện dựa vào giới hạn tốc độ và cache trang (AD-31, AD-37).
- NFR-4 (Sẵn sàng): Uptime 99,9%/tháng cho Checkout, IPN và check-in.
- NFR-5 (Toàn vẹn): Ghi thanh toán, phát Vé và lên lịch email/Sheets diễn ra trọn gói hoặc không diễn ra gì. Có PITR (RPO ≤ 5 phút, RTO ≤ 1 giờ).
- NFR-6 (Bảo mật): HTTPS toàn bộ. Request tới Tingee và IPN đều có chữ ký được xác thực. Key Master Merchant chỉ nằm trong cấu hình bí mật của máy chủ: không lưu database, không trả về trình duyệt, không ghi log. Mã QR vé được ký số. Mật khẩu băm khi lưu; sai nhiều lần thì tạm khóa; Quản trị Tingee chỉ vào được từ dải IP cho phép; thao tác nhạy cảm hỏi lại mật khẩu. *(26/12/2026)*
- NFR-7 (Cách ly): BTC này không đọc được dữ liệu BTC khác. Thành viên Sự kiện chỉ đọc và ghi được dữ liệu của Sự kiện được giao, trong phạm vi quyền đã cấp.
- NFR-8 (Dữ liệu cá nhân): Thu đồng ý theo NĐ 13/2023: Người mua ở mỗi lần gửi Đơn, BTC khi tạo tài khoản. Không lưu thông tin ngân hàng của Người mua. Dữ liệu Người mua chỉ dùng cho Sự kiện họ mua. Log che SĐT/email. Xóa dữ liệu và rút đồng ý do Quản trị Tingee thực hiện (FR-38).
- NFR-9 (Khả dụng): Mobile-first, chạy trên Safari iOS và Chrome Android bản hiện hành, giao diện tiếng Việt.
- NFR-10 (Giám sát): Cảnh báo khi IPN lỗi, khi tỉ lệ phát Vé giảm bất thường, khi dịch vụ thanh toán bị ngắt ở cấp nền tảng, khi hàng đợi email/Sheets ùn hoặc có dead-letter, khi Đơn pending quá hạn chưa xác nhận, khi p95 tạo link > 2 giây.
- NFR-11 (Kiểm toán): Ghi nhật ký mọi thay đổi Sự kiện, phân quyền, vòng đời Tài khoản Thành viên, tài khoản nhận tiền, xử lý Đơn tay và thao tác của Quản trị Tingee.
- NFR-12 (Dữ liệu tiền): Tiền lưu dạng số nguyên theo đồng (`bigint`). Mọi mốc thời gian có múi giờ (`timestamptz`).

### Additional Requirements

**Nền móng dự án (ảnh hưởng Epic 1 Story 1).** Architecture không chọn starter template có sẵn mà quy định một **Structural Seed** cần dựng từ đầu:

- Monorepo Turborepo + pnpm 12.15: `apps/web` (Next.js 16.4, React 19.3, Tailwind 4.3, shadcn/ui, TanStack Query 5), `apps/api` (NestJS 12.3, một image chạy 3 vai `api` | `worker` | `migrate` theo env), `packages/contracts` (schema Zod 4, mã lỗi, quyền, topic, queue, notices, danh mục thông báo, cột PII).
- Node 26 LTS, TypeScript 6.0. PostgreSQL 18.6, Drizzle ORM 0.45 + drizzle-kit 0.31, `pg` 8.23, pg-boss 12.38. Better Auth 1.7 + `@thallesp/nestjs-better-auth` 2.8. pino/`nestjs-pino`, OpenTelemetry, `@googleapis/sheets`, `@aws-sdk/client-s3`, nodemailer, dependency-cruiser, Vitest 5, Playwright 1.64. Phiên bản đầy đủ ở bảng Stack của Architecture.
- `docker-compose.yml` cho local: Postgres 18, Mailpit. Thư mục `apps/api/test/tingee-fake`.
- Cấu trúc mô-đun `apps/api/src/modules/{identity, organizer, event, ordering, payment, ticketing, checkin, reporting, integration, admin, tingee}`, cùng `flows/` và `platform/` (db + tx, access, audit, jobs, realtime, config, logging).

**Quy tắc kiến trúc phải tuân thủ trong mọi story** *(tóm tắt; các dòng ghi 26/12/2026 theo spine cùng ngày, spine thắng khi lệch)*:

- AD-10: mỗi bảng có đúng một mô-đun sở hữu và chỉ mô-đun đó ghi. Mô-đun khác gọi service công khai qua `index.ts`, hoặc đọc read model (AD-33). CI kiểm hướng phụ thuộc bằng dependency-cruiser.
- AD-11: `apps/web` không chạm DB, chỉ gọi REST `/v1`.
- AD-25: luồng ghi chạm nhiều mô-đun nằm ở `flows/` (`createTicketType`, `changeCapacity`, `cancelEvent`, `lockEvent`/`lockOrganization`, `cancelLockedEvent`, `createMemberAccount`, `deleteMemberAccount`, `acceptOwnershipTransfer`; `deleteAccount` thuộc Story 7.6, chưa làm). *(12/12/2026: `cancelLockedEvent` thay `voidTickets`)*
- AD-5: không gọi HTTP, email hay Google API bên trong transaction DB. Tạo Đơn có phí = TX1 → commit → tạo link Tingee (timeout 5 giây) → TX2.
- AD-12: hiệu ứng phụ (email, Sheets, cảnh báo) là job pg-boss enqueue bằng chính `tx`. Payload chỉ chứa id. Handler idempotent. Hết retry thì vào dead-letter, có requeue từ `/admin`.
- AD-13: mọi bảng của BTC có `organization_id NOT NULL`, truy vấn qua `orgScope(ctx)`. Chỉ có 4 đường đọc chéo: `buyerScope`, `shareScope`, `systemScope`, `platformAdminScope`. Có bộ test cách ly chạy trong CI.
- AD-17: realtime bằng Postgres `NOTIFY` → SSE chỉ là tín hiệu, REST mới là sự thật. Có 5 topic (`order_changed`, `event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`, `org_status_changed`). Một hook `useLiveResource` lo SSE, `visibilitychange` và polling dự phòng (2 giây ở màn chờ thanh toán, 10 giây ở dashboard).
- AD-18: `audit_events` chỉ cho INSERT, ghi trong cùng transaction, không chứa giá trị PII.
- AD-26: `AccessResolver` + `@RequirePermission`. Quyền khai báo trong `packages/contracts`: quyền cấp BTC chỉ Owner, quyền cấp Sự kiện theo từng Thành viên. Endpoint BTC dưới `/v1/orgs/:orgId/…`, endpoint soát vé dưới `/v1/checkin/events/:eventId/…`. Thao tác nhạy cảm cần nhập lại mật khẩu (`REAUTH_REQUIRED`). Quản trị Tingee: cờ `platform_admin`, mật khẩu, giới hạn IP; không SSO, không 2FA *(26/12/2026)*.
- AD-31: các `POST` từ trình duyệt dùng `Idempotency-Key`. Mỗi người mua (theo email) tối đa một Đơn `pending` cho mỗi Sự kiện. Giới hạn tốc độ tạo Đơn (email, IP), tra tay và báo cáo Sự kiện (IP), đếm trong Postgres.
- Quy ước chung: UUIDv7, `snake_case` cho DB, lỗi dạng `{error:{code,message,details}}`, phân trang cursor, `x-request-id`, response có hạn chót thì kèm `serverNow`, cô lập READ COMMITTED + UPDATE có điều kiện.

**Lõi tiền, tồn kho và Vé:**

- AD-1: Vé chỉ được phát trong `ordering.markPaid(tx, orderId, source, paidAmount)`, với `source` ∈ {`ipn`, `reconciliation`, `manual`, `free`}. Không bao giờ phát Vé từ `returnUrl` hay request của trình duyệt.
- AD-2: tồn kho nằm ở `ticket_type_inventory(capacity, sold, held)` có CHECK. Giữ/bán có điều kiện bằng UPDATE. Đơn nhiều Hạng vé cập nhật theo id tăng dần. Có bảng phép tồn kho cho từng chuyển trạng thái. Có job đối chiếu định kỳ (chỉ cảnh báo, không tự sửa).
- AD-3: Đơn là máy trạng thái compare-and-set gồm `pending`/`paid`/`expired`/`review`/`cancelled`/`refunded`.
- AD-4: `expires_at` = now + 60 giây; gắn link xong thì bằng hạn link (15 phút). Hết hạn khi gặp điều kiện đầu tiên trong số (a) chưa có link sau 60 giây, (b) Tingee xác nhận chưa trả, (c) quá `expires_at` + 5 phút. Màn người mua: đồng hồ về 0 → "Đang xác nhận thanh toán", chỉ hiện "Hết hạn" khi API trả `expired`.
- AD-6: Tingee Payment Gateway `create-link` ký bằng key Master Merchant kèm `merchantId` của BTC (`vaAccountNumber` = VA của tài khoản nhận tiền áp dụng cho Sự kiện, `orderId` = mã Đơn, `expireInMinute` = 15, `returnUrl` = Trang Đơn kèm mã truy cập), mở bằng redirect toàn trang. Giá Hạng vé có phí ≥ 2.000đ. Chưa hỗ trợ tài khoản VietinBank (`BANK_NOT_SUPPORTED`). *(26/12/2026)*
- AD-7: IPN nhận ở một địa chỉ chung `POST /v1/payments/tingee/ipn`, kiểm HMAC-SHA512 bằng key Master trên raw body, lệch timestamp quá 10 phút thì từ chối; BTC chỉ xác định bằng `merchantId` trong IPN. `payment_events` có whitelist field và khóa unique. Trả mã `00` trong dưới 5 giây. `review_items` có `open`/`resolved` và `resolution`. *(26/12/2026)*
- AD-8: Đối soát bù tra trạng thái Gateway theo `orderId` sau 2 phút (backoff) và tại `expires_at`, đi chung đường xử lý với IPN.
- AD-9: chỉ mô-đun `tingee` gọi Tingee, bằng một client Master duy nhất; mỗi lời gọi nhận `merchantId` làm tham số; ký request, đổi mã lỗi Tingee thành lỗi miền, chuyển giờ UTC+7. Key Master ở env (`TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`), không vào DB, không trả về web, không ghi log. Có Tingee fake cho test. *(26/12/2026)*
- AD-15: check-in đúng một lần bằng UPDATE có điều kiện + `scanId`, không có đỏ giả. Schema `ScanResult` gồm các lý do `BAD_SIGNATURE`, `CANCELLED`, `OTHER_EVENT`, `EVENT_ENDED`. Người bị thu hồi quyền nhận lỗi `EVENT_ACCESS_REVOKED`.
- AD-16: Mã QR vé dạng `t<k>.<ticketId>.<sig>` (HMAC-SHA256, khóa có phiên bản).
- AD-20: mã Đơn = `TK` + 8 ký tự Crockford base32, cũng là `orderId` gửi Gateway.
- AD-21: `ordering.sellability(eventId)` là nguồn duy nhất cho trạng thái bán.
- AD-29: link chia sẻ Vé chỉ còn để mở link đã phát trước 01/12/2026 (`GET /v1/shared-tickets/:token`, không cần đăng nhập). Không tạo link mới, email Vé không có link. *(26/12/2026)*
- AD-30: Thành viên Sự kiện (`event_members`) là Tài khoản Thành viên do Owner tạo; bỏ `checker_invites` và lời mời qua email (Epic 10, 11).
- AD-32: trạng thái dịch vụ thanh toán ba cấp: nền tảng (`platform_payment_state`), BTC (`organizations.payment_service_*`, lý do `tingee_disabled`), tài khoản (`payout_accounts.blocked_at`). Chỉ kết quả `create-link` bật cờ. Mở lại → Đối soát bù trong phạm vi vừa mở. Không đọc, không lưu số dư Token. Code mới có cấp BTC; hai cấp kia ở Task 7 (§ Việc còn mở chưa có story). *(26/12/2026)*
- AD-34: `reporting.notices(scope)` là nguồn duy nhất cho `status-banner`. `event.publishReadiness(eventId)` liệt kê điều kiện mở bán.
- AD-35: bản chụp bất biến trên Đơn/Vé (`unit_price`, `total_amount`, thông tin người mua, câu trả lời form kèm nhãn, `payout_account_id`, `seq`, `holder_name`…). Tài khoản nhận tiền cũ không xóa khi hủy liên kết (gỡ mềm). Tra tay khớp đầy đủ sau chuẩn hóa.

**Thời gian và trạng thái:**

- AD-14: `events.effective_end_at` tính theo `Asia/Ho_Chi_Minh` và được so tại thời điểm request. Có `ended_manually_at`.
- AD-27: máy trạng thái Sự kiện `draft` → `published` ↔ `hidden` → `cancelled`. "Đã kết thúc" không lưu mà tính ra. Khóa là trục riêng (`locked_at`…). Vé `valid` → `cancelled` (`event_cancelled`).
- AD-28: `flows.cancelEvent` chạy trong một transaction. Danh sách hoàn tiền là truy vấn động. Khóa chỉ chặn bán. Quản trị Tingee hủy Sự kiện đang bị khóa bằng `flows.cancelLockedEvent` (cùng các bước của `cancelEvent`, bỏ kiểm khóa); không có trạng thái `voided` *(12/12/2026)*.

**Tích hợp:**

- AD-19: Better Auth (SĐT, email hoặc tên đăng nhập + mật khẩu; không Google, không OTP đăng nhập; quên mật khẩu dùng mã email riêng của `identity`), session lưu DB, cookie `httpOnly`/`Secure`/`SameSite=Lax` trên domain cha, API ở `api.<domain>`, CORS chỉ cho origin web, `returnTo` trong URL. Người mua không có phiên (AD-39). *(26/12/2026)*
- AD-38: vòng đời Merchant con (`none`/`ready`/`conflict`) và một đường kích hoạt tài khoản nhận tiền cho cả cửa sổ liên kết lẫn webhook. *(26/12/2026)*
- AD-39: Người mua nhận diện bằng email, không có phiên; Trang Đơn mở bằng mã truy cập; Mã QR vé hiện một lần; mọi link tới Trang Đơn trong email phải kèm mã. *(26/12/2026)*
- AD-22: hạ tầng không phụ thuộc nhà cung cấp: Docker, PG 18 có PITR/failover, object storage S3 với presigned upload, `EmailTransport` (SMTP; Mailpit ở local).
- AD-23: Google Sheets OAuth riêng với scope `drive.file`; Tickee tạo Sheet mới. Refresh token mã hóa AES-GCM. Đánh dấu dòng bẩn rồi flush theo kết nối, debounce 45 giây (P95 ≤ 1 phút). Tìm dòng theo mã Đơn, cột theo metadata `tickee.column`. Trạng thái kết nối `active`/`syncing`/`retrying`/`auth_revoked`.
- AD-24: `flows.deleteAccount` + `<module>.anonymize-user` (Story 7.6, chưa làm), gọi từ lệnh nội bộ. Từ chối xóa khi người dùng là Owner hoặc còn Đơn `pending`.
- AD-37: trang công khai SSR có cache (revalidate 30 giây). `GET /v1/events/:slug/availability` cache tối đa 2 giây.

**Vận hành (AD-36):**

- CI GitHub Actions: typecheck, dependency-cruiser, Vitest với Postgres thật, bộ test cách ly, Playwright với Tingee fake. Image tag theo SHA. Staging tự deploy từ `main`, production deploy thủ công theo tag. Migration chạy bằng vai `migrate` và luôn tương thích ngược.
- Topology: ≥ 2 instance api và ≥ 1 worker. `/healthz`, `/readyz`. Graceful shutdown khi nhận SIGTERM.
- Sao lưu: RPO ≤ 5 phút, RTO ≤ 1 giờ, giữ 14 ngày, diễn tập khôi phục trước Sự kiện thật đầu tiên. Secret lấy từ secret store, kiểm bằng schema Zod, gồm key Master Merchant *(26/12/2026)*. Hai role DB: `tickee_migrator` và `tickee_app`.
- Ba môi trường `local` (Tingee fake), `staging` (UAT), `production` (PROD), mỗi nơi một `TINGEE_BASE_URL` và một cặp key Master riêng. *(26/12/2026)*
- Đo lường sản phẩm: bảng `checkout_funnel_events` không chứa PII (`buy_clicked`, `order_created`, `paid`). *(`login_completed` chỉ còn cho dữ liệu trước 01/12/2026.)*
- Giám sát: OpenTelemetry và các cảnh báo theo NFR-10.

**Phụ thuộc bên ngoài và rủi ro:**

- Câu hỏi mở với Tingee (PRD Câu hỏi mở #3): API tra trạng thái theo `orderId`, API đọc số dư Token của Master, key giới hạn quyền, nghĩa vụ KYC theo hợp đồng Master Merchant. API tra trạng thái ảnh hưởng trực tiếp Đơn mất IPN: phải chốt cách xử lý trước Sự kiện thật đầu tiên. *(26/12/2026)*
- Nhà cung cấp hạ tầng/email/giám sát đang hoãn chờ pháp chế (NĐ 53/2022). Phải chốt trước Sự kiện thật đầu tiên (Epic 9 đã đóng không làm, 06/12/2026).

### UX Design Requirements

**Điều chỉnh do Architecture (các UX-DR dưới đây đã được sửa theo):** bỏ `payment-qr-card` tự render QR và bỏ luồng Deep Link/chọn app ngân hàng. Thay bằng màn xác nhận thanh toán rồi redirect sang Tingee Gateway, và màn `/orders/:code` (chờ/xác nhận/thành công/hết hạn). Thêm trạng thái "Đang xác nhận thanh toán", màn đăng ký TOTP và step-up TOTP *(2FA đã gỡ 01/12/2026)*, trường liên hệ BTC. Mã Đơn ví dụ 10 ký tự (`TK8F3Q2AXM`).

**Cập nhật 26/12/2026:** UX-DR1–46 là yêu cầu gốc của các story đã làm; mục nào đã bị thay thì có ghi chú ở cuối dòng. Hành vi hiện hành và hành vi đích ở `ux-tickee-2026-12-15/EXPERIENCE.md`.

**Design tokens và nền tảng giao diện**

- UX-DR1: Cài đặt design tokens "Rạp tối" vào `globals.css` + Tailwind 4. Ánh xạ biến shadcn cho light/dark theo theme đang dùng (bảng Colors của DESIGN.md). Thêm biến riêng `--stage`, `--stage-foreground`, `--stage-muted`, `--bar`, `--brand-text`, các cặp `--success/warning/danger/neutral-(text|subtle)`, `--scan-success`, `--scan-danger`. Có nút chuyển giao diện Sáng ↔ Tối ở header; lựa chọn lưu trên trình duyệt, chưa chọn thì theo `prefers-color-scheme` (đổi 02/11/2026; trước đó không có công tắc theme).
- UX-DR2: Typography Be Vietnam Pro (400/500/700, `font-display: swap`) thay Geist qua `--font-sans`. Có các token display/headline/title/body/input(16px)/label/meta/eyebrow/button/amount/total/scan-result/scan-detail/code. Số tiền, đếm ngược và số Vé dùng `tabular-nums`. Tiền định dạng "300.000đ".
- UX-DR3: Token bo góc (sm 10, md 12, lg 18, xl 20, full), spacing có tên (gutter-mobile 16, card-padding 14, stack 10, section 24, control-height 50, stepper-button 34, tab-bar-height 64, sidebar-width 256, content-max-buyer 480, icon-button 40). Elevation: light dùng bóng ấm không viền; dark dùng vòng 1px `stage-line`.
- UX-DR4: Ràng buộc màu bắt buộc: coral `brand` chỉ đặt trên nền tối; chữ trên coral luôn là `on-brand`; chữ thương hiệu trên nền sáng dùng `brand-text`; QR luôn module đen trên tấm trắng; không dùng coral để báo lỗi. Có lint hoặc review checklist theo bảng Do's and Don'ts.
- UX-DR5: Wordmark tạm "tickee" (chữ thường, weight 700) kèm ô vuông coral xoay 45°.

**Component dùng chung**

- UX-DR6: `button-primary` / `button-primary-on-light` / `button-secondary` / `button-destructive`. Gọi mạng → spinner trong nút, giữ nguyên độ rộng, chặn bấm lặp. Không disable mà không có lý do hiển thị. `button-primary-on-light` ở dark mode trở thành coral. Hành động phá hủy luôn qua `Dialog` nêu hậu quả cụ thể.
- UX-DR7: `stage-block`, `event-card`, `status-badge`. Badge luôn có chữ. Ánh xạ tone theo bảng DESIGN.md cho Đơn, loại Cần xử lý, Vé, Sự kiện, BTC và tài khoản nhận tiền (Đã liên kết → success, Key không còn dùng được → danger). *(26/12/2026: không còn trạng thái key; tài khoản nhận tiền theo FR-5 và FR-15.)*
- UX-DR8: `status-banner` gồm 4 tone, icon khác hình theo tone, tối đa một hành động. Banner chặn bán hoặc danger không đóng được. Hiện tối đa 2 banner, còn lại gộp "+N thông báo" (mở `Sheet`). Thông báo qua `aria-live="polite"`. Thứ tự ưu tiên 11 mức. Dữ liệu lấy từ `reporting.notices()`, web chỉ ánh xạ `code` sang nội dung. *(26/12/2026: thứ tự ưu tiên không còn mức Closed Beta và Token; tạm ngừng bán theo ba cấp, FR-15.)*
- UX-DR9: `empty-state` (một câu + tối đa một hành động). `otp-input` 6 ô, dán mã tự điền, `autocomplete="one-time-code"`, đủ 6 số tự gửi. `google-signin-button`. Toast `Sonner` không dùng cho lỗi chặn luồng. *(26/12/2026: không còn `google-signin-button`; `otp-input` chỉ dùng cho mã đặt lại mật khẩu, FR-1.)*

**Bề mặt Người mua**

- UX-DR10: Trang Sự kiện `/e/{slug}`. `event-hero` dạng stage (ảnh hoặc nền fallback gradient coral, eyebrow, tên, hàng icon ngày-giờ/địa điểm; địa điểm chạm được để mở bản đồ). Có hàng BTC và nút chia sẻ (Web Share API, fallback sao chép link). Desktop ≥ lg: 2 cột, thẻ chọn vé dính khi cuộn. Có Skeleton khi tải.
- UX-DR11: `ticket-tier-row` hiện "Còn N vé" chính xác; ≤ 10 vé thì đổi sang chữ `brand-text` đậm. Biến thể `ticket-tier-row-unavailable` (viền nét đứt; "Hết vé" / "Chưa mở bán" kèm giờ mở / "Đã đóng bán"). `quantity-stepper` bắt đầu ở 0, nút "+" chặn ở min(số còn lại, giới hạn Vé/Đơn còn lại của cả Đơn) kèm dòng giải thích. Nút có aria-label "Giảm/Tăng số vé {Hạng vé}".
- UX-DR12: `purchase-bar` dính đáy, nổi, tôn trọng safe-area. Tổng tiền cập nhật tức thì. Chưa chọn vé → disabled + "Chọn vé để tiếp tục". Sự kiện miễn phí hiện "Miễn phí" / "Đăng ký". Mọi Hạng vé hết → thay bằng thông báo "Hết vé". Có `scroll-padding-bottom` để focus không bị che.
- UX-DR13: Các trạng thái trang Sự kiện: không tìm thấy (slug sai hoặc Nháp, trả cùng 404), Tạm ngừng bán, Ẩn, Bị khóa ("Sự kiện tạm thời không nhận Đơn."), Đã hủy, Đã kết thúc. Mỗi trạng thái là một `status-banner` dưới stage, kèm stepper/"Mua" bị tắt. Availability gọi lại khi `visibilitychange`.
- UX-DR14: Màn đăng nhập (Google một chạm + OTP email) với các trạng thái: đã gửi mã (đếm ngược gửi lại), sai mã ("còn N lần"), hết hạn ("Gửi mã mới"), hủy Google (ở lại màn, không báo lỗi đỏ). Quay lại đúng lựa chọn qua `returnTo`. *(Đã thay: Người mua không đăng nhập; BTC và Thành viên đăng nhập bằng mật khẩu, FR-1, FR-3.)*
- UX-DR15: Checkout gồm form một lần cho cả Đơn và tóm tắt Đơn. Email tự điền, SĐT tự điền nếu đã có. Lỗi hiện tại từng trường khi rời trường và khi gửi; cuộn và focus vào trường lỗi đầu tiên; `aria-describedby`. Có dòng ghi rõ thông tin được chia sẻ cho BTC. Các trạng thái: hết chỗ khi gửi (báo đúng Hạng vé, quay lại trang với số lượng hạng đó về 0), Tạm ngừng bán, gửi lỗi mạng (thử lại cùng `Idempotency-Key`, Đơn đã có thì chuyển thẳng tới Đơn). *(Đã thay một phần: SĐT và email do Người mua tự điền, thêm Giới tính và Tuổi, FR-9.)*
- UX-DR16: Màn thanh toán (thay `payment-qr-card`): stage hiện số tiền, `countdown-chip` (theo `serverNow`, màu coral bình tĩnh, không đổi đỏ), mã Đơn. `recipient-trust-block` ghi "Tiền chuyển thẳng cho {BTC}". Link chính sách hoàn vé mở trong `Sheet`. Chân trang "Tickee không giữ tiền của bạn". Nút "Thanh toán" redirect toàn trang sang Gateway. Lỗi tạo link → "Chưa tạo được link thanh toán" + "Thử lại" cho cùng Đơn trong cửa sổ 60 giây.
- UX-DR17: Màn `/orders/:code`: lấy trạng thái qua REST + `useLiveResource`, không tin tham số trên URL. Các trạng thái theo `buyerStatus`: `awaiting_payment` (đang chờ), `confirming` ("Đang xác nhận thanh toán" khi đồng hồ về 0), `paid` → Thành công, `expired` → Hết hạn, `under_review` → "BTC đang kiểm tra thanh toán", `event_cancelled`. Sau ~2 phút chờ thì hiện `reassurance-line`. Kiểm tra ngay khi `visibilitychange`. Mất mạng → dòng nhỏ trấn an.
- UX-DR18: Màn Thành công: stage chứa wordmark, tên Sự kiện, "Vé của bạn đã sẵn sàng!", "Đã gửi Vé tới {email}". `ticket-card` đầu tiên chồng mép stage khoảng 30px với hiệu ứng trượt lên và rung nhẹ (tắt khi reduced motion). Mỗi Vé có "Chia sẻ Vé". Nút "Xem Vé của tôi". Thông báo `polite`. *(Đã thay một phần: Mã QR vé hiện một lần; bỏ "Chia sẻ Vé" và "Xem Vé của tôi", FR-22.)*
- UX-DR19: Màn Hết hạn: "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" + dòng phụ "Nếu bạn đã chuyển tiền, đừng chuyển lại".
- UX-DR20: `ticket-card` dáng cuống vé (đường xé nét đứt + hai khuyết), khác hẳn màn thanh toán. Nhãn "Mã QR vé · đưa cho CTV ở cổng". QR tối thiểu 200×200. Đã check-in/Đã hủy → QR mờ (.25) + badge. Mở Chi tiết Vé thì giữ màn hình không tối bằng Screen Wake Lock nếu trình duyệt cho phép (không có API chỉnh độ sáng; spec 3.9). *(26/12/2026: không còn Chi tiết Vé; Mã QR vé hiện một lần trên Trang Đơn, FR-22.)*
- UX-DR21: Vé của tôi có ba nhóm (Vé còn hiệu lực · Đơn đang chờ · Lịch sử), Skeleton và empty-state không có nút khám phá. `order-card` không bao giờ có QR: Chờ thanh toán (đếm ngược + "Tiếp tục thanh toán" mở lại đúng Đơn), "BTC đang kiểm tra thanh toán" (liên hệ BTC), Đã hủy. Tự cập nhật khi trạng thái đổi. *(Đã bỏ 01/12/2026, FR-22.)*
- UX-DR22: Chi tiết Vé qua link chia sẻ (AD-29): xem được không cần đăng nhập. Vé đã check-in → QR mờ + badge. Vé đã hủy hoặc hết hiệu lực, hay link sai → `empty-state` chung, không lộ thông tin. Chủ Vé tạo lại link được (link cũ mất hiệu lực). *(Từ 01/12/2026 chỉ còn để mở link đã phát; không tạo lại link, AD-29.)*
- UX-DR23: `social-ticket-card` 9:16 (1080×1920) trên nền stage. Không có QR, mã Vé, mã Đơn hay tên Người mua, không có hình cuống vé. Chỉ hiện với Vé hợp lệ. Spinner khi đang tạo ảnh; lỗi → toast "Chưa tạo được ảnh. Thử lại." Chia sẻ bằng Web Share API, fallback tải ảnh. *(Đã bỏ 26/12/2026, FR-25.)*
- UX-DR24: Quản trị Tingee › Yêu cầu dữ liệu: tìm người theo email hoặc SĐT, xóa dữ liệu / rút đồng ý qua `Dialog` liệt kê Vé còn hiệu lực và Đơn còn giữ liên hệ trước khi xác nhận. Báo rõ khi bị chặn (đang là Owner, còn Đơn pending). Màn đồng ý và trang chính sách dữ liệu chỉ cách gửi yêu cầu. *(12/12/2026, thay thao tác trên trang Tài khoản)* *(26/12/2026: bỏ màn này, thay bằng lệnh nội bộ; chỉ còn phần màn đồng ý và trang chính sách chỉ cách gửi yêu cầu.)*
- UX-DR25: Form báo cáo Sự kiện (chọn lý do + mô tả, yêu cầu đăng nhập). Gửi xong: "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này." Lỗi → giữ nội dung + "Thử lại". *(26/12/2026: bỏ yêu cầu đăng nhập, giới hạn theo IP, FR-35; code chưa đổi, E7-3.)*
- UX-DR26: `tickee-referral-line` ở chân trang Sự kiện và email Vé (Could). *(Đã bỏ 26/12/2026, FR-36.)*

**Màn quét CTV**

- UX-DR27: Nhận lời mời: màn xem trước (tên Sự kiện + BTC) + "Nhận soát vé" → vào Màn quét. Link hết hạn/bị thu hồi → "Link mời đã hết hạn. Liên hệ BTC để nhận link mới." *(Đã thay bởi Epic 11: gán Tài khoản Thành viên, không có lời mời.)*
- UX-DR28: Quyền camera: màn giải thích có nút "Bật camera" trước khi trình duyệt hỏi. Bị từ chối → hướng dẫn bật lại theo Safari iOS/Chrome Android, kèm nút "Tra tay".
- UX-DR29: `scanner-viewport`: camera chạy liên tục. Nhận được QR thì khóa quét cho tới khi kết quả đóng. Đỉnh màn hiện tên Sự kiện + số đã check-in, đáy có nút "Tra tay" ở vùng ngón cái.
- UX-DR30: `scan-result-overlay` phủ toàn màn hình. Xanh (`scan-success`, icon tích tròn 96px, "Thành công", "{tên} · Vé k/N · {Hạng vé}") tự đóng sau ~1,5 giây kèm tiếng bíp nhẹ. Đỏ (`scan-danger`, icon X bát giác, "Đã check-in lúc HH:MM · bởi {người}" hoặc "Vé không hợp lệ" + một dòng lý do) có âm thanh, giữ tới khi chạm, nút "Chạm để quét tiếp". Kết quả trung tính "Bạn vừa check-in Vé này". Đọc bằng `aria-live="assertive"`. Reduced motion → hiện tức thì.
- UX-DR31: `offline-banner` cố định trên cùng, không đóng được: "Mất kết nối — chưa quét được". Camera tạm dừng (khung mờ 50% + "Camera tạm dừng · tự thử lại"), tự thử lại cùng `scanId` (timeout 3 giây), tự ẩn khi có mạng.
- UX-DR32: `manual-lookup` dạng `Sheet` từ dưới lên. Ô tìm tự focus, nhãn luôn hiện "SĐT hoặc email Người mua". Kết quả hiện khi gõ (debounce ~200ms) và có dòng "N Vé khớp". Mỗi hàng gồm tên, Hạng vé · Vé k/N, badge, nút "Check-in" (hàng đã check-in không có nút). Không bao giờ hiện QR hay SĐT. Không có kết quả → "Không tìm thấy Vé khớp."
- UX-DR33: Màn hết quyền: "Bạn không còn quyền soát vé cho Sự kiện này." (thêm "Sự kiện đã kết thúc." khi đúng lý do đó), hiện ở lượt quét kế tiếp.

**Dashboard BTC**

- UX-DR34: Khung điều hướng responsive. ≥ lg dùng `dashboard-sidebar` (stage, BTC switcher ở đầu; từ 29/12/2026 Owner chỉ có một BTC và không có Sự kiện được giao thì không hiện switcher, mục đang chọn có thanh coral 3px; mục chỉ dành cho Owner bị ẩn với Admin). md–lg thì sidebar thu thành icon. < md dùng `bottom-tab-bar` (Sự kiện · Cần xử lý (badge realtime) · Quét vé · Thêm → `Sheet`). Tabs cấp Sự kiện: Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Cài đặt. *(26/12/2026: không còn vai Admin; menu theo quyền, FR-4, Epic 10.)*
- UX-DR35: Tổng quan Sự kiện: banner ở đầu; hàng số liệu gồm 2 `stat-card` (doanh thu; check-in đã vào/tổng, có thanh tiến độ) và `needs-action-card` (link sang tab Đơn đã lọc Cần xử lý); `recent-orders-block` hiện 5 Đơn mới nhất, realtime (< md hiển thị dạng thẻ). Mất mạng → toast một lần + nhãn "Cập nhật lúc HH:MM".
- UX-DR36: `wizard-stepper` tạo Sự kiện 4 bước (Thông tin → Hạng vé → Form mua → Xem trước & mở bán). Quay lại không mất dữ liệu, "Lưu nháp" ở mọi bước. Trên mobile hiện "Bước 2/4 · Hạng vé". Bước 4 liệt kê điều kiện còn thiếu theo `publishReadiness`, kèm link sửa nhanh. "Mở bán" chỉ bật khi đủ điều kiện, mở bán xong thì có link + "Sao chép link".
- UX-DR37: Tab Đơn: bảng (< md là danh sách thẻ), phân trang (không cuộn vô hạn), bộ lọc "Cần xử lý", xuất CSV. Empty-state: "Chưa có Đơn nào. Gửi link Sự kiện để bắt đầu bán." + "Sao chép link".
- UX-DR38: Hàng Cần xử lý (cấp BTC, có badge số) và `needs-action-row`: badge loại + mã Đơn + Người mua + số nhận/số Đơn (phần chênh tô `danger-text`) + tên Sự kiện. Mở ra `Sheet` chi tiết (giao dịch, Đơn liên quan, nhật ký). Thao tác theo loại; xong thì hàng rời hàng đợi + toast nêu kết quả. Trống → "Không có gì cần xử lý."
- UX-DR39: Tab Check-in: `checkin-progress` theo từng Hạng vé (realtime), link mời CTV chung ("Sao chép link", tạo link mới), danh sách CTV có "Thu hồi"/"Khôi phục", trạng thái link còn hạn/hết hạn. *(26/12/2026: không còn link mời CTV; CTV là Tài khoản Thành viên được gán, FR-26, Epic 11.)*
- UX-DR40: Các trạng thái dashboard: Chờ duyệt Closed Beta, Closed Beta bị thu hồi, chưa liên kết tài khoản (Owner thấy "Liên kết ngay", Admin thấy "Nhờ Owner…"), key Tingee sai hoặc không còn dùng được (Owner thấy "Nhập lại key", Admin thấy "Nhờ Owner cập nhật key Tingee."), chưa có tài khoản trên Tingee (hướng dẫn đăng ký; Tingee chưa liên kết ngân hàng nào → `empty-state` + "Tải lại"), Token dưới ngưỡng/chạm hạn mức, mất quyền Google Sheets, BTC/Sự kiện bị khóa, Đã hủy kèm "{n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền", đã hoàn tay hết. Admin mở URL dành cho Owner → empty-state "Chỉ Owner xem được mục này." Bị xóa khỏi BTC giữa phiên → `Dialog` rồi chuyển BTC. *(26/12/2026: bỏ các trạng thái Closed Beta, key Tingee và Token; thay bằng Bank Link và tạm ngừng ba cấp, FR-5, FR-15, FR-34.)*
- UX-DR41: Form Hạng vé có lỗi tại trường "Tối thiểu {n} — đã bán và đang giữ chỗ." và kiểm giá ≥ 2.000đ. Sửa thời gian/địa điểm khi đã phát Vé → `Dialog` báo sẽ gửi email cho Người mua. "Hủy Sự kiện" yêu cầu gõ tên Sự kiện.
- UX-DR42: Trang "Bảo mật tài khoản" bật/tắt 2FA (QR, khóa nhập tay, mã khôi phục); màn nhập mã TOTP khi API trả `TOTP_REQUIRED`; màn xác nhận lại (TOTP hoặc OTP email) khi API trả `REAUTH_REQUIRED` (bổ sung theo Architecture, sửa theo Sprint Change Proposal 30/10/2026). *(Đã thay: gỡ 2FA 01/12/2026; xác nhận lại bằng mật khẩu, FR-1.)*

**Landing và Quản trị Tingee**

- UX-DR43: Landing `/`: `landing-hero` (stage, display title có cụm từ nhấn coral, 4 `value-tile`, CTA "Đăng ký Closed Beta" → đăng nhập → tạo BTC; đã có BTC thì CTA thành "Vào dashboard"), các section theo hành trình BTC, CTA cuối trang. *(Đã thay một phần: CTA là "Bắt đầu bán vé" tới form đăng ký, không còn Closed Beta.)*
- UX-DR44: Quản trị Tingee (desktop, shadcn mặc định): hàng duyệt Closed Beta (Duyệt/Thu hồi qua `Dialog` nêu hậu quả), danh sách báo cáo vi phạm, `Dialog` khóa (chọn khóa Sự kiện hay BTC, lý do bắt buộc), chi tiết có badge "Bị khóa" + nhật ký, mở khóa, nút Hủy Sự kiện ở chi tiết Sự kiện đang bị khóa (`Dialog` nêu số Vé, số Người mua nhận email, lý do bắt buộc), Yêu cầu dữ liệu (UX-DR24), requeue dead-letter. *(26/12/2026: bỏ hàng duyệt Closed Beta và Yêu cầu dữ liệu. Chưa có màn: xác nhận Merchant con trùng SĐT (FR-5, API đã có) và mở lại cấp nền tảng (FR-15, Task 7).)*

**Accessibility và responsive (áp dụng cho mọi story UI)**

- UX-DR45: WCAG 2.2 AA. Focus ring 2px `ring` dùng `:focus-visible`. Vùng chạm ≥ 24px. Không chỉ dựa vào màu. Nhãn form luôn hiển thị. Dùng tốt ở 200% chữ và 320px không cuộn ngang. `lang="vi"`. Tôn trọng `prefers-reduced-motion`. Đếm ngược chỉ thông báo ở mốc 5 phút và 1 phút.
- UX-DR46: Ràng buộc tương tác: một hành động chính mỗi màn, đặt ở vùng ngón cái. Không thao tác chỉ-hover. Cấm carousel tự chạy, cuộn vô hạn, kéo-thả, modal chồng modal, xác nhận "Bạn có chắc?" cho thao tác không phá hủy. Sao chép luôn kèm toast "Đã sao chép".

#### Lượt làm mới giao diện "Mực & Chanh" (thêm 15/12/2026, cho Epic 12)

Lượt này **không thêm FR hay NFR**: chỉ đổi lớp giao diện, hành vi giữ như code. Mọi story của Epic 12 truy về các UX-DR dưới đây và mang ràng buộc ở đầu mục.

**Nguồn và quy ước (lượt "Mực & Chanh", 15/12/2026).** Spine: `ux-designs/ux-tickee-2026-12-15/DESIGN.md` (hình) và `ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` (hành vi), đọc như một hợp đồng. Token dẫn bằng ngoặc nhọn như spine (`{colors.x}`, `{typography.x}`, `{spacing.x}`, `{rounded.x}`, `components.x`). Đường dẫn code tính từ `apps/web/`. Mock tính từ `ux-designs/ux-tickee-2026-12-15/mockups/`; số sau tên file là khung của mock.

**Ràng buộc lượt Mực & Chanh (áp dụng cho mọi story Epic 12)**

Bản gốc: EXPERIENCE.md › Ràng buộc triển khai (người dùng chốt 15/12/2026, định nghĩa sau review); DESIGN.md › Brand & Style chỉ tóm tắt và link về đó.

- **Chỉ sửa lớp giao diện trong `apps/web`**: token CSS, font, style component shadcn, bố cục JSX và `className`, component thuần hiển thị, màu logo.
- **Được sửa**: JSX và `className` trong `app/**` và `components/**`, kể cả đổi `variant` của `Button` (ánh xạ ở EXPERIENCE.md › Component Patterns › `button-primary`); `globals.css`; `app/icon.svg`; giá trị `THEME_CONFIG` (`lib/theme.ts`).
- **Cấm đụng**: logic nghiệp vụ; hook, state, data fetching; API `apps/api`; `packages/contracts`; database; route; luồng thanh toán Tingee; phân quyền; hành vi đã chốt.
- **Route giữ nguyên** = URL và đường dẫn, redirect, guard, middleware, cấu trúc thư mục route. Sửa JSX hay `className`, thêm thuộc tính hiển thị (`data-theme`, `data-surface`) trong `layout.tsx`/`page.tsx` (ví dụ layout `(checkin)`) là lớp giao diện, được phép.
- **Tệp trong `lib/`**: chỉ sửa hằng số thuần hiển thị (class hay màu chỉ dùng cho CSS) và **không đổi hành vi xuất ra**: giá trị trả về, kiểu, tone, chuỗi, thời gian. Hằng số mà một hàm trả về thì không sửa (ví dụ `FALLBACK_PRIMARY_COLOR` của `readPrimaryColor()`, N13): đổi nó là đổi giá trị trả về. **`lib/checkin/scan-view.ts` (`ScanTone`) và `lib/organizer/nav.ts` (`NAV_SECTIONS`) không sửa.**
- **Test e2e** chỉ được sửa selector hoặc câu chữ cho khớp giao diện, **không đổi điều kiện kiểm**. **Unit test** không sửa, trừ snapshot thuần hoặc assertion chỉ về `className`; như e2e, không đổi điều kiện kiểm hành vi.
- **Chuyển động đang có trong code là hành vi** (marquee và hiện dần khi cuộn của Landing, `product-demo` tự chuyển tab, `ticket-rise`, rung): giữ, trừ khi một mục của spine ghi rõ khác **sau khi người dùng quyết**. Chuyển động mới chỉ được thêm làm phản hồi trạng thái (hover, nhấn, mở `sheet`, `toast`).
- **Không dựng** phần tử của mock cần lối vào điều hướng, fetch hay trường dữ liệu mới: "Quét vé" ở sidebar (Q2), số dư Token ở topbar (Q3), tag loại Sự kiện trên hero (Q4), nút Chia sẻ ở `site-header` (N6).
- **Hệ quả cho builder** (EXPERIENCE.md › Ràng buộc triển khai, mục 1–8): (1) giữ mọi móc kiểm: `data-slot`, thuộc tính `data-*` mang trạng thái (`data-tickets`, `data-celebrate`, `data-tone`, `data-link`, `data-direction`…), role, `aria-*`, tên truy cập; đổi cấu trúc DOM thì móc đi theo phần tử mang nghĩa đó; (2) câu chữ giữ như code, trừ khi spine ghi đổi, câu trong mock chỉ là minh họa; (3) trạng thái hình ảnh chỉ suy từ dữ liệu đã có, cần dữ liệu chưa có thì bỏ phần đó và ghi Open items, không thêm fetch hay trường; (4) không thêm, bớt hay dời lối vào điều hướng, `NAV_SECTIONS` giữ nguyên; (5) tên file giữ nguyên (`stage-block.tsx` hiển thị `ink-block`), biến CSS đổi giá trị theo DESIGN.md › Colors; (6) giao diện mới *có vẻ* đòi đổi hành vi thì không đổi, ghi câu hỏi vào Open items; (7) story đụng bề mặt có finding trong `validation-report.md` (còn 31 medium, 32 low, không chặn) thì đọc finding đó trước khi dựng; (8) chỗ code phải restyle để khớp spine: Quản trị `TabsList` dạng pill → gạch chân; `empty-state` icon trơn → ô sunken 84px; chip và nút trang `gap-1` → 8px; dòng loại Cần xử lý muted → warning; vòng bước hiện tại `bg-btn-on-light` → lớp riêng (tối chanh).
- **Thứ tự thắng**: spine (DESIGN.md và EXPERIENCE.md) **thắng mọi mock**, kể cả `direction-ink.html`, bảng màu D (`color-themes-1.html#vD`), mẫu chữ cặp 1 (`type-specimens-1.html#p1`) và bảy mock `key-*`. Giữa spine và code: **code thắng về câu chữ, cấu trúc, dữ liệu, route và điều hướng** (không thêm sidebar, mục điều hướng, trường, fetch hay logic); **spine thắng về restyle** (màu, kiểu chữ, bo góc, viền, cỡ, biến thể nút, khoảng cách). Bảy mock màn chính vẽ đúng dữ liệu và cấu trúc của code; `direction-ink.html` chỉ còn tham chiếu phong cách; mock 3a–3c chỉ lấy hình `ticket-card`, `qr-plate`, `ticket-stamp`. Điểm mock bị bác: EXPERIENCE.md › Open items › Xung đột mock → spine thắng.
- **Người dùng chốt 15/12/2026** (ngoài các ràng buộc trên): nút chính chanh ở Dashboard BTC và Quản trị Tingee; Thành công `shown` giữ khối mực đầu màn của code, Vé đầu đè lên khối; bỏ breadcrumb topbar.
- **Hành vi kế thừa**: IA, luồng, hành vi giữ như EXP-cũ (`ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md`) cộng hành vi 01/12 (PR #132, #133) và 04/12 (PR #134) đã đồng bộ vào EXPERIENCE.md. Phần đã gỡ 01/12 không dựng: Vé của tôi, Chi tiết Vé của chủ Vé, "Chia sẻ Vé" và ảnh Story, Tài khoản Người mua và đăng nhập khi bấm "Mua", trang Token, Duyệt Closed Beta, 2FA; DESIGN đã gỡ `order-card`, `social-ticket-card`, `google-signin-button`.

**Nền token, font, logo và chế độ màu**

- UX-DR47: Thay toàn bộ token "Rạp tối" trong `app/globals.css` bằng 83 khóa `colors` của DESIGN.md (frontmatter): khóa thường là giá trị `:root` (sáng), khóa `-dark` là giá trị trong `[data-theme='dark']`, khóa không có cặp `-dark` dùng chung hai chế độ (ví dụ `on-brand`, `ink-foreground`, `ink-muted`, `ink-border`, `focus-on-brand`, `duotone-*`, `halftone-dot`, `scan-*`, `qr-module`, `qr-plate`, `scrim`). Component dẫn màu qua biến CSS hoặc utility Tailwind sinh từ biến, không viết hex rời. Không còn coral, nền ấm, bóng mềm, bo 12/18 của bộ cũ (DESIGN.md › Brand & Style), trừ `FALLBACK_PRIMARY_COLOR` của `lib/organizer/bank-link-sdk.ts` (không sửa, N13). Khóa `[ASSUMPTION]` (`hover-dark`, `input-border`, `input-border-dark`, `scan-valid`, `scan-invalid`, `chart-bar-muted-dark`, `chart-band-dark`, `chart-tooltip-dark`, `scrim`) dựng đúng giá trị spine. Pastel (`pastel-lime`, `pastel-pink`, `pastel-sky`, `pastel-peach`, `pastel-lilac`) chỉ cho `tag`; tone trạng thái (`success`, `warning`, `danger` + `-bg`) chỉ cho badge, banner, chữ trạng thái và nút phá hủy.
- UX-DR48: Ánh xạ biến shadcn trong `globals.css` đúng bảng DESIGN.md › Colors › Ánh xạ biến shadcn (sáng → tối): `--background` `{colors.page}` → `page-dark`; `--foreground` và mọi `--*-foreground` trung tính `{colors.text}` → `text-dark`; `--card`, `--popover` `{colors.surface}` → `surface-dark`; `--primary` / `--primary-foreground` `{colors.brand}` / `{colors.on-brand}` → `brand-dark` / `on-brand`; `--secondary`, `--muted` `{colors.sunken}` → `sunken-dark`; `--muted-foreground` `{colors.muted}` → `muted-dark`; `--accent` (nền hover) `{colors.hover}` → `hover-dark`; `--destructive` / `--destructive-foreground` `{colors.danger}` / `{colors.on-danger}` → `danger-dark` / `on-danger-dark`; `--border` / `--input` `{colors.border}` / `{colors.input-border}` → `border-dark` / `input-border-dark` (code đang cho `--input` trùng `--border`; nay ô nhập ≥ 3:1); `--ring` `{colors.focus}` → `focus-dark`.
- UX-DR49: Biến riêng Tickee **giữ tên, đổi giá trị** (DESIGN.md › Colors › Biến riêng Tickee): `--stage`, `--bar` = `ink` → `ink-dark`; `--stage-foreground`, `--stage-muted`, `--stage-line` = `ink-foreground`, `ink-muted`, `ink-border`; `--stage-fallback` = `duotone-mid`; `--brand-border` = `ink-accent`; `--brand-text` = `brand-text` → `brand-text-dark`; `--{success,warning,danger}-{text,subtle}` = `{tone}`, `{tone}-bg` → bản `-dark`; `--neutral-text`, `--neutral-subtle` = `muted`, `sunken`; `--scan-success`, `--scan-danger`, `--scan-foreground` = `scan-valid`, `scan-invalid`, `scan-foreground`; `--btn-on-light-bg` / `-fg` = giá trị `components.button-ink` ở cả hai chế độ (sáng `ink` / `ink-accent`, tối `text-dark` / `page-dark`; code tối đang trỏ `--primary`). Thêm biến mới: `--ink-accent`, `--focus-on-ink`, `--focus-on-brand`, `--scan-danger-foreground` (`on-scan-invalid`), `--scan-stripe`, `--scan-aim-dim`, `--pastel-*`, `--chart-*`, `--hover`, `--scrim` và `--color-*` tương ứng trong `@theme inline`. `THEME_CONFIG.themeColors` (`lib/theme.ts`) đổi thành `{colors.page}` / `{colors.page-dark}` (= `--background`), nên `meta theme-color` theo `page` / `page-dark`.
- UX-DR50: Font và thang chữ (DESIGN.md › Typography). `app/layout.tsx` nạp qua `next/font/google`: `Bricolage_Grotesque({ subsets: ['vietnamese', 'latin'], axes: ['opsz', 'wdth'], variable: '--font-display', display: 'swap' })` và `Be_Vietnam_Pro({ subsets: ['vietnamese', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' })` (code đang chỉ Be Vietnam Pro 400/500/700); thêm `--font-display` vào `@theme`, `font-optical-sizing: auto`. Các `--text-*` cũ (`display`, `headline`, `title`, `body`, `input`, `label`, `meta`, `eyebrow`, `button`, `amount`, `total`, `scan-result`, `scan-detail`, `code`) thay bằng đủ 28 token frontmatter: `display-xl`, `display`, `display-sm`, `display-xs`, `display-stat`, `display-light`, `wordmark`, `h1`, `h2`, `h3`, `title`, `body`, `body-sm`, `caption`, `caption-strong`, `eyebrow`, `label`, `button`, `button-sm`, `price`, `total`, `figure`, `figure-lg`, `stamp`, `code`, `code-sm`, `scan-result`, `scan-detail` (cỡ, nét, line-height, letter-spacing đúng frontmatter); className dùng tên cũ đổi theo. Bricolage cho display, h1–h3, giá, số liệu, tem, wordmark; Be Vietnam Pro cho thân chữ, nhãn, nút, bảng, form; Mã Đơn monospace hệ thống. Quy tắc: trộn `{typography.display-light}` (300) tối đa một lần mỗi tiêu đề, phần mảnh là `<span>` trong heading (ví dụ "Đêm nhạc Mộc *— Sài Gòn 20.12*", chỉ khi tên có " — ", A11); `tabular-nums` cho mọi tiền, số Vé, giờ, đếm ngược, mã, KPI thêm `lining-nums`; line-height display không dưới 1.0; không `overflow: hidden` khung tiêu đề (Ở, Ẩ, Ữ không bị cắt); viết hoa chỉ ở `eyebrow` (bằng CSS `text-transform` trên chuỗi helper) và nhãn nhỏ trên cuống vé; không viết hoa Bricolage cỡ lớn, không Bricolage cho thân chữ; input 16px (`{typography.body}`). Dưới `md` mọi display thu về `{typography.display-sm}` `[ASSUMPTION]`. Mock tham chiếu: `type-specimens-1.html#p1`. Cách làm (người dùng chốt 15/12): Story 12.1 giữ `text-meta`, `text-headline`, `text-amount` làm alias tạm mang giá trị mới; story bề mặt đổi tên ở file mình chạm; Story 12.14 đổi nốt và xóa alias.
- UX-DR51: Bo góc, khoảng cách, chiều sâu (DESIGN.md › Shapes, Layout & Spacing, Elevation & Depth). `@theme`: `--radius-xs` 8px, `--radius-sm` 12px, `--radius-md` 16px, `--radius-lg` 20px, `--radius-xl` 24px, `--radius-2xl` 28px, `--radius` 12px; nút shadcn `rounded-full`. Gán: `{rounded.full}` mọi nút (kể cả nút trang), tag, badge, mục sidebar, stepper, segmented, `filter-chip` và pill số, progress, tem; `{rounded.2xl}` hero, `purchase-bar`, `ticket-card`, `payment-summary`, khối landing, Dialog, cạnh trên Sheet, ô empty-state; `{rounded.xl}` thẻ Hạng vé, KPI, card, `event-card`, `key-value-card`, thẻ Quản trị (code `rounded-lg` → `{rounded.xl}`); `{rounded.lg}` ảnh trong khối, tấm QR, popover/menu, `organization-switcher`, banner, toast; `{rounded.md}` tooltip biểu đồ; `{rounded.sm}` input, Textarea, `page-size-select`, mục menu, tooltip, ô logo BTC; `{rounded.xs}` đỉnh cột biểu đồ, checkbox. Khối lồng bo nhỏ dần (28 → 20); ô nhập không pill. Spacing: thang 4px giữ; đủ 30 token `spacing` của frontmatter thành `--spacing-*`; biến đã có giữ tên, đổi giá trị `control-height` 50 → 48, `card-padding` 14 → 20, `sidebar-width` 256 → 248, `purchase-bar` 70 → 80, `content-max-landing` 1120 → 1280, `qr-plate-padding` 12 → 14; thêm `gutter-desktop` 32, `block-inset-mobile` 10, `block-padding-desktop` 56, `card-padding-sm` 16, `grid-gap` 14, `grid-gap-wide` 16, `section-landing` 40, `control-height-sm` 40, `control-height-toolbar` 44, `control-height-lg` 56, `control-height-bar` 52, `nav-item-height` 42, `topbar-height` 60, `buy-panel-width` 420, `qr-plate` 224, `ticket-notch` 28. Phẳng, không bóng mọi chế độ: `--elevation-card` = `0 0 0 1px var(--border)` cả hai chế độ (mọi `shadow-card` thành hairline, không sửa className); phân lớp page → surface → sunken + hairline `{colors.border}`; khối mực tối có viền `{colors.ink-border}`; Dialog, Sheet trên `{colors.scrim}` không bóng; thứ tự lớp: nội dung → `purchase-bar` → Sheet/Dialog → toast → `scan-result-overlay`. Xoay sticker (tem −8°, thẻ mini hero landing 3°, chip −4°) chỉ ở bề mặt Người mua và Landing, không ở Checkout và Trang Đơn (A10), không bao giờ trong Dashboard.
- UX-DR52: Logo đổi màu, **giữ hình** vé có cuống bấm lỗ (`LOGO_MARK_PATH` trong `lib/logo-mark.ts` không đổi; màu coral của `imports/logo-icon.svg` hết hiệu lực). `components/tickee/wordmark.tsx`: trên nền sáng icon và wordmark `{colors.text}`; trên khối mực hoặc ở chế độ tối icon `{colors.ink-accent}`, wordmark `{colors.ink-foreground}`; **không bao giờ logo chanh trên trắng hay nền sáng**; wordmark "tickee" chữ thường `{typography.wordmark}` (Bricolage 24/800), icon 30px (`components.wordmark`); link về `/`, tên truy cập "Tickee — Trang chủ" giữ. Favicon `app/icon.svg`: `#111209`, đổi `#D2FF3F` khi `prefers-color-scheme: dark` (theo hệ thống, không theo nút trong app). `app/apple-icon.tsx`, `app/(landing)/opengraph-image.tsx`, `app/(buyer)/e/[slug]/opengraph-image.tsx`: nền mực, icon chanh `[ASSUMPTION]`; hằng số màu thuần hiển thị (`LOGO_CORAL`, `LOGO_BRAND_TEXT`, `LOGO_STAGE` của `lib/logo-mark.ts`, hằng màu trong file OG) đổi giá trị theo token.
- UX-DR53: Chế độ tối. Cơ chế `data-theme` và hành vi kế thừa giữ nguyên (mặc định theo hệ thống; nút header đổi Sáng ↔ Tối, khách cũng thấy; lưu trên trình duyệt; tab khác đổi theo; không JS thì sáng, ẩn nút). Quy tắc DESIGN.md › Components: tham chiếu `colors.<tên>` tự dùng `-dark` nếu có cặp; khóa `*-dark` riêng bắt buộc ở chỗ chữ hay glyph chanh nằm trên nền chanh hoặc nền sáng: `purchase-bar.total-color-dark`, `wizard-stepper.current-foreground-dark`, `quantity-stepper.increment-foreground-dark`, `dashboard-sidebar.count-dark`, `filter-chip.selected-foreground-dark`, `filter-chip.count-selected-dark`, `pagination.current-foreground-dark` (không để chanh trên chanh 1.00:1). Đổi chế độ: đổi ngay, không hiệu ứng chuyển màu `[ASSUMPTION]`; khối mực thành `{colors.ink-dark}` có viền `{colors.ink-border}`; `purchase-bar` đảo chanh; `button-ink` đảo sáng; progress, tab, `segmented-control`, `filter-chip`, `pagination`, `wizard-stepper` dùng chanh; QR vẫn trắng; Màn quét không đổi. Đảo màu không đổi vị trí, kích thước, nhãn; đổi giao diện tại chỗ không mất lựa chọn (ví dụ số Vé đang chọn).

**Biến có phạm vi `data-surface` và vòng focus**

- UX-DR54: `globals.css` thêm đúng các khối biến có phạm vi của DESIGN.md › Colors › Biến có phạm vi theo bề mặt: `[data-surface="ink"], [data-surface="ink-brand"]` đặt `--foreground: var(--stage-foreground)`, `--muted-foreground: var(--stage-muted)`, `--border: var(--stage-line)`, `--brand-text: var(--ink-accent)`, `--ring: var(--focus-on-ink)`, `--accent: var(--stage-line)`, `--accent-foreground: var(--stage-foreground)`; `[data-surface="brand"], [data-theme='dark'] [data-surface="ink-brand"]` đặt `--foreground`, `--muted-foreground`, `--border`, `--brand-text` = `var(--primary-foreground)`, `--ring: var(--focus-on-brand)`; `[data-surface="scan-stop"]` đặt `--ring: var(--focus-on-ink)`. Mang `data-surface="ink"`: `event-hero`, cuống `ticket-card`, `order-success-head`, `payment-summary`, `reassurance-line`, `dashboard-topbar`, `stat-card-revenue`, `toast` (sáng), `tooltip`, `bottom-tab-bar`, `landing-hero`, `landing-stat`, thẻ mực của `landing-steps`, khung `product-demo`; `components/tickee/stage-block.tsx` (hiển thị `ink-block`) luôn mang `data-surface="ink"`. `purchase-bar` mang `data-surface="ink-brand"` (mực ở sáng, chanh ở tối chỉ bằng selector `[data-theme='dark']`, nền tối lấy `--primary`); **không** đổi giá trị tối của `--bar` (`bottom-tab-bar`, `organization-switcher` dùng chung). `landing-cta` mang `data-surface="brand"`. Thuộc tính chỉ phục vụ trình bày: CSS chọn theo nó, JS không đọc theme. Chấp nhận: control shadcn trong khối tự có chữ phụ `{colors.ink-muted}` (không `{colors.muted}` 2.85:1), chữ thương hiệu chanh (không ô-liu 2.86:1), vòng focus đúng nền, builder không chọn màu từng chỗ.
- UX-DR55: Vòng focus `components.focus-ring`: `outline` 3px, offset 3px, chỉ khi `:focus-visible`, màu lấy từ `--ring` của bề mặt; thay rule hiện có trong `globals.css` (`outline` 2px, offset 2px). Nền sáng `{colors.focus}` (tối `{colors.focus-dark}`); trong `data-surface="ink"` (hero, topbar, toast, `bottom-tab-bar`, Soát vé) và `ink-brand` ở sáng (`purchase-bar`) `{colors.focus-on-ink}`; trong `data-surface="brand"` (`landing-cta`) và `ink-brand` ở tối `{colors.focus-on-brand}`; lớp phủ "dừng lại" của Soát vé `{colors.focus-on-ink}`. Nút chanh `button-primary` trên nền thường (Dashboard, Quản trị, Dialog) lấy vòng của nền (`{colors.focus}` / `{colors.focus-dark}`), **không** `{colors.focus-on-brand}` (1.04 trên nền tối); ở tối vòng cùng màu nút nhưng lệch 3px nên đứng trên dải nền. Nội dung portal của Màn quét (`manual-lookup`, `scan-result-overlay`) tự mang `data-theme="dark"` / `data-surface="scan-stop"` để lấy đúng `--ring`. Vòng không bị thanh dính che (SC 2.4.11): `scroll-padding-bottom` = `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + safe-area (Người mua; cơ chế `--purchase-bar-clearance` giữ, tính theo 80px), `{spacing.tab-bar-height}` + safe-area (Dashboard).

**Nút và control dùng chung**

- UX-DR56: Restyle `components/ui/button.tsx` theo DESIGN.md › Components › Nút (giữ API, `loading`, `asChild`, `data-slot`): mọi nút là pill `{rounded.full}`, chữ `{typography.button}` (15/600; code đang 16/700). Biến thể: `button-primary` nền `{colors.brand}` chữ `{colors.on-brand}`; `button-ink` nền `{colors.ink}` chữ `{colors.ink-accent}`, tối nền `{colors.text-dark}` chữ `{colors.page-dark}`; `button-outline` viền 1.5px `{colors.text}`, trên mực viền `{colors.ink-foreground}` (code chưa có biến thể này: thêm variant hoặc className); `button-secondary` nền `{colors.surface}`, viền 1px `{colors.border}`, chữ `{colors.text}`, hover `{colors.hover}` (thay `shadow-card`), không dùng trên mực; `button-ghost` nền trong, chữ `{colors.text}`, hover `{colors.hover}`, trong `data-surface="ink"` chữ `{colors.ink-foreground}` hover `{colors.ink-border}` qua `--accent`; `button-destructive` nền `{colors.danger}` chữ `{colors.on-danger}`; `text-link` `{colors.brand-text}` 600, gạch dưới lệch 3px, trên mực chanh. Cỡ: mặc định `{spacing.control-height}` 48; sm `{spacing.control-height-sm}` 40 (= `h-10` của code; mock vẽ 38: dựng 40) + `{typography.button-sm}`; lg `{spacing.control-height-lg}` 56 (landing); nút trong `purchase-bar` `{spacing.control-height-bar}` 52. Trạng thái: hover sẫm hơn khoảng 8% `[ASSUMPTION]`, nhấn `scale(.98)` (thuần hình, không thay spinner hay khóa bấm lặp), disabled `opacity .4` (code `.45`), đang xử lý giữ kích thước, thay nhãn bằng spinner. Hành vi kế thừa: một nút chính mỗi vùng; thao tác mạng → spinner trong nút, giữ độ rộng, chặn bấm lặp; không disable thiếu lý do.
- UX-DR57: Ánh xạ biến thể theo bề mặt (DESIGN.md › Nút, người dùng chốt 15/12; EXPERIENCE.md › Component Patterns › Đổi tên). (a) Ngoài `app/(dashboard)/**` và `app/(admin)/**`: `primary-on-light` (mặc định của code) nhận giá trị `button-ink` qua `--btn-on-light-*`, vai trò không đổi: "Thanh toán" (`app/(buyer)/orders/[code]/order-payment.tsx`), "Mua lại" (`order-view.tsx`). Nút của `components/tickee/event-not-found.tsx` không thuộc (a): trang đó chỉ render trong Dashboard nên nút là `primary` (Quyết định 2 của spec 12.2). (b) **Trong `app/(dashboard)/**` và `app/(admin)/**`**: mọi `Button` đang dùng variant mặc định hoặc ghi `primary-on-light`, kể cả `ConfirmDialog confirmVariant="primary-on-light"`, đổi `variant` trong JSX sang `primary` → `button-primary` chanh chữ mực; ví dụ đã kiểm trong code: "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi", "Lưu"/"Thêm" trong Dialog Hạng vé và câu hỏi, "Mở lại", "Requeue", "Mở khóa" (xác nhận trong Dialog), "Liên kết tài khoản ngân hàng". `secondary` → `button-secondary` ("Lưu nháp", "Sửa", "Xóa", "Lưu" giới hạn Vé/Đơn); `ghost` → `button-ghost` ("Quay lại" của wizard, "Bỏ lọc"); `link` → `text-link`; `destructive` → `button-destructive`. `button-ink` **không** làm nút chính ở Dashboard BTC hay Quản trị Tingee (mock `key-event-wizard.html`, `key-admin.html` vẽ mực: không làm theo). Ghi chú code: `confirmVariant={view?.confirmVariant}` ở `member-dialogs.tsx`, `checker-list.tsx` nhận giá trị từ `lib/organizer/event-members-view.ts`, `lib/checkin/checker-view.ts` (giá trị trả về, không sửa lib): ánh xạ sang `primary` ở JSX hoặc trong `components/tickee/confirm-dialog.tsx` (chỉ dùng trong hai nhóm route này). (c) Soát vé: "Tra tay" (`scanner-viewport.tsx`, code `secondary`) → `button-outline` trên mực; "Check-in" của `manual-lookup.tsx` (code `primary-on-light`) → `button-primary` (nền `{colors.brand-dark}` chữ `{colors.on-brand}`). (d) `button-ink` chỉ còn cho hành động mạnh thứ hai theo spine: "Thanh toán", "Mua lại" của Người mua; nút `landing-cta`; nút `purchase-bar` ở tối. (e) `button-outline`: "Chia sẻ" trong `event-hero`, "Tra tay", "Xem cách hoạt động" (landing; code đang `ghost` + viền); không làm hành động chính. (f) **Cũng đổi sang `primary`** (người dùng chốt 15/12, EXPERIENCE.md › `button-primary`): nút chính các trang Đăng nhập, Quên mật khẩu, Đăng ký, Đồng ý dữ liệu, Chính sách dữ liệu, Nhận quyền Owner (`app/(public)/**`), `/e/{slug}/report`, "Bật camera", "Thử lại" ở `app/(checkin)/events/[eventId]/camera-step.tsx`, và nút chính của bốn hộp dùng chung `components/tickee/change-password-dialog.tsx`, `reauth-dialog.tsx`, `event-access-revoked-dialog.tsx`, `removed-from-organization-dialog.tsx` ở mọi nơi chúng mở.
- UX-DR58: Ô nhập `components.input` (Input, Textarea, Select, Combobox: `components/ui/input.tsx`, `textarea.tsx`, `combobox.tsx`, `components/tickee/text-field.tsx`, `field-error.tsx`): nền `{colors.surface}`, viền 1px `{colors.input-border}` (≥ 3:1), `{rounded.sm}`, cao `{spacing.control-height}` 48 (hàng công cụ danh sách Đơn: ô tìm, ô chọn Sự kiện `{spacing.control-height-toolbar}` 44 như code), chữ `{typography.body}` 16px (iOS không tự zoom, không hạ); nhãn `{typography.label}` đặt phía trên; focus là vòng focus; lỗi = viền `{colors.danger}` + dòng `{typography.caption}` có icon (không chỉ màu); disabled nền `{colors.sunken}`. **Textarea có giới hạn ký tự** ("Lý do" khi Khóa, Mở khóa, Hủy Sự kiện ở Quản trị; mock `key-admin.html` 2a, 2b): cao theo `rows` của code (4 dòng ≈ 128px), padding 11×14; ngay dưới là chuỗi của code "Bắt buộc, từ 5 đến 500 ký tự · n/500" `{typography.caption}` `{colors.muted}` `tabular-nums`, **không đổi màu** khi thiếu hay vượt; lỗi là dòng riêng; hành vi giữ (đếm sau khi bỏ khoảng trắng đầu/cuối, lỗi chỉ sau khi gõ hoặc rời ô, `aria-describedby` tới gợi ý và lỗi). `otp-input` (`app/(public)/quen-mat-khau/reset-form.tsx`): 6 ô vuông `{spacing.control-height}`, kiểu ô như input, số `{typography.h3}`; code giữ một ô kiểu input (spec 12.3), câu hỏi ở EXPERIENCE.md › Open items Q13. Checkbox (`components/ui/checkbox.tsx`) 20px, `{rounded.xs}`, khi chọn nền mực tích chanh (tối ngược lại) `[ASSUMPTION]`. Radio của Checkout giữ native, vùng chạm ≥ 44px như code.

**Khối, thẻ, badge, tag, banner, empty-state, dialog, toast**

- UX-DR59: `ink-block` và `duotone-image`. `ink-block` (`components.ink-block`, file `stage-block.tsx` giữ tên): nền `{colors.ink}`, chữ `{colors.ink-foreground}`, chữ phụ `{colors.ink-muted}`, nhấn `{colors.ink-accent}`, `{rounded.2xl}`, tối viền 1px `{colors.ink-border}`, luôn `data-surface="ink"`; khung không tương tác, không bấm nguyên khối; mỗi khối tô chanh tối đa một số liệu hoặc một từ khóa, cộng eyebrow; hai khối mực không liền nhau, ngoại lệ duy nhất là Vé đầu đè 30px lên `order-success-head`. `duotone-image` (`components.duotone-image`, thuần CSS trên `<img>` đang có; `alt`, `onError` → fallback giữ; `event-image-picker` giữ nguyên): khung nền `{colors.duotone-highlight}`; `<img>` `grayscale(1) contrast(1.1)` + `mix-blend-mode: multiply`; `::before` `{colors.duotone-shadow}` + `mix-blend-mode: lighten`; `::after` halftone `radial-gradient({colors.halftone-dot} 1px, transparent 1.6px)` 5×5px `multiply`, không nhận chuột, `aria-hidden`; không có ảnh hoặc ảnh lỗi: `linear-gradient(160deg, {colors.duotone-mid}, {colors.ink} 70%)` + halftone `[ASSUMPTION]`, bố cục không đổi; `{rounded.lg}`. Ảnh Sự kiện trên bề mặt Người mua luôn qua `duotone-image`; không đặt chữ trên ảnh duotone `.55`. Duotone là CSS, không tải thêm ảnh (Trang Sự kiện dưới 2 giây trên 4G).
- UX-DR60: `tag` và `status-badge`. `tag`: cao 26px, `{rounded.full}`, `{typography.caption-strong}`, chữ `{colors.text}` trên pastel, màu xoay vòng lime → pink → sky → peach → lilac trong một dải `[ASSUMPTION]`; trong `landing-marquee` cao 34px; thuần hiển thị (không focus, không bấm, không mang nghĩa trạng thái, ngoài thứ tự Tab); chỉ hiện khi có dữ liệu thật (hiện chỉ danh sách tĩnh của Landing). `status-badge` (`components/tickee/status-badge.tsx`, `tone.ts`): cao 24px, `{rounded.full}`, `{typography.caption-strong}`, chấm 6px `currentColor` trước chữ, luôn có chữ; tone success `{colors.success}`/`{colors.success-bg}`, warning, danger, neutral `{colors.muted}`/`{colors.sunken}`, accent `{colors.on-brand}`/`{colors.brand}` (chưa trạng thái nào dùng, N5). **Gán tone giữ như code**: Đơn `ORDER_STATUS_BADGE` (`lib/reporting/overview.ts`): "Đã thanh toán" success, "Chờ thanh toán" warning, "Cần xử lý" danger, "Hết hạn" · "Đã hủy" · "Đã hoàn tay" neutral; Vé `TICKET_STATUS_BADGE` (`ticket-card.tsx`): "Hợp lệ" success, "Đã check-in" neutral, "Đã hủy" danger; Quản trị (`lib/admin/moderation.ts`, `event-report-detail.tsx`): "Chờ xử lý" warning, "Đã xử lý" neutral, "Bị khóa" danger. Nhãn khác của mock 4a ("Đang mở bán", "Hết vé", "Chưa mở bán") chỉ minh họa.
- UX-DR61: `status-banner` và `offline-banner`. `status-banner` (`status-banner.tsx`, `status-banner-stack.tsx`): `{rounded.lg}`, tiêu đề `{typography.label}`, chi tiết `{typography.body-sm}`, màu theo tone của `status-badge`; icon 20px, **mỗi tone một hình**: success tích tròn, warning tam giác, danger bát giác, neutral i tròn. Hành vi kế thừa nguyên: quy tắc đóng, tối đa 2 + "+N thông báo", `aria-live="polite"`, thứ tự theo `STATUS_NOTICE_PRIORITY` của code (banner Token vẫn còn), Người mua chỉ thấy banner trạng thái Sự kiện. Đổi trạng thái đổi cả màu lẫn icon (ví dụ "Bị khóa, Đã hủy" danger bát giác → "Đã hoàn tay mọi Đơn." neutral i tròn). `offline-banner` (`offline-banner.tsx`): nền `{colors.warning-bg-dark}` chữ `{colors.warning-dark}` (Màn quét luôn tối), dính trên cùng; hành vi kế thừa (hiện ngay khi mất mạng, không đóng tay, tự ẩn, camera dừng).
- UX-DR62: `toast`, `tooltip`, `popover-menu`. `toast` (Sonner, `components/ui/sonner.tsx`): khối mực nhỏ nền `{colors.ink}` chữ `{colors.ink-foreground}`, nút hành động `{colors.ink-accent}` (bấm được bằng bàn phím), icon lỗi `{colors.danger-dark}`, tối nền `{colors.surface-dark}`, `{rounded.lg}`; vị trí, thời gian giữ như code; lỗi chặn luồng hiện tại chỗ, không bằng toast. `tooltip` (`components/ui/tooltip.tsx`): nền `{colors.ink}` chữ `{colors.ink-foreground}`, `{rounded.sm}`, `{typography.caption}`. `popover-menu` (DropdownMenu, Popover, Command: `dropdown-menu.tsx`, `popover.tsx`, `command.tsx`, `account-menu.tsx`): nền `{colors.surface}`, viền 1px `{colors.border}`, `{rounded.lg}`, padding 6, mục cao 40px bo `{rounded.sm}`, hover `{colors.hover}`; mục destructive chữ danger, đặt cuối sau separator.
- UX-DR63: `dialog`, `sheet`, `ConfirmDialog` (`components/ui/dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `components/tickee/confirm-dialog.tsx`). Dialog: nền `{colors.surface}`, `{rounded.2xl}`, padding `{spacing.card-padding}`, rộng tối đa 448 (`max-w-md`), trên `{colors.scrim}` không bóng; tiêu đề `{typography.h3}`, mô tả `{typography.body}` muted; nút "Đóng" (X) tròn `{spacing.icon-button}` góc phải trên. **Footer xếp dọc như code** (`DialogFooter` và `AlertDialogFooter` đều là cột): nút xác nhận ở trên rộng hết, nút hủy `button-secondary` rộng hết ở dưới; phá hủy `button-destructive`, xác nhận thường `button-primary`. Sheet: nền `{colors.surface}`, bo hai góc trên `{rounded.2xl}`, tay nắm 36×4 chỉ trang trí (không kéo-để-đóng, N8), đóng bằng nút, Esc, chạm `{colors.scrim}`. **`ConfirmDialog` là `Dialog`, không phải `AlertDialog`**, dùng cho mọi hộp xác nhận của Quản trị và nhiều hộp của Dashboard (kể cả "Hủy Sự kiện?" ở Sự kiện › Cài đặt); chỉ restyle, giữ hành vi: focus đầu là trường đầu tiên khi có (ô "Gõ tên Sự kiện để xác nhận", Textarea "Lý do", radio đối tượng), không có trường thì nút đầu footer; đang chạy không đóng được, nút xác nhận quay spinner, lỗi hiện `status-banner` danger trong hộp; `asForm` Enter xác nhận. Kế thừa: một tầng modal, Esc đóng, trả focus về nút mở; `AlertDialog` cho thao tác phá hủy focus ban đầu ở nút an toàn. Dialog giữ giữa màn ở mọi cỡ màn như code, không thành `sheet` dưới `md` (Quyết định 2 của spec 12.3; câu hỏi ở EXPERIENCE.md › Open items).
- UX-DR64: `empty-state` và skeleton. `empty-state` (`components/tickee/empty-state.tsx`, code đang vẽ icon trơn 40px không ô): thêm ô minh họa 84px nền `{colors.sunken}` bo `{rounded.2xl}` chứa icon lucide 40px `{colors.muted}` nét 1.5; tiêu đề `{typography.title}`, mô tả `{typography.body-sm}` rộng tối đa 340px; tối đa một nút; câu và biến thể nút theo code (Tổng quan BTC, Đơn hàng BTC trống: `button-secondary` "Xem Sự kiện"; chỗ code dùng nút chính: `button-primary` sm). Mock `key-admin.html` 4; `key-btc-orders.html` 4a, 4b; `key-btc-overview.html` 2. Skeleton (`components/ui/skeleton.tsx`): khối `{colors.sunken}`, cùng bo góc với phần tử thật, theo bố cục thật (Trang Sự kiện: hero `{rounded.2xl}` + 2 thẻ Hạng vé `{rounded.xl}`; Dashboard: lưới KPI và bảng; Tổng quan BTC: hàng KPI với ô Doanh thu rộng gấp đôi + khối biểu đồ); giữ nhịp mờ shadcn, giảm chuyển động → đứng yên `[ASSUMPTION]`.
- UX-DR65: `tabs` gạch chân (`components/ui/tabs.tsx`, code đang là dải pill `bg-muted`, mục chọn `bg-card`; áp cho `TabsList` của Quản trị `admin-console.tsx` và bảy tab Sự kiện `event-tabs.tsx`): restyle chỉ bằng className, bỏ nền dải, thêm đường chia 1px `{colors.border}` dưới dải; tab đang chọn chữ `{colors.text}` 700, vạch 4px bo trên đè lên đường chia, vạch `{colors.ink}` ở sáng, `{colors.ink-accent-dark}` ở tối `[ASSUMPTION]`; mục khác `{colors.muted}` 500, cao ≥ 40px, `{typography.body-sm}`; giữ Radix (phím mũi tên, `aria-selected`), tab thiếu quyền ẩn; đổi tab ≤ 150ms. Mock `key-admin.html` 1, 5.
- UX-DR66: `progress-bar` và `countdown-chip`. `progress-bar` (`components/tickee/progress-bar.tsx`): track `{colors.sunken}`, phần đầy `{colors.ink}` (tối `{colors.brand-dark}`), cao 8px, `{rounded.full}`; thuần hiển thị, luôn kèm số dạng chữ ("87 / 170"); thanh mini trong ô bảng 48×6. `countdown-chip` (`components/tickee/countdown-chip.tsx`): viền 1.5px, `{rounded.full}`, `{typography.label}`, `tabular-nums`; trên mực viền và chữ `{colors.ink-accent}`, trên nền sáng viền và chữ `{colors.text}`; **không đổi đỏ, không nhấp nháy** `[ASSUMPTION]`; hành vi kế thừa (theo `serverNow`; về 0 → "Đang xác nhận thanh toán"; trình đọc màn hình chỉ nghe mốc 5 và 1 phút).

**Header, Landing và Trang Sự kiện**

- UX-DR67: `site-header` (`components/tickee/site-header.tsx`, dùng ở layout `(public)`; từ 29/12/2026 layout `(buyer)` của luồng mua vé không còn header): nền `{colors.page}`, logo `components.wordmark` theo nền; bên phải đúng các nút code đang có: nút icon đổi giao diện tròn `{spacing.icon-button}` viền 1px (`theme-toggle.tsx`) + `button-secondary` sm ("Đăng nhập" của khách, dành cho BTC và Thành viên; hoặc menu tài khoản, không còn "Vé của tôi"). **Không dựng** nút Chia sẻ ở header (N6). Trang Đăng nhập, Quên mật khẩu, Đăng ký, Đồng ý dữ liệu, Chính sách dữ liệu, Nhận quyền Owner (`app/(public)/dang-nhap`, `quen-mat-khau`, `dang-ky`, `dong-y`, `chinh-sach-du-lieu`, `nhan-quyen-owner`): cường độ tiết chế, `site-header` + `input` + `otp-input` + nút theo UX-DR56–58; chưa có mock.
- UX-DR68: `event-hero` (`app/(buyer)/e/[slug]/event-hero.tsx`; mock `direction-ink.html` 2a–2c, chỉ tham chiếu phong cách): một khối mỗi trang, `ink-block` `data-surface="ink"`, padding `{spacing.block-inset-mobile}`, cách mép màn `{spacing.block-inset-mobile}` dưới `lg` (gần tràn viền, vẫn lộ bo góc); ảnh (màu gốc từ 29/12/2026; trước đó qua `duotone-image`, nay chỉ là nền khi chưa có ảnh) cao 210px trên mobile, trên desktop chiếm nửa trái cao tối thiểu 440px; eyebrow `{typography.eyebrow}` chanh là chuỗi helper ngày giờ viết hoa bằng CSS (không định dạng "20.12" của mock); tiêu đề `{typography.display-sm}` mobile, `{typography.display}` desktop, phần mảnh xuống dòng khi tên có " — "; meta `{typography.body-sm}`, icon trong tròn chanh 22px; địa chỉ gạch dưới chanh 2px (mở Google Maps như code); hàng BTC ngăn bằng đường `{colors.ink-border}`: avatar chanh, tên, `button-outline` "Chia sẻ" (Web Share API, fallback sao chép + toast như code). **Không dựng**: tag loại Sự kiện (Q4), dòng "Khách mời", "Vé của tôi" ở header 2c; vòng focus ô-liu trên mực của 2c bị bác (dùng `{colors.focus-on-ink}`).
- UX-DR69: `ticket-tier-row` và `ticket-tier-row-unavailable` (`app/(buyer)/e/[slug]/ticket-tiers.tsx`): nền `{colors.surface}` (trên desktop thẻ nằm trong panel trắng nên nền `{colors.page}`), viền 1px `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding-sm}`, cách nhau `{spacing.stack}`; trái là tên `{typography.label}`, giá `{typography.price}` tabular, tình trạng chỗ `{typography.caption}` muted; phải là stepper; chỉ stepper tương tác. **Đang chọn** (số lượng > 0): viền 2px `{colors.text}`. **Sắp hết** (≤ 10): "Còn N vé" `{colors.brand-text}` 700. **Hết vé**: nền trong suốt, viền **nét đứt** 1px `{colors.border}`, tên và giá muted, giá gạch ngang 2px, pill "Hết vé" nền `{colors.sunken}` thay stepper. **Chưa mở bán**: như Hết vé nhưng giá không gạch, nhãn hai dòng "Chưa mở bán" + giờ mở (chuỗi như code). **Đã đóng bán**: như Chưa mở bán, không giờ. Viền đứt + chữ, không chỉ màu; thẻ không focus. Hành vi kế thừa ("Còn N vé" chính xác, cập nhật khi tải và khi quay lại tab).
- UX-DR70: `quantity-stepper` (`components/tickee/quantity-stepper.tsx`): track pill `{colors.sunken}` padding 4, nút tròn `{spacing.stepper-button}` 34 nền `{colors.surface}`, số 16px 600 `tabular-nums`; nút "+" còn tăng được: nền `{colors.ink}` glyph `{colors.ink-accent}`, tối nền `{colors.text-dark}` glyph `{colors.page-dark}` (không glyph chanh trên nền sáng 1.05:1); nút hết bấm được mất nền đậm, glyph muted `[ASSUMPTION]`, cách tắt nút giữ như code. Hành vi kế thừa: bắt đầu 0; "+" chặn tại min(còn lại, giới hạn Vé/Đơn) kèm dòng giải thích; nhãn "Giảm/Tăng số vé {Hạng vé}".
- UX-DR71: `purchase-bar` (`components/tickee/purchase-bar.tsx`; Trang Sự kiện mock `direction-ink.html` 2a/2b, Checkout mock `key-checkout.html` C1 sáng, C2 tối, C3 desktop): mang `data-surface="ink-brand"`, `{rounded.2xl}`, cao `{spacing.purchase-bar}` 80 + safe-area. **Sáng**: khối mực; trái "2 × Vé thường" (`{typography.caption}` `{colors.ink-muted}`) và tổng `{typography.total}` `{colors.ink-accent}` tabular; phải `button-primary` cao `{spacing.control-height-bar}`; vòng focus `{colors.focus-on-ink}`. **Tối: đảo thành khối chanh** nền `{colors.brand-dark}`, chữ và tổng `{colors.on-brand}`, nút `button-ink`, vòng focus `{colors.focus-on-brand}`; không có chữ hay vòng chanh trên thanh chanh. Dưới `lg` nổi dính đáy, cách hai mép `{spacing.block-inset-mobile}`, nội dung chừa đáy bằng `--purchase-bar-clearance`; từ `lg` nằm tĩnh trong panel "Chọn vé" (Trang Sự kiện) hoặc trong luồng ngay dưới dòng Chính sách dữ liệu (Checkout). Hành vi kế thừa: tổng cập nhật tức thì; chưa chọn → nút tắt + "Chọn vé để tiếp tục"; miễn phí → "Miễn phí"/"Đăng ký"; mọi Hạng vé hết → giữ vị trí và chiều cao, chỉ chữ "Hết vé"; "Mua"/"Đăng ký" đi thẳng Checkout; ở Checkout "Tổng · N vé" + "Gửi Đơn" (0đ: "Đăng ký").
- UX-DR72: Bố cục và trạng thái Trang Sự kiện `/e/{slug}` (`app/(buyer)/e/[slug]/page.tsx`, `loading.tsx`, `not-found.tsx`, `app/(buyer)/layout.tsx`; từ 29/12/2026 không header): dưới `lg` một cột lề `{spacing.gutter-mobile}`, thẻ Hạng vé cách nhau `{spacing.stack}`, giữa các khối `{spacing.section}`; `md`–`lg` cột giữa `{spacing.content-max-buyer}`, thanh nổi đáy (kế thừa `[ASSUMPTION]`); từ `lg` lưới `1fr {spacing.buy-panel-width}` khoảng 24px, cột trái hero chia đôi ảnh/chữ rồi thẻ "Giới thiệu" và "Lưu ý" (tiêu đề `{typography.h3}`), cột phải panel "Chọn vé" (`{typography.h2}`) dính khi cuộn chứa `purchase-bar` trong luồng. Tạm ngừng bán, Ẩn, Bị khóa, Đã hủy, Đã kết thúc: `status-banner` ngay **dưới** `event-hero`, không lồng vào khối mực, câu theo EXP-cũ. Không tìm thấy (slug sai hoặc Nháp): `empty-state` riêng của `app/(buyer)/e/[slug]/not-found.tsx` (không nút), không dùng `components/tickee/event-not-found.tsx` (chỉ render trong Dashboard). Tải: skeleton hero + 2 thẻ Hạng vé. Báo cáo Sự kiện `/e/{slug}/report` (`app/(public)/e/[slug]/report/report-form.tsx`): `input`, nút theo UX-DR57; chưa có mock.
- UX-DR73: `event-card` (`components.event-card`): nền `{colors.surface}`, `{rounded.xl}`, ngày `{colors.brand-text}`, tên `{typography.h3}`, giá `{typography.price}` tabular. Ví dụ trên Landing: ảnh `duotone-image` cao 200, thân padding 16×18, ngày `{typography.eyebrow}` ô-liu, địa điểm caption muted, chân thẻ giá + "Còn 70 vé"; chỉ minh họa: không bấm, không hover, không focus, ngoài thứ tự Tab. Dashboard (lưới thẻ Sự kiện `/btc/{orgId}`: `organization-home.tsx`; `assigned-events.tsx`; `quet-ve/scan-event-picker.tsx`): kế thừa quy tắc lưới 14/12, ảnh chỉ hiện nếu thẻ đang có ảnh, là ảnh gốc 16:9 `object-cover` (N7 chốt 29/12/2026: không duotone; trước đó: qua `duotone-image`, chờ xác nhận); badge theo `status-badge`.
- UX-DR74: `landing-header` (`app/(landing)/layout.tsx`, `SiteHeader compact`): phẳng trên nền trang, cao 84px, bỏ header nổi bo tròn nền mờ của bộ cũ; liên kết `{typography.body-sm}` 500; bên phải đúng nội dung code (`components.landing-header`): "Đăng nhập" (khách, `button-secondary` sm) hoặc menu tài khoản, nút đổi giao diện; **không thêm CTA** (Q10; nút "Đăng ký Closed Beta" của mock 1 không dựng); dính hay không giữ như code (A12). Khung Landing: tối đa `{spacing.content-max-landing}` 1280, lề `{spacing.gutter-desktop}`; nhịp sáng → mực → sáng → mực → chanh, cách nhau `{spacing.section-landing}`; lưới 4 cột khoảng `{spacing.grid-gap-wide}`, 1–2 cột trên mobile, CTA xếp chồng; tối đa một khối chanh lớn mỗi trang. Mock `direction-ink.html` mock 1 (chỉ phong cách).
- UX-DR75: `landing-hero`, `landing-marquee`, `product-demo` (`app/(landing)/page.tsx`, `product-demo.tsx`, `landing-cta.tsx`). `landing-hero`: `ink-block` `data-surface="ink"`, lưới `1.25fr 1fr`, cao tối thiểu 600, padding `{spacing.block-padding-desktop}`; eyebrow chanh; tiêu đề `{typography.display-xl}` trộn mảnh–đậm, một từ tô `{colors.ink-accent}`; đoạn dẫn 18/1.6 `{colors.ink-muted}` rộng tối đa 560; nút `button-primary` lg (CTA theo tài khoản của `LandingCta`: "Bắt đầu bán vé", "Vào dashboard", "Vào Sự kiện được giao", "Vào trang làm việc") + `button-outline` lg "Xem cách hoạt động"; cột phải minh họa sản phẩm `aria-hidden`: thẻ mini xoay 3°, chip chanh xoay −4°, nghiêng tĩnh. `landing-marquee`: nhãn "Phù hợp với" + dải `tag`; chỉ restyle tag, chuyển động giữ như code (chạy vòng 36 giây, rê chuột dừng, bản lặp ẩn với trình đọc màn hình, giảm chuyển động → tĩnh; Q9). `product-demo`: tab theo `segmented-control` (tablist trên nền sáng), khung `ink-block`; hành vi 14/12 giữ (ARIA tabs, tự chuyển 6 giây, dừng khi hover/focus/chọn, không tự chuyển khi giảm chuyển động; Q9).
- UX-DR76: `landing-stat`, `landing-cta`, footer (người dùng chốt 15/12: restyle, không thêm section). `landing-stat`: 4 thẻ mực rời của code (`data-slot="landing-stat"`, giữ móc) gộp thành **một** `ink-block` padding 40×48, 4 cột, số `{typography.display-stat}` `{colors.ink-accent}`, đơn vị `{typography.display-light}` 28px sáng, mô tả `{typography.body-sm}` `{colors.ink-muted}`; thuần hiển thị, không đếm chạy; câu chữ giữ như code. `landing-cta` (khối cuối, code là `StageBlock` mực với `LandingCta variant="primary"`): đổi sang nền `{colors.brand}`, chữ `{colors.on-brand}`, `data-surface="brand"`, padding 48×56, `{rounded.2xl}`, tiêu đề `{typography.display}` mực có phần chữ mảnh, nút `button-ink` cao 60px; CTA theo tài khoản và câu chữ giữ như code. Footer caption muted. **Không dựng**: section `landing-steps` và lưới `event-card` ví dụ (code không có).

**Checkout và Trang Đơn**

- UX-DR77: Checkout `/e/{slug}/checkout` (`app/(buyer)/e/[slug]/checkout/page.tsx`, `checkout-order-form.tsx`; mock `key-checkout.html` C1 sáng, C2 tối, C3 desktop): một cột căn giữa tối đa `{spacing.content-max-buyer}` ở mọi cỡ màn; đầu trang là tên Sự kiện một dòng `{typography.body-sm}` muted **trên** thẻ `<h1>` "Tóm tắt Đơn" `{typography.h2}`; không khối mực tóm tắt Sự kiện, không ảnh. `checkout-summary`: thẻ sáng `{colors.surface}`, hairline `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding}`; tiêu đề "Vé đã chọn" `{typography.title}` + `text-link` "Sửa lựa chọn" (về Trang Sự kiện giữ lựa chọn); mỗi Hạng vé một dòng ngăn hairline; chân thẻ "Tổng · N vé" caption muted + tổng `{typography.total}` tabular. Form Người mua theo `input`, lỗi tại trường (viền + caption có icon); thứ tự, câu chữ, bắt buộc, tự điền, cuộn tới lỗi đầu tiên không bị `purchase-bar` che giữ như EXPERIENCE.md › Form Checkout; lỗi không thuộc trường là khối `role="alert"` ngay trên `purchase-bar`, "Thử lại" `button-secondary`; form chưa tải → skeleton một khối, tải lỗi → `status-banner` danger "Chưa tải được form mua" + "Thử lại". **Khối mực duy nhất của Checkout là `purchase-bar`**: không `payment-summary`, `recipient-trust-block`, `reassurance-line`; không sticker hay tag (A10).
- UX-DR78: Trang Đơn chờ thanh toán `/orders/{code}?k=…` (`app/(buyer)/orders/[code]/order-payment.tsx`, `components/tickee/recipient-trust-block.tsx`, `reassurance-line.tsx`; mock `key-checkout.html` P1). Thứ tự trên xuống như code: tên Sự kiện → `payment-summary` → `recipient-trust-block` → link "Chính sách hoàn vé" (`sheet`) → dòng trạng thái → "Thanh toán" → cuối màn "Tickee không giữ tiền của bạn". `payment-summary`: `ink-block` căn giữa chứa "Số tiền cần trả" `{colors.ink-muted}`, số tiền `{typography.figure-lg}` `{colors.ink-accent}` tabular, `countdown-chip` "Giữ chỗ còn mm:ss", "Mã Đơn" + mã `{typography.code}`; **không QR thanh toán**. **"Thanh toán" là `button-ink`** rộng hết cột, nằm **ngoài** khối mực. `recipient-trust-block`: thẻ `{colors.surface}` `{rounded.xl}`, ô icon mực 40px chứa khiên chanh, chữ nhấn `{typography.title}`. `reassurance-line` (thay dòng chờ khi chờ lâu ~2 phút, `aria-live="polite"`): `ink-block` nhỏ padding 14 `{rounded.xl}`, icon khiên chanh, `{typography.body-sm}`, câu của code "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại."; `recipient-trust-block` nằm giữa nó và `payment-summary` nên hai khối mực không liền nhau. Ba khối này chỉ ở Trang Đơn chờ thanh toán. Chấp nhận: `recipient-trust-block`, "Tiền chuyển thẳng cho…" và "Tickee không giữ tiền của bạn" thấy được không cần cuộn trên màn 375×667.
- UX-DR79: Trạng thái khác của Trang Đơn (`order-view.tsx`, `order-entry.tsx`): Đang xác nhận: `countdown-chip` hiện "Đang xác nhận thanh toán", ẩn nút "Thanh toán"; Chưa tạo được link: "Thử lại" (`button-secondary`) thay nút "Thanh toán"; Mất mạng: dòng "Mất kết nối — vé vẫn được gửi qua email."; Hết hạn: `status-banner` warning "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" (`button-ink`) + "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn."; Đang kiểm tra ("BTC đang kiểm tra thanh toán" + liên hệ BTC), Đã hủy: `ink-block` và `status-banner` theo code; Không có mã truy cập: `empty-state` icon thư "Mở đơn bằng link trong email xác nhận" + "Link trong email Tickee gửi cho bạn khi đặt vé có mã riêng để mở đơn này." (không chuyển sang đăng nhập; câu giữ, N11); Mã truy cập sai, Đơn không có: `empty-state` "Không tìm thấy Đơn này." + "Kiểm tra lại link trong email xác nhận.". Cột giữa `{spacing.content-max-buyer}`; chưa có mock cho các trạng thái này.
- UX-DR80: `order-success-head` và ba trạng thái Thành công + màn "Sự kiện đã kết thúc" (`app/(buyer)/orders/[code]/order-success.tsx`; mock `key-order-success.html` 1 `shown` sáng, 2 `email`, 3 `pending`, 4 tối). **Giữ khối mực của code, chỉ đổi token**: `ink-block` căn giữa, padding 20, `{rounded.2xl}`; wordmark trên mực; icon 24px `{colors.ink-accent}` trong tròn 48px nền `{colors.ink-border}` (`shown`, `pending`: tích; `email`: thư; đã kết thúc: không icon); tên Sự kiện `{typography.body-sm}` `{colors.ink-muted}`; `<h1>` `{typography.h2}` `{colors.ink-foreground}`; dòng email `{typography.body-sm}` `{colors.ink-muted}`. `shown` (`data-tickets="shown"`): `h1` "Vé của bạn đã sẵn sàng!", "Đã gửi Vé tới {email}", khối chừa đáy để **thẻ Vé đầu đè 30px** lên mép dưới; dưới thẻ "Mã QR vé chỉ hiện trên trang này một lần. Sau khi rời trang, hãy mở email gửi tới {email} để lấy mã." → Mã Đơn; trượt `ticket-rise` 560ms (mỗi thẻ trễ hơn thẻ trước) + rung nhẹ **chỉ khi** `data-celebrate="true"`, giảm chuyển động → hiện ngay, không rung. `email` (`data-tickets="email"`): `h1` "Mã QR vé đã gửi tới email của bạn" + "Mở email gửi tới {email} để lấy Mã QR vé khi vào cổng."; dưới khối câu "Mã QR vé chỉ hiện trên trang này một lần, ngay sau khi thanh toán. Không thấy email? Kiểm tra hộp thư rác hoặc liên hệ {BTC}."; không trượt, không rung, không nút gửi lại. `pending`: như `shown` về khối đầu, rồi `status-banner` neutral "Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút.". Đã kết thúc: khối không icon, `h1` "Sự kiện đã kết thúc", không Vé, không QR, không rung, cuối màn Mã Đơn. Cả bốn: khối đầu `aria-live="polite"`, `h1` nhận focus khi mount. **Không dựng** thanh chanh "Vé của bạn đã sẵn sàng!" của mock khung 1, 4.
- UX-DR81: `ticket-card` (`components/tickee/ticket-card.tsx`; chỉ còn ở Thành công `shown` và `/xem-ve`; mock `key-order-success.html` 1 sáng, 4 tối; `direction-ink.html` 3a–3c chỉ lấy hình): vỏ `{colors.surface}` `{rounded.2xl}`; **chỉ vẽ dữ liệu `TicketCard` đang nhận**: tên Sự kiện, Hạng vé, "Vé k/N", giờ, Người mua (Thành công), địa điểm và badge trạng thái (chỉ `/xem-ve`, khi code truyền), Mã QR vé; **không** ảnh Sự kiện, **không** lưới meta 2 cột, **không** dòng mã Vé. Cuống: `ink-block` padding 18×20, nền mực trơn hoặc lớp fallback không ảnh của `duotone-image` ở `opacity ≤ .15` (`ticket-card.stub-image-max-opacity`), `aria-hidden`, không nhận chuột; trên xuống: eyebrow chanh = giá trị "Thời gian" (chuỗi helper, viết hoa bằng CSS); tên Sự kiện `{typography.display-xs}` có phần mảnh khi tên có " — "; "{Hạng vé} · Vé k/N" `{typography.label}` ("· Vé k/N" `{colors.ink-muted}`, tabular); meta một cột "Người mua" (nhãn caption viết hoa `{colors.ink-muted}`, giá trị `{colors.ink-foreground}` 600), thêm "Địa điểm" khi code truyền. Răng cưa nét đứt 2px `{colors.border}` thụt 22px, hai lỗ tròn `{spacing.ticket-notch}` màu nền trang khoét mép trái/phải đúng chỗ răng cưa (`aria-hidden`). Vùng QR nền surface: nhãn "Mã QR vé · đưa cho CTV ở cổng" (`{typography.label}` muted) **trên** `qr-plate`, không dòng mã hay hàng Người mua dưới QR. Nhiều Vé xếp dọc (`<ol aria-label="Vé của bạn">`), không vuốt, chấm phân trang, "Chia sẻ vé", "Tải ảnh Story", "Vé khác trong Đơn". Vé đầu đè `order-success-head`: sáng vỏ giữ hairline `{colors.border}` làm mép `[ASSUMPTION]`; tối vỏ viền 1px, cuống `{colors.ink-dark}` viền `{colors.ink-border}`, thêm viền tách 3px `{colors.page-dark}` (`box-shadow: 0 0 0 3px`), chỉ CSS.
- UX-DR82: `qr-plate`, `ticket-stamp` và Vé qua link cũ `/xem-ve` (`components/tickee/qr-plate.tsx`, `app/(buyer)/xem-ve/shared-ticket.tsx`). `qr-plate`: `{colors.qr-module}` trên `{colors.qr-plate}` mọi chế độ, không đảo màu, không đặt trên mực hay chanh, `{rounded.lg}`, cạnh tấm tối thiểu `{spacing.qr-plate}` 224px (ảnh 200 + đệm 2 × `{spacing.qr-plate-padding}`). Đã check-in (chỉ `/xem-ve`): cuống `saturate(.2)`, QR `opacity .18`; `ticket-stamp` pill nền `{colors.ink}` chữ `{colors.ink-accent}` `{typography.stamp}` xoay −8° đặt giữa tấm QR, `aria-hidden` khi badge đã nói (A5), không animation; badge "Đã check-in" tone neutral trên thẻ; giờ chỉ khi dữ liệu có (N9); không dòng "Cổng chính · Lan soát", không "Tải ảnh Story". `/xem-ve` giữ Screen Wake Lock; một cột `{spacing.content-max-buyer}`.

**Soát vé (Check-in tại cổng)**

- UX-DR83: `scanner-screen` (`app/(checkin)/layout.tsx`, `checkin-event-screen.tsx`, `checkin-header.tsx`, `camera-step.tsx`, `no-access-screen.tsx`; mock `key-checkin.html` 1–6): **luôn nền `{colors.ink}`** mọi chế độ: layout `(checkin)` đặt `data-theme="dark"` cục bộ (thuộc tính hiển thị, A4) rồi phủ nền mực `[ASSUMPTION]`; nút đổi giao diện vẫn đổi theme của app, Màn quét không theo. Header giữ như code: tên Sự kiện `{typography.h3}`, "Đã check-in k/N" (nhãn caption `{colors.ink-muted}`, số `{typography.total}` tabular), menu tài khoản; **không** `checkin-progress` theo Hạng vé. Các màn trước camera ("Bật camera", bị từ chối quyền, không mở được camera, hết quyền "Bạn không còn quyền soát vé cho Sự kiện này.") nền mực, chữ `{colors.ink-foreground}`, câu chữ và nút kế thừa. Toàn màn, dọc, mọi cỡ màn như điện thoại; nút "Tra tay" và trạng thái ở nửa dưới trong tầm ngón cái. "Bật camera", "Thử lại" là `button-primary` (UX-DR57 f). `meta theme-color` riêng cho Màn quét (A4): **không dựng**, vì `THEME_SCRIPT` trong `lib/theme.ts` là logic; giữ theo `THEME_CONFIG` như code.
- UX-DR84: `scanner-viewport` (`components/tickee/scanner-viewport.tsx`): khung ngắm vuông viền 3px `{colors.ink-accent}`, `{rounded.xl}`; camera ngoài khung phủ `{colors.scan-aim-dim}` (đen 28%, như code), **không** `{colors.scrim}` 60% như mock khung 1; "Tra tay" là `button-outline` trên mực (viền và chữ `{colors.ink-foreground}`), cố định vùng ngón cái; `offline-banner` dính trên cùng; mất mạng khung ngắm "Camera tạm dừng · tự thử lại". Hành vi kế thừa: camera liên tục, đọc được mã → khóa quét tới khi kết quả đóng, kết quả hiện dưới 1 giây, giữ màn hình sáng.
- UX-DR85: `scan-result-overlay` (`components/tickee/scan-result-overlay.tsx`): phủ toàn màn trên mọi lớp, gốc lớp phủ mang `data-theme="dark"` (portal ra `body`); trình bày đổi theo `data-tone` đang có (`success` · `neutral` · `danger`), `ScanTone` và ánh xạ trong `lib/checkin/scan-view.ts` **không sửa**, chuỗi không đổi. Tiêu đề `{typography.scan-result}` 40/44 (code 32px), cỡ lỏng `clamp(32px, 10vw, 40px)`, `hyphens: none`, `overflow-wrap: normal` (thay `wrap-break-word` trên tiêu đề) để "Bạn vừa check-in" một dòng ở màn rộng 390px (48px gãy "check-/in"; mock khung 5 vẽ 48: không làm theo); dòng dưới `{typography.scan-detail}`; icon 128px (`size-32`, code `size-24`), mỗi nhóm một hình. Kênh liếc chính là **độ sáng + sọc + hình icon + tiêu đề**, màu là kênh phụ. Nhịp kế thừa: `aria-live="assertive"`, hiện ngay (giữ fade 150ms hiện có), lỗi mạng/5xx khi quét không hiện phủ màu.
- UX-DR86: Bốn kết quả (EXPERIENCE.md › Check-in tại cổng; mock `key-checkin.html` 2–5). `OK` (`success`, `scan-result-valid`): nền sáng trơn `{colors.scan-valid}`, chữ và icon `{colors.scan-foreground}`, tích tròn, "Thành công" / "{tên} · Vé k/N · {Hạng vé}", bíp nhẹ, tự đóng 1500ms. `RECENT` (`neutral`): nền `{colors.ink-foreground}`, chữ và icon i tròn 128px `{colors.ink}`, "Bạn vừa check-in Vé này", im lặng, tự đóng 1500ms (A2, `[ASSUMPTION]`). `ALREADY` (`danger`, `scan-result-used`): **cùng hình `scan-result-invalid`** (đỏ, sọc, X bát giác), "Đã check-in" / "lúc HH:MM · bởi {người}", âm cảnh báo, chạm để đóng; **hổ phách và đồng hồ trong tam giác: không dựng (Q1)**. `INVALID` (`danger`, `scan-result-invalid`): nền `{colors.scan-invalid}` phủ sọc 45° `repeating-linear-gradient(45deg, transparent 0 12px, {colors.scan-stripe} 12px 24px)` toàn màn, chữ, icon và viền nút `{colors.on-scan-invalid}`, X trong bát giác, "Vé không hợp lệ" / lý do, âm cảnh báo, chạm để đóng; mang `data-surface="scan-stop"`. Nút "Chạm để quét tiếp" trên lớp đỏ: chữ và viền `{colors.on-scan-invalid}`, focus sẵn, vòng `{colors.focus-on-ink}`. Chấp nhận: "cho vào" sáng trơn và "dừng lại" đỏ tối có sọc cách nhau 4.10 về độ sáng (mù đỏ 6.03, mù lục 3.30).
- UX-DR87: `manual-lookup` (`components/tickee/manual-lookup.tsx`; mock `key-checkin.html` 6): `sheet` tối, `SheetContent` mang `data-theme="dark"` (portal), lớp phủ `{colors.scrim}`; ô tìm `input` tự focus, nhãn "SĐT hoặc email Người mua"; kết quả: tên `{typography.title}` + meta caption; "Check-in" là **`button-primary`** (nền `{colors.brand-dark}` chữ `{colors.on-brand}`; code `primary-on-light`, đổi biến thể, không đổi hành vi); hàng đã check-in không có nút; không hiện Mã QR vé.

**Dashboard BTC**

- UX-DR88: `dashboard-topbar` (`components/tickee/dashboard-shell.tsx` `data-slot="dashboard-header-bar"`, `site-header.tsx` `compact`; mock `key-btc-overview.html` 1, 3): thanh `{colors.ink}` `data-surface="ink"`, cao `{spacing.topbar-height}` 60, trải hết chiều ngang, padding ngang 24; chứa đúng những gì header đang có. Trái: wordmark (icon chanh, chữ `{colors.ink-foreground}`), **không breadcrumb**. Phải: menu tài khoản `button-ghost` sm trên mực: icon lucide `CircleUserRound` + email (không có thì số điện thoại) cắt `truncate`, **không avatar chanh**; menu portal theo theme của app; nút đổi giao diện tròn `{spacing.icon-button}` viền 1px `{colors.ink-border}` **sát mép phải**. **Không dựng** số dư Token (Q3). "Bỏ qua đến nội dung" vẫn là focus đầu tiên. Dashboard BTC và Quản trị Tingee chỉ dùng mực ở topbar (Dashboard thêm `stat-card-revenue`); ngoài nút chính, mục đang chọn, cột biểu đồ chỉ đen, trắng, xám; không xoay phần tử.
- UX-DR89: `dashboard-sidebar`, `nav-badge`, `organization-switcher` (`components/tickee/dashboard-sidebar.tsx`, `nav-badge.tsx`, `organization-switcher.tsx`): sidebar từ `lg` nền `{colors.surface}`, rộng `{spacing.sidebar-width}` 248, viền phải 1px, padding 18×14; mục theo `NAV_SECTIONS` (Tổng quan · Sự kiện · Đơn hàng · Cần xử lý · Thành viên · Tài khoản nhận tiền; Tổng quan và Đơn hàng chỉ Owner); mục nav pill cao `{spacing.nav-item-height}` 42, `{typography.body-sm}` 500, icon lucide muted, hover `{colors.hover}`; **mục đang chọn pill `{colors.brand}`, chữ và icon `{colors.on-brand}` 700 + `aria-current="page"`** (chanh không là chỉ báo duy nhất). Pill đếm "Cần xử lý": nền `{colors.ink}` chữ `{colors.ink-accent}`; tối nền `{colors.hover-dark}`, viền 1px `{colors.input-border-dark}`, chữ chanh (không `ink-dark`, trùng nền); real-time, tên truy cập "Cần xử lý, {n} mục". **Không dựng** "Quét vé" dưới nav (Q2); không Token, không chân "Closed Beta". `organization-switcher`: viền 1px `{colors.border}`, `{rounded.lg}`, padding 10×12, ô logo BTC 34px nền sunken `{rounded.sm}`, tên `{typography.label}`, vai trò caption muted; hành vi kế thừa. Vùng nội dung từ `lg`: padding trên 24px, ngang `{spacing.gutter-desktop}`; `md`–`lg` sidebar thu icon (kế thừa `[ASSUMPTION]`).
- UX-DR90: `bottom-tab-bar` (`components/tickee/bottom-tab-bar.tsx`, dưới `md`, chỉ Dashboard BTC): nền `{colors.ink}` `data-surface="ink"`, chữ `{colors.ink-muted}`, mục chọn `{colors.ink-accent}` với pill chanh làm nền phía sau icon mực `[ASSUMPTION]` + `aria-current`, cao `{spacing.tab-bar-height}` 64; mục Sự kiện · Cần xử lý · Quét vé · Thêm theo quyền ("Thêm" mở `sheet` chứa Tổng quan, Đơn hàng, Thành viên, Tài khoản nhận tiền); chỉ một mục thì ẩn thanh; nội dung chừa đáy `{spacing.tab-bar-height}` + safe-area. Quét vé vẫn chỉ ở đây như `NAV_SECTIONS`.
- UX-DR91: `page-heading` (`components/tickee/page-heading.tsx`): eyebrow `{typography.eyebrow}` `{colors.muted}` như code (tên BTC, "Quản trị Tingee"…), không breadcrumb; tiêu đề `{typography.h1}` có phần mảnh, **dưới `md` thu về `{typography.h2}`** (`page-heading.title-mobile`), giữ `wrap-break-word`; hàng meta (badge + `{typography.body-sm}` muted) và nút bên phải chỉ khi trang đang có: phụ `button-secondary` sm, chính `button-primary` sm ("Tạo Hạng vé" mock 4a chỉ minh họa). Tổng quan BTC và Đơn hàng BTC: eyebrow tên BTC, không nút; Tổng quan BTC đặt `segmented-control` khoảng thời gian bên phải tiêu đề.
- UX-DR92: `segmented-control` (khoảng thời gian Tổng quan BTC, `app/(dashboard)/btc/[orgId]/tong-quan/organization-dashboard.tsx`; cùng quy tắc cho `product-demo`): track `{colors.sunken}`, cao 36px, mỗi mục rộng tối thiểu 44px, `{rounded.full}`, `{typography.caption-strong}`; **mục chọn nền `{colors.ink}` chữ `{colors.ink-foreground}`**, tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`; không dùng nền `surface` cho mục chọn (1.21:1). Hành vi giữ như code: **7 ngày · 30 ngày · 90 ngày**, mặc định 30 (không phải "7 · 14 ngày · Tất cả" của mock); `role="group"` "Khoảng thời gian", mỗi nút `aria-pressed`; áp cho cả trang (KPI, biểu đồ, Sự kiện bán chạy, Đơn gần đây), không nằm trong card biểu đồ; URL `?ngay=7`/`?ngay=90` qua `history.replaceState`, giá trị lạ → 30; đổi khoảng giữ số cũ tới khi số mới về, không skeleton.
- UX-DR93: `stat-card`, `stat-card-revenue` và lưới KPI (`components/tickee/stat-card.tsx`; `organization-dashboard.tsx`; `su-kien/[eventId]/event-overview.tsx`; mock `key-btc-overview.html` 1–4). `stat-card`: `{colors.surface}`, viền 1px `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding}`, cao tối thiểu 150; nhãn `{typography.body-sm}` muted; giá trị `{typography.figure}` tabular + lining, đơn vị ("/ 240") `{typography.display-light}` 24px muted; chân thẻ caption, `progress-bar` hoặc `text-link`. `stat-card-revenue`: `ink-block` `{rounded.xl}`, giá trị `{typography.figure-lg}` `{colors.ink-accent}`; một thẻ mỗi màn, ô đầu, rộng nhất; tối: surface tối có viền, số vẫn chanh; dòng so kỳ trước trên mực luôn `{colors.ink-foreground}`. Lưới Tổng quan BTC: hàng 1 bốn cột đều từ `lg` (hai cột dưới `lg`; dưới `md` Doanh thu chiếm cả hàng), "Doanh thu" chiếm hai cột (≈ `2fr 1fr 1fr`) cạnh "Đơn đã thanh toán", "Vé đã bán"; hàng 2 ba cột từ `sm` (một cột dưới `sm`): "Tỉ lệ check-in" (kèm `progress-bar` "12/40 Vé · mọi Sự kiện", chưa có Vé → "—"), "Đơn chờ thanh toán" (link "Xem các Đơn này"), "Cần xử lý" (chỉ khi có quyền; > 0 "Xử lý ngay", 0 "Không có gì cần xử lý"); khoảng `{spacing.grid-gap}`. Dòng so kỳ trước: mũi tên + chữ + "so với kỳ trước", tăng ↗ `{colors.success}`, giảm ↘ `{colors.danger}`, "0%" gạch ngang muted, kỳ trước 0 → "Mới" (↗) hoặc "Chưa có số liệu kỳ trước" (không mũi tên). Đổi giá trị không nhấp nháy, không đếm chạy (A9).
- UX-DR94: `revenue-chart` (`app/(dashboard)/btc/[orgId]/tong-quan/revenue-chart.tsx`): card tiêu đề `{typography.title}` "Doanh thu theo ngày", **không phụ đề khoảng ngày**; dưới tiêu đề câu của code "Rê chuột hoặc chạm vào cột để xem từng ngày." `{typography.caption}` muted `aria-hidden`; vùng vẽ cao 230px; trục y caption muted căn phải; đường đáy 1.5px `{colors.chart-axis}`; lưới hairline `{colors.chart-grid}`; cột `{colors.chart-bar}` bo hai góc trên `{rounded.xs}`, mép trên 2px `{colors.chart-bar-edge}` (`inset 0 2px 0`) ở sáng, tối không cần mép; cột đang trỏ viền mực 2px bao quanh + nhãn ngày đậm; dải hover `{colors.chart-band}`; tooltip `{colors.chart-tooltip}` padding 10×14 `{rounded.md}`, giá trị `{typography.h3}` chanh; một chuỗi, so sánh dùng `{colors.chart-bar-muted}` có mép. Hành vi 14/12 giữ nguyên (chọn theo vị trí ngang con trỏ, tooltip đi theo và lật, chạm/kéo cảm ứng, bảng dữ liệu ẩn cho trình đọc màn hình, đủ số ngày, ngày không Đơn là cột 0, ẩn khi trang trống).
- UX-DR95: "Đơn gần đây" và trạng thái Tổng quan BTC (`organization-dashboard.tsx`; mock `key-btc-overview.html` 1–4). Card "Đơn gần đây" (cả Tổng quan Sự kiện): `text-link` "Xem tất cả Đơn" ở đầu card, **không mũi tên**; mỗi hàng giữ trường của code (Tổng quan BTC: Người mua, mã Đơn · Sự kiện · số Vé · giờ caption muted), số tiền tabular + `status-badge` Đơn tone theo `ORDER_STATUS_BADGE`. Đang tải: skeleton hàng KPI (ô Doanh thu rộng gấp đôi) + khối biểu đồ; lỗi: `status-banner` danger "Chưa tải được số liệu" + "Thử lại". BTC chưa có Đơn (mock 2): hàng KPI **vẫn hiện** với "0đ", "0", "Chưa có số liệu kỳ trước", "Tỉ lệ check-in" "—"; biểu đồ, Sự kiện bán chạy, Đơn gần đây thay bằng một `empty-state` "Chưa có số liệu bán vé." + "Khi có Đơn đầu tiên, doanh thu và biểu đồ sẽ hiện ở đây." + "Xem Sự kiện" (`button-secondary`). Khoảng đang chọn không bán: biểu đồ toàn cột 0; "Chưa có Sự kiện nào bán được Vé trong khoảng này."; "Chưa có Đơn nào.". Không phải Owner: `empty-state` của khung chỉ-Owner (`owner-only.tsx`), câu theo code, không gọi API. Số liệu tự tải lại 60 giây và khi quay lại tab; đổi tại chỗ, không highlight.
- UX-DR96: Sự kiện · 7 tab (`app/(dashboard)/btc/[orgId]/su-kien/[eventId]/`; Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Thành viên · Cài đặt; tab theo UX-DR65). Tổng quan Sự kiện (`event-overview.tsx`): KPI hai cột từ `md`, ba cột từ `lg` như code; `stat-card-revenue` ô đầu (doanh thu chỉ Đơn Đã thanh toán, real-time); thẻ "Cần xử lý" dùng khung `stat-card`, giữ link "Mở tab Đơn, lọc Cần xử lý"; bảng "Vé theo Hạng vé" theo `data-table`, cột Hạng vé tên đậm + giá caption, cột Đã bán có thanh mini, **không thêm cột doanh thu** (Q7). Tab Check-in: `checkin-progress` (`checkin-progress.tsx`) mỗi Hạng vé một hàng: tên, "87 / 170" tabular, `progress-bar`. Bị khóa, Đã hủy → Đã hoàn tay mọi Đơn: banner danger (bát giác) → neutral (i tròn). Sự kiện › Cài đặt "Hủy Sự kiện" (`cancel-event-section.tsx`): `ConfirmDialog` trên `{colors.scrim}`, `{rounded.2xl}`, `button-destructive`, focus ban đầu ở ô gõ tên Sự kiện. Mock tham chiếu phong cách `direction-ink.html` 4a, 4b; tab Đơn theo UX-DR100.
- UX-DR97: `data-table` (`components/ui/table.tsx`; `orders-table.tsx`, `organization-orders.tsx`, bảng Quản trị; mock `key-btc-orders.html` 1, 3b, 5; `key-admin.html` 1, 3): header không nền `{typography.caption-strong}`; hàng ngăn hairline `{colors.border}`; ô `{typography.body-sm}`; **hàng không hover** (`row-hover: none`, code `hover:bg-transparent`, hàng không bấm được; chỉ nút Mã Đơn ở bảng Đơn hay `text-link` "Xem chi tiết" ở bảng báo cáo là chỗ bấm; bôi đen email, SĐT không mở `sheet`); số căn phải `tabular-nums`; Mã Đơn `{typography.code-sm}`; dòng phụ Cần xử lý (`review-line`, `reviewItemLine` của code: "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ", "Thanh toán trùng"…) dưới badge Đơn: `{typography.caption}` `{colors.warning}` (code đang `text-meta` muted: restyle); tiến độ trong ô thanh mini 48×6; chân bảng là `pagination`. Dưới `md` bảng thành danh sách thẻ, mỗi thẻ Đơn là một nút mở `sheet` như code. Không thêm cột.
- UX-DR98: `filter-chip` (chip trạng thái danh sách Đơn, `order-filter-chip` trong `su-kien/[eventId]/orders-toolbar.tsx`; Đơn hàng BTC và tab Đơn; mock `key-btc-orders.html` 1, 2a, 3a, 5): pill cao 40px từ `md`, 44px dưới `md` (như code), padding 0 10px, `{typography.label}`, khoảng giữa chip **8px** (code `gap-1` → 8px); tắt nền `{colors.sunken}` chữ `{colors.text}`; hover nền `{colors.border}` (tối `{colors.hover-dark}`), không dùng `{colors.hover}` (trùng `sunken`); bật (`aria-pressed="true"`) nền `{colors.ink}` chữ `{colors.ink-foreground}` 700 + icon tích 16px trước nhãn, tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`; pill số cao 20, rộng tối thiểu 20, padding 0 6px, `{typography.caption-strong}` tabular, nền `{colors.surface}` chữ `{colors.muted}`, đếm bằng 0 nét 400; trên chip bật nền `{colors.ink-border}` chữ `{colors.ink-foreground}` (tối nền `{colors.on-brand}` chữ `{colors.brand-dark}`); dưới `md` một hàng cuộn ngang. Chip "Tất cả · Đã thanh toán · Chờ thanh toán · Cần xử lý · Hết hạn · Đã hủy · Đã hoàn tay", số theo ô tìm và Sự kiện, như code.
- UX-DR99: `pagination` và `page-size-select` (`components/tickee/pagination.tsx`; mock `key-btc-orders.html` 1, 2b, 3b): hàng chân ngăn bảng bằng hairline, padding 12×20; trái "Hiển thị 21–40 trong 128 Đơn" `{typography.body-sm}` muted tabular; phải `page-size-select` rồi nút trước · số trang · sau. Nút trang `button-secondary` tròn 40×40, `{typography.label}` tabular, khoảng giữa nút **8px** (code `gap-1` → 8px); trang đang xem (`aria-current="page"`) nền `{colors.ink}` chữ `{colors.ink-foreground}` 700 (tối `{colors.brand-dark}` / `{colors.on-brand}`), không viền riêng; nút trước ở trang đầu và sau ở trang cuối `opacity .4`, **vẫn giữ chỗ**; "…" `{colors.muted}` rộng 24 `aria-hidden`; dưới `sm` "Trang k/N" (`{typography.label}` tabular) thay dãy số. `page-size-select` ("Mỗi trang" 10 · 20 · 50, `<select>` native, không đổi sang popover): cao 40, rộng 76, nền `{colors.surface}`, viền 1px `{colors.input-border}`, `{rounded.sm}`, `{typography.body}` 16px tabular, chevron 16px `{colors.muted}` bên phải (`appearance: none`), nhãn "Mỗi trang" `{typography.caption}` `{colors.muted}` đứng trước. Hành vi giữ như code (tối đa 7 ô, URL, về trang 1 khi đổi bộ lọc, `aria-busy`).
- UX-DR100: Đơn hàng BTC `/btc/{orgId}/don-hang` và tab Đơn của Sự kiện (`don-hang/organization-orders.tsx`, `su-kien/[eventId]/orders-tab.tsx`, `orders-toolbar.tsx`, `orders-results.tsx`, `order-sheet.tsx`; mock `key-btc-orders.html` 1–5): hàng công cụ cùng card với bảng: `filter-chip` (hàng 1), ô tìm `input` 44 có icon kính lúp + nút "Xóa ô tìm" khi có chữ, "Tìm" `button-secondary` 44, ô chọn "Tất cả Sự kiện" (Đơn hàng BTC; `<select>` native như `input`, 44, rộng 256 từ `md`), "Xuất CSV" (tab Đơn, 44), "Bỏ lọc" `button-ghost` 44 chỉ khi đang lọc; bảng theo UX-DR97, chân theo UX-DR99; bấm Mã Đơn (bảng) hoặc cả thẻ (dưới `md`) mở `sheet` chi tiết. Trống: `empty-state` "Chưa có Đơn nào." + "Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây." + "Xem Sự kiện"; lọc không khớp: "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" (cả hai `button-secondary` như code); lỗi: `status-banner` danger "Chưa tải được danh sách Đơn" + "Thử lại"; không phải Owner: khung chỉ-Owner. **Không thêm cột, nút hay bộ lọc nào ngoài code.**
- UX-DR101: `wizard-stepper` (`components/tickee/wizard-stepper.tsx`; mock `key-event-wizard.html` 1–3, 4 dưới `md`, 5 tối): từ `md` vòng tròn 28px chứa số `{typography.label}` `tabular-nums` + tên bước `{typography.caption-strong}` (bước hiện tại `{colors.text}`, khác `{colors.muted}`). **Bước hiện tại** nền `{colors.ink}` số `{colors.ink-accent}`; **tối nền `{colors.brand-dark}` số `{colors.on-brand}`**: code tô bằng `bg-btn-on-light` (tối thành nền sáng), nên cần **lớp CSS riêng** trong `globals.css` (ví dụ `[data-slot="wizard-stepper"] [data-state="current"]`), không đổi `data-state`, `aria-current="step"`. **Bước xong**: nền `{colors.success-bg}` + icon tích 16px `{colors.success}` (tối `success-bg-dark` / `success-dark`), chữ "(đã xong)" `sr-only` giữ. **Bước sắp tới**: nền `{colors.sunken}` số `{colors.muted}`. Nối bằng hairline 1px `{colors.border}` rộng 24 (40 từ `lg`). **Dưới `md`**: một dòng "Bước k/N · Tên bước" `{typography.label}` `{colors.text}`, không vòng tròn, `aria-current="step"`. Thuần hiển thị, không bấm để nhảy bước.
- UX-DR102: Wizard tạo, thiết lập Sự kiện (`su-kien/event-wizard.tsx`, `event-info-form.tsx`, `ticket-types-editor.tsx`, `ticket-type-dialogs.tsx`, `purchase-form-editor.tsx`, `read-only-purchase-form.tsx`, `components/tickee/purchase-form-preview.tsx`, `event-image-picker.tsx`, `publish-panel.tsx`; mock `key-event-wizard.html` 1–5): cấu trúc như code, 4 bước. Hàng hành động: "Quay lại" `button-ghost` bên trái (từ bước 2), bên phải "Lưu nháp" `button-secondary` + "Tiếp" **`button-primary`**; "Thêm Hạng vé", "Thêm câu hỏi" `button-primary` sm; "Sửa", "Xóa", "Lên", "Xuống" `button-secondary` sm (tắt `opacity .4`). Lỗi tại ô như `input` (mock 1: "Giờ kết thúc phải sau giờ bắt đầu."), ở lại bước; từ bước 2 `h1` là tên Sự kiện (UX-DR91). Hàng Hạng vé: tên `{typography.body}` 600, "giá · số suất", dòng "Bán từ … đến …" `{typography.body-sm}` muted tabular; **không badge "Chưa mở bán"**. Ô ảnh bìa hiện **ảnh gốc**, không `duotone-image` (A6). Xem trước Form mua chỉ đọc: ô như `input`, không vào thứ tự Tab, radio theo `radio-filter` › Xem trước; chữ ba trường mặc định giữ như code (N14). Không còn điều kiện Closed Beta; "Mở bán" tắt với Sự kiện có phí khi chưa liên kết tài khoản nhận tiền (hành vi code).
- UX-DR103: `radio-filter` (radio native trong `fieldset`, như code; mọi radio của Dashboard và Quản trị: bộ lọc "Chờ xử lý / Tất cả" tab Báo cáo, đối tượng trong "Khóa Sự kiện hoặc BTC?", radio bản xem trước Form mua; mock `key-admin.html` 1, 2b; `key-event-wizard.html` 3, 5): không đổi thành chip hay `segmented-control`. Hàng nhãn `{typography.body}`, vùng chạm ≥ 44px (`min-h-11`), khoảng 8px dọc · 16px ngang; `legend` giữ như code (bộ lọc: `sr-only` "Lọc nhóm báo cáo"). Vòng 20px chỉ CSS trên `input` (`appearance: none` + viền + chấm `radial-gradient`): chưa chọn viền 1.5px `{colors.input-border}` nền `{colors.surface}`; chọn viền 2px `{colors.text}` + chấm 10px `{colors.text}`; tối tự thay `-dark`. **Tắt** (đối tượng "Đang bị khóa"): viền `{colors.border}`, nền `{colors.sunken}`, nhãn giữ màu chữ, dòng lý do `{typography.body-sm}` muted bên dưới. **Xem trước** (`disabled`): viền `{colors.input-border}` nền `{colors.sunken}`, nhãn `{colors.text}`, **không** `opacity .4`. Hành vi: mũi tên chuyển lựa chọn; đổi lựa chọn bộ lọc là đổi danh sách, không bấm thêm nút.
- UX-DR104: Cần xử lý `/btc/{orgId}/can-xu-ly` (`can-xu-ly/review-queue-list.tsx`, `review-item-sheet.tsx`, `review-actions.tsx`, `match-dialog.tsx`, `event-filter-chip.tsx`): `needs-action-row` nền `{colors.surface}` `{rounded.xl}`, badge warning, mã `{typography.code-sm}`, Người mua, số tiền tabular; số tiền lệch `{colors.danger}` luôn đi cùng chữ "Lệch số tiền · …"; mở `sheet` chi tiết; nút theo UX-DR57 (`match-dialog.tsx` `confirmVariant="primary-on-light"` → `primary`). Hành vi kế thừa; chưa có mock.
- UX-DR105: Tài khoản nhận tiền `/btc/{orgId}/tai-khoan-nhan-tien` (`tai-khoan-nhan-tien/*.tsx`; chưa có mock): chưa liên kết: thẻ "Tài khoản nhận tiền" "BTC chưa liên kết tài khoản ngân hàng nào." + `button-primary` "Liên kết tài khoản ngân hàng" (`link-account-button.tsx`, code `primary-on-light` → `primary`); đang liên kết: nút bận, trình đọc màn hình nghe "Đang liên kết tài khoản, hoàn tất trong cửa sổ ngân hàng.", xong `toast` "Đã liên kết {ngân hàng} •••• {4 số cuối}."; liên kết chưa xong: `status-banner` danger dưới nút + "Thử lại", câu theo nguyên nhân như code; đã liên kết: mỗi tài khoản một thẻ (`{rounded.xl}`), mặc định xếp đầu, ô chữ tắt ngân hàng, `status-badge` neutral "Mặc định" kèm "Đơn mới nhận tiền vào tài khoản này.", `status-badge` danger "Không nhận được tiền", "•••• 1234 · CHỦ TÀI KHOẢN", "Mã VA" + nút sao chép, "Đặt làm mặc định" `button-secondary` sm, "Hủy liên kết"; cuối danh sách `button-secondary` "Thêm tài khoản"; từ 3 tài khoản: ô tìm + `filter-chip` "Tất cả · Mặc định · Không mặc định · Không nhận được tiền" + chip ngân hàng; `dialog` "Hủy liên kết tài khoản này?" ("Hủy liên kết" / "Giữ tài khoản"). Chưa mở được tài khoản nhận tiền: khối thông báo thay nút liên kết, `input` số điện thoại, "Thử lại" `button-secondary`, câu như code. Cửa sổ liên kết ngân hàng của nhà cung cấp **không restyle**; chỉ nhận màu nút từ `--primary` (thành chanh, N13).
- UX-DR106: Các bề mặt Dashboard còn lại, chưa có mock, chỉ restyle qua token và component: trang đích `/btc` và lưới Sự kiện `/btc/{orgId}` (`event-card`, `status-badge`, `empty-state`); Thành viên `/btc/{orgId}/thanh-vien` (`member-accounts.tsx`, `member-account-form.tsx`, `reset-password-dialog.tsx`, `credential-result.tsx`: `data-table`, `popover-menu`, `dialog`; nút `primary-on-light` → `primary`); Quét vé chọn Sự kiện `/btc/{orgId}/quet-ve` (`scan-event-picker.tsx`: `event-card`, `empty-state`, nút → `primary`); Cài đặt BTC ẩn `/btc/{orgId}/cai-dat` (`empty-state`; route còn, không thêm vào điều hướng); `member-accounts`, `member-account-form`, `event-members`, `checkin-progress` kế thừa hành vi. `dialog` giữ giữa màn ở mọi cỡ màn như code (Quyết định 2 của spec 12.3).

**Quản trị Tingee**

- UX-DR107: Khung Quản trị (`app/(admin)/layout.tsx`; mock `key-admin.html` 1, 5): **không sidebar, không `bottom-tab-bar`**, không thêm mục điều hướng; topbar `dashboard-topbar` mực tràn ngang (code dùng cùng `SiteHeader` nằm trong cột `max-w-6xl`: restyle để thanh tràn ngang, nội dung topbar thẳng cột 1152); nội dung một cột tối đa 1152px (`max-w-6xl`), lề `{spacing.gutter-mobile}` → 32px từ `md`; nhãn "Quản trị Tingee" giữ ở eyebrow của `page-heading`, không thêm vào topbar; chỉ đổi JSX/className của `layout.tsx`. Mực chỉ ở topbar; chanh chỉ ở nút chính; desktop.
- UX-DR108: `/admin` (`admin-console.tsx`, `event-reports.tsx`, `dead-letter-jobs.tsx`, `suspended-payment-services.tsx`; mock `key-admin.html` 1, 4, 5): `page-heading`; `tabs` gạch chân "Tạm ngừng bán · Dead-letter · Báo cáo" (UX-DR65); mỗi tab là card (`{colors.surface}`, hairline, `{rounded.xl}`, code `rounded-lg`) chứa `data-table`; tab Báo cáo có `radio-filter` "Chờ xử lý" (mặc định) / "Tất cả" trên bảng; trạng thái nhóm `status-badge` warning "Chờ xử lý" / neutral "Đã xử lý", Sự kiện hay BTC bị khóa có badge danger "Bị khóa" dưới tên; "Xem chi tiết" `text-link` mở `/admin/bao-cao/{eventId}`; "Mở lại", "Requeue" trong bảng `button-primary` sm. Danh sách rỗng: `empty-state` trong card thay bảng, ô sunken 84px + icon cờ, "Chưa có báo cáo nào." + mô tả theo bộ lọc ("Chờ xử lý": "Báo cáo mới của Người mua sẽ hiện ở đây. Chọn “Tất cả” để xem cả nhóm đã xử lý."; "Tất cả": "Báo cáo của Người mua sẽ hiện ở đây."), **không nút**. Tối: topbar mực tối, vạch tab chanh, "Mở lại" `button-primary` chanh tối (không bản `button-ink` đảo sáng của mock khung 5).
- UX-DR109: Chi tiết báo cáo `/admin/bao-cao/{eventId}` (`bao-cao/[eventId]/event-report-detail.tsx`, `organization-events.tsx`; mock `key-admin.html` 3): "Quay lại" `text-link` có mũi tên (về tab Báo cáo); thẻ "Xử lý báo cáo": `status-badge` + dòng đếm `{typography.body-sm}` muted tabular, "Đánh dấu đã xử lý" `button-secondary`, "Khóa" và "Hủy Sự kiện" `button-destructive`; hai `key-value-card` "Sự kiện", "BTC" (code `Card` + `Row`): `{colors.surface}` hairline `{colors.border}` `{rounded.xl}` padding `{spacing.card-padding}`, tiêu đề `{typography.title}`, mỗi cặp là cột `dt` `{typography.body-sm}` `{colors.muted}` cách 4px trên `dd` `{typography.body}` (`wrap-break-word`), các cặp cách `{spacing.stack}`; `dd` có thể chứa `status-badge` danger "Bị khóa", giờ tabular, `text-link` đường dẫn công khai mở tab mới kèm chữ ẩn "(mở tab mới)"; nút của thẻ "Mở khóa Sự kiện", "Mở khóa BTC" `button-secondary` dưới danh sách; card bảng "Báo cáo" và "Nhật ký khóa".
- UX-DR110: Hộp xác nhận Quản trị (`bao-cao/[eventId]/moderation-dialogs.tsx`, `dead-letter-jobs.tsx`, `suspended-payment-services.tsx`; mock `key-admin.html` 2a "Hủy Sự kiện?" Story 7.5, 2b "Khóa Sự kiện hoặc BTC?"): mọi hộp là `ConfirmDialog` (UX-DR63) trên scrim, nêu hậu quả, footer xếp dọc; "Khóa Sự kiện hoặc BTC?": `radio-filter` chọn đối tượng (đối tượng đang bị khóa tắt kèm "Đang bị khóa", mặc định chọn đối tượng còn khóa được) + Textarea "Lý do" có bộ đếm (UX-DR58); "Hủy Sự kiện?" (Sự kiện đang bị khóa): Textarea "Lý do" có bộ đếm, focus đầu ở Textarea; nút xác nhận Khóa / Hủy Sự kiện `button-destructive` tắt (`opacity .4`) tới khi lý do hợp lệ (riêng Hủy Sự kiện: thêm điều kiện số liệu xem trước đã tải), mang `aria-describedby` trỏ dòng gợi ý; nút xác nhận "Mở lại", "Requeue", "Mở khóa", "Đánh dấu đã xử lý" `button-primary` rộng hết (`confirmVariant="primary-on-light"` → `primary`). Không theo nút mực của mock.

**Chuyển động**

- UX-DR111: Chuyển động tiết chế (DESIGN.md › Chuyển động, EXPERIENCE.md › Interaction Primitives; thời lượng `[ASSUMPTION]`): hover và nhấn 120–150ms `ease-out`; `sheet` và `dialog` 200–250ms; `toast` 200ms; đổi `tabs` ≤ 150ms; `scan-result-overlay` hiện ngay (giữ fade 150ms hiện có); đổi theme không hiệu ứng. **Giữ như code** (chuyển động đang có là hành vi): animation Landing trong `globals.css` (marquee chạy vòng, hiện dần khi cuộn `Reveal`, glow, bob, sweep, caret, rise), `product-demo` tự chuyển tab 6 giây, `ticket-rise` 560ms (A8), rung Thành công `shown`, tooltip biểu đồ; gỡ hay rút chờ Q9 / A8. **Không thêm** parallax, animation lặp mới, chuyển động trang trí, đếm số chạy, nhấp nháy khi KPI đổi, highlight Đơn mới; sticker nghiêng tĩnh. Giữ rule `prefers-reduced-motion: reduce` tắt mọi animation và transition: kết quả quét hiện tức thì, Vé không trượt, không rung, `product-demo` không tự chuyển, skeleton đứng yên.

**Accessibility và tương phản (áp dụng cho mọi story Epic 12)**

- UX-DR112: Tương phản theo DESIGN.md › Colors › Tương phản đã kiểm (WCAG 2.x: chữ ≥ 4.5:1, UI ≥ 3:1): mọi cặp trong bốn bảng (Nền, chữ và trạng thái; Khối mực và cuống vé; Vòng focus; Component; Soát vé) giữ đạt khi dựng. **Cấm** (bảng Cấm): `#FFFFFF` trên `brand` và `brand` trên `page`/`surface` làm chữ; `focus` trên `ink`; `muted`/`brand-text` trên `ink` (biến `:root` lọt vào khối mực); `focus-dark` so với `brand-dark` trên `purchase-bar` tối; `focus-on-brand` cho nút chanh ngoài khối chanh; `ink-accent-dark` trên `brand-dark`; glyph "+" `ink-accent-dark` trên `text-dark`; pill đếm sidebar tối nền `ink-dark`; chữ trên ảnh duotone `.55`; mục chọn `segmented-control` nền `surface`; `scan-valid` cạnh đỏ cũ #FF6B81 hay hổ phách #F5C451 (không tách được bằng độ sáng). Chữ mực trên mọi nền chanh; chữ thương hiệu trên nền sáng dùng `{colors.brand-text}`; viền `{colors.border}` chỉ trang trí, ô nhập dùng `{colors.input-border}`.
- UX-DR113: Không chỉ dựa vào màu và cây truy cập (EXPERIENCE.md › Accessibility Floor): chanh không bao giờ là chỉ báo duy nhất trên nền sáng (mục chọn có chữ đậm + `aria-current`; cột biểu đồ có mép mực; nút chanh nhận diện bằng nhãn mực); Soát vé: kênh liếc chính là độ sáng + sọc + hình icon 128px, cộng tiêu đề và âm thanh, "Đã check-in" và "Vé không hợp lệ" cùng hình "dừng lại", tách bằng tiêu đề và dòng dưới; trạng thái banner đổi cả màu lẫn icon; chiều so kỳ trước có mũi tên và dấu; tiêu đề trộn đậm–mảnh là một heading, phần mảnh là `<span>` bên trong, không `overflow: hidden`. `aria-hidden`: halftone, lớp duotone, tem (khi badge đã nói), sticker, minh họa landing, lỗ bấm và răng cưa vé. Ngoài thứ tự Tab: `tag`, `event-card` ví dụ của Landing. Giữ mọi `aria-*`, role, tên truy cập hiện có.
- UX-DR114: Vùng chạm và focus không đè nhau: `{spacing.stepper-button}` 34, `{spacing.control-height}` 48, `{spacing.control-height-sm}` 40 (nút sm, nút trang, "Mỗi trang"), `{spacing.control-height-toolbar}` 44, `{spacing.icon-button}` 40, `{spacing.nav-item-height}` 42, đều ≥ 24px; `filter-chip` 44px dưới `md`; radio ≥ 44px. Chip với chip, nút trang với nút trang cách **≥ 8px** vì vòng focus ra ngoài 6px (lệch 3 + dày 3), chỉ đổi khoảng cách, không đổi thứ tự Tab (mock `key-btc-orders.html` 2a, 2b). Kế thừa EXP-cũ › Accessibility Floor: WCAG 2.2 AA, thu phóng 200% và 320px không cuộn ngang, `lang="vi"`, thông báo cho trình đọc màn hình, ngoại lệ thời gian của Giữ chỗ.

**Responsive và nền tảng**

- UX-DR115: Responsive theo EXPERIENCE.md › Responsive & Platform. Trang Sự kiện: dưới `md` một cột lề `{spacing.gutter-mobile}`, hero và thanh mua cách mép `{spacing.block-inset-mobile}`, tiêu đề `{typography.display-sm}`; `md`–`lg` cột giữa `{spacing.content-max-buyer}`, thanh nổi đáy; từ `lg` lưới `1fr` + `{spacing.buy-panel-width}`, panel "Chọn vé" dính, thanh tĩnh trong panel, tiêu đề `{typography.display}`. Checkout, Trang Đơn, `/xem-ve`: một cột, cột giữa `{spacing.content-max-buyer}` từ `md`. Dashboard, Quản trị: dưới `md` topbar `{spacing.topbar-height}`, `bottom-tab-bar` (chỉ Dashboard BTC), bảng thành thẻ, chip lọc 44px cuộn ngang, phân trang "Trang 2/7" dưới `sm`, `h1` page-heading `{typography.h2}`, `wizard-stepper` một dòng, `dialog` giữ giữa màn như code (Quyết định 2 của spec 12.3), KPI Tổng quan BTC hàng 1 hai cột (Doanh thu chiếm cả hàng), hàng 2 một cột dưới `sm`, ba cột từ `sm`; `md`–`lg` sidebar thu icon (kế thừa `[ASSUMPTION]`); từ `lg` sidebar `{spacing.sidebar-width}`, KPI theo lưới code. Màn quét: toàn màn, dọc, mực ở mọi cỡ. Landing: 1–2 cột dưới `md` (CTA xếp chồng), 2 cột `md`–`lg`, 4 cột từ `lg` khoảng `{spacing.grid-gap-wide}`, khung `{spacing.content-max-landing}`. `md`–`lg` của Dashboard kế thừa bố cục bộ cũ (ngoại lệ của quy tắc "bộ cũ chỉ để đối chiếu tên").
- UX-DR116: Nền tảng (EXPERIENCE.md › Responsive & Platform): font qua `next/font` (`vietnamese`, `display: swap`) không chặn hiển thị; `meta theme-color` theo `page` / `page-dark` (Màn quét theo `{colors.ink}` `[ASSUMPTION]`); favicon theo `prefers-color-scheme` của hệ thống, không theo nút trong app; kế thừa `getUserMedia` trên HTTPS, Vibration API, redirect giống nhau mọi thiết bị, OG preview, safe-area, mã truy cập Đơn trong `localStorage` (`tickee:order-access`). Trang thanh toán Tingee và cửa sổ liên kết ngân hàng ngoài Tickee: không restyle.
- UX-DR117: UI kit nội bộ `/ui-kit` (`app/(public)/ui-kit/ui-kit.tsx`): cập nhật theo DESIGN.md để hiện mọi component của lượt này ở cả sáng và tối, gồm đủ 69 khóa `components` của DESIGN.md (`focus-ring`, `wordmark`, `ink-block`, `duotone-image`, `button-primary`, `button-ink`, `button-outline`, `button-secondary`, `button-ghost`, `button-destructive`, `text-link`, `input`, `otp-input`, `radio-filter`, `tag`, `status-badge`, `status-banner`, `offline-banner`, `toast`, `dialog`, `sheet`, `popover-menu`, `tooltip`, `tabs`, `segmented-control`, `data-table`, `filter-chip`, `page-size-select`, `pagination`, `key-value-card`, `progress-bar`, `countdown-chip`, `empty-state`, `site-header`, `event-hero`, `event-card`, `ticket-tier-row`, `ticket-tier-row-unavailable`, `quantity-stepper`, `purchase-bar`, `checkout-summary`, `payment-summary`, `recipient-trust-block`, `reassurance-line`, `order-success-head`, `ticket-card`, `qr-plate`, `ticket-stamp`, `scanner-screen`, `scanner-viewport`, `scan-result-overlay`, `scan-result-valid`, `scan-result-invalid`, `scan-result-used`, `manual-lookup`, `dashboard-topbar`, `dashboard-sidebar`, `organization-switcher`, `page-heading`, `bottom-tab-bar`, `stat-card`, `stat-card-revenue`, `revenue-chart`, `wizard-stepper`, `needs-action-row`, `landing-header`, `landing-hero`, `landing-stat`, `landing-cta`) cộng skeleton, checkbox, `checkin-progress`; chỉ hiển thị, không thêm hành vi.

**Còn mở, không thành story**

- Q1 (hổ phách + đồng hồ trong tam giác cho `ALREADY`): đề xuất đổi PRD FR-27/28, ngoài lớp giao diện. Trong lúc chờ: `ALREADY` đỏ như code, cùng hình `scan-result-invalid`.
- Q9 (gỡ marquee, hiện dần khi cuộn, animation Landing khác; giữ `product-demo` tự chuyển 6 giây hay thêm nút tạm dừng, SC 2.2.2): giữ nguyên như code.
- Q10 (CTA trong `landing-header`): không thêm; header giữ nội dung code.
- Q12 (chữ và trạng thái mô hình key riêng: "Key Tingee không còn dùng được", "Nhập lại key"… trong `lib/reporting/status-notices.ts`, `lib/organizer/payment-service.ts`): restyle như code, không sửa chữ; chờ Task 10 kế hoạch Master Merchant đợt 2.
- N2 (token/component riêng `scan-result-recent`): không tạo; `RECENT` dựng theo A2 (UX-DR86).
- N13 (màu nút cửa sổ liên kết ngân hàng qua `readPrimaryColor()` sau re-token thành chanh; `FALLBACK_PRIMARY_COLOR` vẫn coral): giữ như code, không sửa `lib/`; cần người dùng quyết (thử trên UAT hoặc truyền màu khác).
- N11 (câu `empty-state` Trang Đơn không có mã hứa một link không có): giữ câu của code.
- N14 (chữ ba trường mặc định của bản xem trước Form mua lệch Checkout): đã xử lý 29/12/2026, bản xem trước hiện đủ năm trường như Checkout và chỉ để xem (`spec-xem-truoc-form-mua-nam-truong-chi-de-xem.md`).
- N7 (`event-card` Dashboard có ảnh duotone chanh trên bề mặt tiết chế): đã chốt (Mason, 29/12/2026): không duotone, thẻ hiện ảnh gốc (`spec-dang-nhap-vao-btc-va-anh-the-su-kien.md`). Story 12.12 đã dựng tạm duotone trước đó.
- N5 (tone `accent` "Đang diễn ra"): chưa gán trạng thái nào; tone giữ như code.
- N9 (giờ trên badge "Đã check-in"): chỉ khi `/xem-ve` có dữ liệu; không dựng "Cổng chính · Lan soát".
- A8 (rút `ticket-rise` 560ms xuống ≤ 300ms): chờ duyệt; giữ 560ms.
- J1 (Tổng quan BTC), J2 (Đơn hàng BTC): chưa gắn vào bước nào của Flow 2/Flow 4; dựng bề mặt theo spine, không tự đặt bước hay lối vào mới.
- J3 (bạn đánh đôi của Minh nhận Vé thế nào khi không còn "Chia sẻ Vé"): spine không tự đặt bước; không dựng gì.
- DESIGN.md › Open items 1–9 (giá trị `[ASSUMPTION]`: `input-border`, `hover-dark`, hex và cỡ Soát vé, token biểu đồ tối, vạch tab chanh tối, `scrim` 60%, bo checkbox/menu/tooltip, `gutter-mobile`, `content-max-landing`, display và `h1` dưới `md`, fallback duotone, xoay vòng pastel, thời lượng chuyển động; chưa có mock: checkbox, stepper disabled, hover nút chanh, badge accent, `apple-icon`/ảnh OG): dựng đúng giá trị spine đang ghi, đổi khi người dùng chốt khác.
- EXP-cũ › Open Questions còn mở (#1, #3, #4, #5, #7, #8, #9, #10, #13, #14, #15): không thuộc lượt này; hành vi giữ như code.
- Chỗ spine chưa rõ khi đối chiếu code: **đã chốt 15/12** (ghi vào spine và `.memlog.md`): nút "Bật camera"/"Thử lại" chanh; trang đăng nhập và `/e/{slug}/report` chanh theo bảng IA; Landing gộp `landing-stat` và CTA chanh là restyle, không dựng `landing-steps`, lưới `event-card` ví dụ; `qr-plate-padding` dựng 14px (spine thắng về restyle); `meta theme-color` Màn quét không dựng. Glow của Landing: giữ như code (chuyển động đang có là hành vi) cho tới khi Q9 được quyết.

**UX-DR cũ bị thay về mặt hình**

Phần hành vi của UX-DR1–46 vẫn còn hiệu lực trừ chỗ đã gỡ về hành vi (ghi cuối mục). Lượt Mực & Chanh chỉ thay phần hình:

- UX-DR1: token và biến "Rạp tối" (coral, nền ấm, giá trị `--stage`, `--bar`, `--brand-text`, `--scan-*`…) → UX-DR47–49, 53. Còn: nút đổi giao diện ở header, lưu lựa chọn, theo `prefers-color-scheme`, cơ chế `data-theme`.
- UX-DR2: một họ Be Vietnam Pro 400/500/700 và thang chữ cũ → UX-DR50. Còn: `tabular-nums` cho tiền, đếm ngược, số Vé; "300.000đ"; input 16px.
- UX-DR3: toàn bộ (bo 10/12/18/20, spacing cũ, bóng ấm, vòng `stage-line` tối) → UX-DR51.
- UX-DR4: ràng buộc coral (chỉ trên nền tối, `brand-text` coral) → UX-DR47, 112 (chanh, ô-liu, bảng Cấm mới). Còn: QR module đen trên tấm trắng mọi chế độ.
- UX-DR5: wordmark ô vuông coral xoay 45° → UX-DR52 (logo vé có cuống, đổi màu, giữ hình).
- UX-DR6: phần hình (`button-primary-on-light` thành coral ở tối) → UX-DR56–57. Còn: spinner, giữ độ rộng, chặn bấm lặp, không disable thiếu lý do, phá hủy qua `Dialog` nêu hậu quả.
- UX-DR7: hình `stage-block` → `ink-block` (UX-DR59); màu tone badge → UX-DR60 (gán tone theo code). Còn: badge luôn có chữ.
- UX-DR8: màu và icon banner → UX-DR61. Còn: tối đa 2 + "+N thông báo", `aria-live="polite"`, thứ tự ưu tiên (theo `STATUS_NOTICE_PRIORITY`), web chỉ ánh xạ `code`.
- UX-DR9: hình `empty-state`, toast → UX-DR62, 64; hình `otp-input` → UX-DR58. Còn: một câu + tối đa một hành động; hành vi `otp-input`; Sonner không cho lỗi chặn luồng.
- UX-DR10: `event-hero` dạng stage, fallback gradient coral → UX-DR68. Còn: bản đồ, chia sẻ Web Share + fallback, 2 cột ≥ `lg` dính, skeleton.
- UX-DR11: màu "Còn N vé", hình Hạng vé không bán được, stepper → UX-DR69–70. Còn: hành vi chặn "+", dòng giải thích, aria-label.
- UX-DR12: hình `purchase-bar` → UX-DR71. Còn: toàn bộ hành vi.
- UX-DR13: banner "dưới stage" → dưới `event-hero` (UX-DR72). Còn: trạng thái và hành vi.
- UX-DR15: hình Checkout → UX-DR77. Còn: lỗi tại trường, cuộn/focus, `Idempotency-Key` (phần tự điền theo EXPERIENCE.md › Form Checkout).
- UX-DR16: màn thanh toán (stage, `countdown-chip` coral) → UX-DR78. Còn: redirect toàn trang, `recipient-trust-block`, `Sheet` chính sách, "Tickee không giữ tiền của bạn", "Thử lại".
- UX-DR17, UX-DR19: cách thể hiện trạng thái Trang Đơn → UX-DR79. Còn: hành vi.
- UX-DR18: đầu màn Thành công dạng stage → UX-DR80 (`order-success-head`). Còn: wordmark, câu, thẻ đầu đè 30px, trượt + rung, `polite`.
- UX-DR20: hình `ticket-card`, QR tối thiểu 200, QR mờ .25 → UX-DR81–82 (tấm 224, `.18` + tem). Còn: nhãn "Mã QR vé · đưa cho CTV ở cổng", Wake Lock.
- UX-DR29, UX-DR30, UX-DR31: hình khung ngắm, lớp phủ (icon 96 → 128, `scan-success`/`scan-danger` → `scan-valid`/`scan-invalid` + sọc), banner mất mạng → UX-DR83–86. Còn: nhịp, âm, tự đóng/chạm, `aria-live="assertive"`, tự thử lại.
- UX-DR32: hình `manual-lookup` → UX-DR87. Còn: hành vi tìm, nhãn, không hiện QR.
- UX-DR34: sidebar dạng stage, thanh coral 3px → UX-DR89–90. Còn: khung responsive, mục theo quyền và `NAV_SECTIONS`.
- UX-DR35: hình `stat-card` → UX-DR93, 96.
- UX-DR36: hình `wizard-stepper` → UX-DR101–102. Còn: 4 bước, "Lưu nháp", điều kiện bước 4.
- UX-DR37, UX-DR38: hình bảng Đơn, `needs-action-row` → UX-DR97–100, 104.
- UX-DR43: landing dạng stage, nhấn coral → UX-DR74–76.
- UX-DR44: Quản trị "shadcn mặc định" → UX-DR107–110.
- UX-DR45: focus ring 2px `ring` → 3px lệch 3px theo bề mặt (UX-DR55). Còn: mọi điểm khác.
- Không bị thay về hình: UX-DR46 (thuần hành vi); UX-DR24–26, 28, 33, 39–41 không có mục hình riêng, nhận restyle chung qua token và component.
- Đã gỡ về hành vi, ngoài lượt này, không dựng lại (EXPERIENCE.md › Information Architecture, Ràng buộc kế thừa): UX-DR14 (đăng nhập Người mua), UX-DR21 (Vé của tôi), phần tạo lại link của UX-DR22, UX-DR23 (`social-ticket-card`), UX-DR27 (link mời CTV), UX-DR42 (2FA), "Chia sẻ Vé"/"Xem Vé của tôi" của UX-DR18, phần Closed Beta, key Tingee, link mời CTV chung trong UX-DR39, 40, 43, 44.

### FR Coverage Map

| FR | Epic | Ghi chú |
|---|---|---|
| FR-1 | E1, E11 | Đăng ký, đăng nhập bằng mật khẩu (04/12/2026, PR #134, thay Google + OTP của E1 và 2FA của E2); Tài khoản Thành viên ở E11 |
| FR-2 | E2, E10, E11 | BTC, Owner (E2); Thành viên Sự kiện, chuyển quyền Owner qua email (E10); Tài khoản Thành viên do Owner tạo (E11, thay lời mời) |
| FR-3 | E3 | Mua không đăng nhập, mã truy cập Đơn (PR #132, thay Story 3.1 phần đăng nhập) |
| FR-4 | E2, E10, E11 | Quyền theo từng Sự kiện; áp dụng xuyên suốt mọi epic; giới hạn IP `/admin` ở Story 4.7. Không SSO, không 2FA cho Quản trị Tingee |
| FR-5 | E2 | Bank Link, Merchant con, tài khoản riêng cho Sự kiện (Master Merchant, PR #134, thay phần nhập key của Story 2.6, 2.13); phần còn lại ở Việc còn mở |
| FR-6 | — | KYC là điều kiện mở công khai; chưa đặc tả, chưa có story |
| FR-7 | E2 | Tạo/sửa/ẩn Sự kiện, kết thúc (hủy ở E7); ảnh Sự kiện ở Story 4.8 |
| FR-8 | E2 | Hạng vé |
| FR-9 | E2 | Form mua vé; trường dựng sẵn ngoài MVP |
| FR-10 | E2 | Trang Sự kiện công khai, OG; OG đúng ảnh ở Story 4.8, đo 4G ở Story 5.8 |
| FR-11 | E3 | Sự kiện miễn phí |
| FR-12 | E3 | Đơn nhiều Vé, nhiều Hạng vé |
| FR-13 | E3 | Không bán quá số suất |
| FR-14 | E3 | Giữ chỗ 15 phút, hết hạn, tiền về muộn |
| FR-15 | E4 | Tạm ngừng bán cấp BTC (Story 4.2); ba cấp ở kế hoạch Master Merchant đợt 2, Task 7, **chưa làm** |
| FR-16 | E3 | Thanh toán qua Gateway |
| FR-17 | — | Bỏ (AD-6) |
| FR-18 | E3 | Tự chuyển Thành công |
| FR-19 | E3 | IPN đủ các nhánh AD-7; địa chỉ chung theo Master Merchant (PR #134) |
| FR-20 | E4 | Đối soát bù; chờ API tra trạng thái của Tingee |
| FR-21 | E4 | Xử lý Cần xử lý (mục được tạo từ E3) |
| FR-22 | E3 | Vé, Mã QR vé hiện một lần (PR #132, thay Vé của tôi và link chia sẻ) |
| FR-23 | E3 | Email Vé nhúng ảnh Mã QR, không link |
| FR-24 | E3 | Vé sau khi Sự kiện kết thúc |
| FR-25 | — | Bỏ (26/12/2026) |
| FR-26 | E5, E10, E11 | Gán/thu hồi CTV; từ E11 gán Tài khoản Thành viên, bỏ link mời |
| FR-27 | E5 | Quét Mã QR vé |
| FR-28 | E5 | Check-in một lần, song song |
| FR-29 | E5 | Tra tay |
| FR-30 | E5 | Check-in realtime |
| FR-31 | E3 + E6 | E3: doanh thu + Đơn gần đây; E6: tab Đơn, CSV; Tổng quan và Đơn hàng gộp BTC ở PR #132, #133 |
| FR-32 | E6, E11 | Google Sheets; chỉ Owner kết nối (E11) |
| FR-33 | E7 | Hủy Sự kiện, danh sách hoàn tiền |
| FR-34 | E4 | Theo dõi Token của Master bởi đội vận hành; Story 4.5 (trang và ngưỡng Token của BTC) hết hiệu lực, dọn ở Task 9 |
| FR-35 | E7 | Báo cáo, khóa/mở khóa, hủy Sự kiện bị khóa; báo cáo không đăng nhập ở E7-3, **chưa làm** |
| FR-36 | — | Bỏ (26/12/2026) |
| FR-37 | — | Bỏ (26/12/2026); Story 2.5 đã gỡ 01/12/2026 |
| FR-38 | E7 | Xử lý yêu cầu xóa dữ liệu, rút đồng ý (Story 7.6, **chưa làm**) |

Còn hiệu lực 34 FR (bỏ FR-17, FR-25, FR-36, FR-37). Có epic nhận: 33; FR-6 chờ đặc tả KYC. *(26/12/2026)*

**Việc còn mở chưa có story** *(26/12/2026; để không rơi khi lập sprint, chưa phải story):*

| Việc | FR | Nơi theo dõi | Mốc |
|---|---|---|---|
| Tạm ngừng bán ba cấp, cảnh báo vận hành khi Master hết Token hoặc key Master bị từ chối | FR-15, FR-34, NFR-10 | `plan-master-merchant-dot-2-merchant-con-bank-link-ipn-chung.md` Task 7 | Trước Sự kiện thật đầu tiên |
| Gỡ Token theo BTC (API, quyền, cảnh báo ngưỡng) | FR-34 | Cùng kế hoạch, Task 9 | Trước Sự kiện thật đầu tiên |
| Cắt chuyển và xóa key Tingee theo BTC, URL IPN riêng | FR-5, FR-19, NFR-6 | Cùng kế hoạch, Task 10, 11 | Trước Sự kiện thật đầu tiên |
| Báo cáo Sự kiện không cần đăng nhập, giới hạn IP | FR-35 | `sprint-status.yaml` E7-3 | Trước khi bán Vé có phí thật |
| Chặn giữ chỗ hàng loạt | FR-3, FR-13 | `sprint-status.yaml` E4-6; PRD R-16 | Trước Sự kiện thật đầu tiên |
| Cách xử lý Đơn bị mất IPN khi Tingee chưa có API tra trạng thái | FR-20 | PRD §11.4, R-3; spine Deferred | Trước Sự kiện thật đầu tiên |
| Hạ tầng: chốt nhà cung cấp theo NĐ 53/2022, staging và production, email, giám sát, diễn tập khôi phục, kiểm thử tải | NFR-3, NFR-4, NFR-5, NFR-10 | PRD §11.4 (Epic 9 đóng) | Trước Sự kiện thật đầu tiên |
| Màn `/admin` xác nhận Merchant con trùng SĐT (API đã có) | FR-4, FR-5 | EXPERIENCE § Hành vi đích | Trước Sự kiện thật đầu tiên `[ASSUMPTION]` |
| Email "BTC đã hủy Đơn" kèm mã truy cập Đơn (link hiện không mở được Đơn) | FR-3 | EXPERIENCE N11; spine AD-39 | Trước Sự kiện thật đầu tiên `[ASSUMPTION]` |
| Câu của Trang Đơn khi thiếu mã truy cập: "Không tìm thấy Đơn này" | FR-3 | EXPERIENCE N11 | Trước Sự kiện thật đầu tiên `[ASSUMPTION]` |
| Bản xem trước Form mua hiện đủ năm trường mặc định | FR-9 | EXPERIENCE N14 | Đã làm 29/12/2026 |
| Hiện lại giao diện chuyển quyền Owner (ẩn từ 14/12/2026) | FR-2, FR-38 | Story 10.5; Story 7.6 "Cần chốt khi làm" | Trước hoặc cùng Story 7.6 |
| Phòng chờ cho Sự kiện đông Người mua | NFR-3 | PRD Câu hỏi mở #5; spine Deferred | Khi chốt tiêu chí bật |
| KYC của BTC và biện pháp chống lừa đảo khác | FR-6 | PRD Câu hỏi mở #3; §11.4, R-1 | Trước khi mở công khai |
| Pháp chế xác nhận mô hình Token, nghĩa vụ thương mại điện tử và thuế | — | PRD §8, §11.4 | Trước khi mở công khai |

**Phụ thuộc giữa các epic:**
- E1 → E2 → E3 → E4 (tuần tự).
- E5 chỉ dựa trên E1–E3.
- E6 dựa trên E3 và E4: Story 6.5 đồng bộ cả Đơn do `markPaid` của E4 phát (Đối soát bù, duyệt tay) và trạng thái Cần xử lý.
- E7 dựa trên E4 và E6: Story 7.1 dựa vào Đối soát bù (4.1); Story 7.2 dùng thao tác "Đã hoàn tay" (4.4) và chuẩn CSV (6.3); Story 7.4 dùng `notices` và banner của E4.
- E8: bỏ, không còn FR (26/12/2026).
- E9: đóng, không làm (06/12/2026); phần việc còn bắt buộc nằm ở bảng Việc còn mở phía trên.
- E12 (thêm 15/12/2026) dựa trên hành vi đã ship của E1–E11 và không thêm FR: UX-DR47–UX-DR117 đều thuộc E12. Story 7.6 (backlog) không còn thêm màn Quản trị Tingee *(26/12/2026)*.

Phase 1 = E1–E4; Phase 2 = E5–E7. *(E8 bỏ 26/12/2026.)* E7 thuộc Phase 2 về thứ tự làm, nhưng là điều kiện bắt buộc trước Sự kiện thật đầu tiên. E9 đóng không làm (06/12/2026); việc hạ tầng trước Sự kiện thật đầu tiên chưa có epic nhận (Sprint Change Proposal 12/12/2026). *(Mốc "trước Closed Beta" và "trước khi lên production" đổi thành "trước Sự kiện thật đầu tiên" từ 12/12/2026: Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí.)*

## Epic List

### Epic 1: Nền móng & Tài khoản Tickee
Người dùng đăng ký/đăng nhập và đồng ý NĐ 13 *(Google và OTP email của epic này đã thay bằng mật khẩu, 03/12/2026)*. BTC tìm hiểu Tickee qua landing. Epic dựng Structural Seed (monorepo, `packages/contracts`, khung `platform`, Tingee fake, docker-compose), design tokens "Rạp tối" và CI.
**FRs covered:** FR-1
**UX-DR chính:** UX-DR1–9, UX-DR14, UX-DR43, UX-DR45–46

### Epic 2: BTC thiết lập và mở bán Sự kiện
Owner tạo BTC, có thể bật 2FA (kèm mã khôi phục), mời Admin *(thay bởi Epic 10)*, liên kết, đặt mặc định và hủy liên kết tài khoản nhận tiền, đổi key Tingee, chuyển quyền Owner, được Quản trị Tingee duyệt Closed Beta *(2FA, key Tingee và Closed Beta đã gỡ 01–04/12/2026; tài khoản nhận tiền nay liên kết bằng Bank Link)*. Sau đó tạo Sự kiện, Hạng vé, form mua, mở bán và chia sẻ link có OG preview.
**FRs covered:** FR-2, FR-4, FR-5, FR-7, FR-8, FR-9, FR-10 *(FR-37 bỏ)*
**UX-DR chính:** UX-DR10–13, UX-DR34, UX-DR36, UX-DR40–42, UX-DR44 (phần duyệt Closed Beta)

### Epic 3: Người mua mua Vé và nhận Vé ngay
Người mua chọn Vé, đăng nhập, điền form, thanh toán qua Gateway, tự thấy "Thành công", nhận email, xem "Vé của tôi" và chia sẻ Vé *(từ 01/12/2026: không đăng nhập, Mã QR vé hiện một lần rồi nằm trong email, không còn Vé của tôi)*. Sự kiện miễn phí đi trọn luồng. IPN xử lý đủ 7 nhánh AD-7 (tạo `review_item`), Người mua thấy "BTC đang kiểm tra thanh toán". Kết thúc bằng khung dashboard tối thiểu: `stat-card` doanh thu và "Đơn gần đây" realtime (không có bộ lọc, không CSV). Test đồng thời chạy trong CI.
**FRs covered:** FR-3, FR-11, FR-12, FR-13, FR-14, FR-16, FR-18, FR-19, FR-22, FR-23, FR-24, FR-31 (một phần)
**UX-DR chính:** UX-DR15–22, UX-DR35 (một phần)

### Epic 4: Thanh toán đáng tin khi có sự cố
Đối soát bù khi IPN trễ/mất; Sự kiện tự "Tạm ngừng bán" khi BTC hết Token hoặc bị ngắt dịch vụ và tự mở lại; BTC xử lý hàng Cần xử lý; Owner theo dõi Token và nhận cảnh báo *(hết hiệu lực: Tickee chịu Token, FR-34)*; cảnh báo giám sát NFR-10; siết cấu hình production và CI trước khi deploy (phần hạ tầng ở Epic 9); giới hạn IP cho `/admin` và ảnh Sự kiện trên object storage (chuyển từ Epic 2, E2-4). Xong E4, bốn tiêu chí hoàn thành Phase 1 đạt trên Tingee fake; phần "trên sandbox Tingee" chờ Tingee và UAT (E3-3).
**FRs covered:** FR-15, FR-20, FR-21, FR-34; FR-4, FR-7, FR-10 (một phần)
**UX-DR chính:** UX-DR38, UX-DR40 (Token, Closed Beta bị thu hồi; cả hai đã bỏ, FR-34, FR-37), UX-DR7 và UX-DR10 (ảnh Sự kiện, Story 4.8)

### Epic 5: Check-in tại cổng
CTV nhận link mời *(từ Epic 11: Tài khoản Thành viên do Owner tạo và gán, không còn link mời)*, quét Vé xanh/đỏ dưới 1 giây, tra tay; Owner/Admin theo dõi check-in realtime và thu hồi CTV *(từ Epic 10: Owner và Thành viên Sự kiện có quyền tương ứng)*. Kiểm thử tải phần quét (NFR-2) và đo p95 ở staging chuyển sang Story 9.2.
**FRs covered:** FR-26, FR-27, FR-28, FR-29, FR-30
**UX-DR chính:** UX-DR27–33, UX-DR39

### Epic 6: Báo cáo Đơn và Google Sheets

> **Ghi chú 26/12/2026:** Không còn vai Admin (Epic 10). Google Sheets chỉ Owner kết nối và chỉ Owner nhận báo mất quyền (Epic 11); chuyển quyền Owner thì kết nối cũ coi như mất quyền. PRD FR-32.
Tab Đơn đầy đủ (câu trả lời form, bộ lọc, phân trang, Vé theo Hạng vé), xuất CSV, đồng bộ Google Sheets một chiều.
**FRs covered:** FR-31 (phần còn lại), FR-32
**UX-DR chính:** UX-DR35, UX-DR37, UX-DR40 (Google Sheets)

### Epic 7: Niềm tin, an toàn và vòng đời dữ liệu *(bắt buộc trước Sự kiện thật đầu tiên)*
Người mua báo cáo Sự kiện; Quản trị Tingee khóa/mở khóa Sự kiện hoặc BTC và hủy Sự kiện đang bị khóa; BTC hủy Sự kiện kèm danh sách hoàn tiền; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý. *(Story 7.7 đóng 01/12/2026; 7.5 và 7.6 viết lại 12/12/2026; 7.6 thu gọn 26/12/2026: lệnh nội bộ, không có màn.)*
**FRs covered:** FR-33, FR-35, FR-38
**UX-DR chính:** UX-DR24, UX-DR25, UX-DR40 (khóa, đã hủy), UX-DR41 (hủy), UX-DR44

### Epic 8: Lan truyền *(bỏ, 26/12/2026)*
Social Ticket Card cho Story; dòng giới thiệu Tickee ở trang Sự kiện và email Vé. *(Đóng không làm 06/12/2026; Mason bỏ hẳn FR-25, FR-36 ngày 26/12/2026.)*
**FRs covered:** không còn FR nào
**UX-DR chính:** UX-DR23, UX-DR26

### Epic 9: Lên môi trường thật *(đóng không làm 06/12/2026)*

> **Ghi chú 26/12/2026:** Epic đóng, nhưng phần việc vẫn bắt buộc trước Sự kiện thật đầu tiên (PRD §11.4). Khi dùng lại AC dưới đây: key Tingee là key Master (`TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`, AD-9), không phải credential từng BTC.
Chốt nhà cung cấp hạ tầng, email và giám sát theo pháp chế (NĐ 53/2022); staging tự deploy, production deploy theo tag, diễn tập khôi phục (NFR-4, NFR-5); email vào hộp thư chính; test hợp đồng Tingee UAT; đo uptime; kiểm thử tải NFR-3 trên staging. *(Tách từ Story 4.7 và chuyển Story 5.8 sang, 19/11/2026.)*
**FRs covered:** không có FR mới (NFR-3, NFR-4, NFR-5, NFR-10)
**UX-DR chính:** không có

### Epic 10: Phân quyền theo Sự kiện
Owner mời người vào từng Sự kiện với tập quyền tự chọn; người được mời chỉ thấy và thao tác đúng Sự kiện đó. Vai Admin toàn BTC bị bỏ; CTV thành Thành viên Sự kiện chỉ có quyền Soát vé. Làm sau Story 7.5, trước Story 7.6. *(Thêm 06/12/2026, thay một phần Story 2.4, 2.14, 5.1, 5.2, 5.6.)* (Đường vào bằng lời mời thay bởi Epic 11, 09/12/2026.)
**FRs covered:** FR-2, FR-4, FR-26 (sửa đổi 06/12/2026); NFR-7
**UX-DR chính:** UX-DR34, UX-DR39, UX-DR40 (sửa theo mô hình mới; EXPERIENCE.md cập nhật 06/12/2026: bảng IA theo quyền, `event-members`, các trạng thái lời mời và thiếu quyền)

### Epic 11: Tài khoản Thành viên do BTC tạo *(bắt buộc trước Sự kiện thật đầu tiên)*
Owner tự tạo tài khoản cho người làm cùng, gán vào từng Sự kiện với tập quyền, khóa, xóa và đặt lại mật khẩu. Quyền tự hết khi Sự kiện kết thúc. Bỏ lời mời qua email và link soát vé chung. *(Thêm 09/12/2026, thay một phần Story 10.2, 10.3, 10.5.)*
**FRs covered:** FR-1, FR-2, FR-4, FR-26, FR-32 (sửa đổi 09/12/2026); NFR-7
**UX-DR chính:** UX-DR34, UX-DR39, UX-DR40 (sửa theo EXPERIENCE.md cập nhật 09/12/2026: hai loại tài khoản, `member-accounts`, `member-account-form`, trạng thái ân hạn)

### Epic 12: Làm mới giao diện "Mực & Chanh" *(thêm 15/12/2026, chỉ sửa lớp giao diện)*
Người mua, BTC, Thành viên soát vé và Quản trị Tingee dùng Tickee trong bộ nhận diện mới "Mực & Chanh". Trang Sự kiện, Checkout, Trang Đơn và Landing rực: khối mực, điểm nhấn chanh, chữ Bricolage lớn. Dashboard BTC và Quản trị Tingee tiết chế, nút chính chanh. Màn quét đọc kết quả trong một cái liếc ở mọi ánh sáng. Tương phản và vòng focus đạt WCAG 2.2 AA ở cả sáng lẫn tối. Hành vi, câu chữ, dữ liệu, route giữ như code. *(Thay phần hình của UX-DR1–13, 15–20, 29–32, 34–38, 43–45; phần hành vi của chúng vẫn hiệu lực.)*
**FRs covered:** không có FR mới; hành vi của các FR đã ship giữ nguyên. NFR-9 (mobile-first, Safari iOS, Chrome Android).
**UX-DR chính:** UX-DR47–UX-DR117 (spine `ux-designs/ux-tickee-2026-12-15/`).

## Epic 1: Nền móng & Tài khoản Tickee

> **Ghi chú 26/12/2026:** Google và OTP email đã thay bằng mật khẩu (PR #134). Phạm vi hiện hành: § Epic List.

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

> **Ghi chú 26/12/2026:** Đã thay 04/12/2026, PR #134: đăng nhập bằng mật khẩu, OTP chỉ còn để đặt lại mật khẩu. Hành vi hiện hành: PRD FR-1, spine AD-19.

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
**And** tôi được chuyển về đúng `returnTo` trong URL nếu có (chỉ chấp nhận đường dẫn nội bộ), không thì tới trang đích theo quyền `/btc` (đổi 29/12/2026; trước đó: về trang chủ)

**Given** đã đăng nhập
**When** tôi bấm "Đăng xuất" ở menu tài khoản
**Then** session bị hủy ở server và cookie bị xóa

### Story 1.4: Đăng nhập bằng Google

> **Ghi chú 26/12/2026:** Đã gỡ 04/12/2026, PR #134: không còn đăng nhập bằng Google. PRD FR-1.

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

> **Ghi chú 26/12/2026:** 2FA, vai Admin, nhập key Tingee và Closed Beta đã gỡ; tài khoản nhận tiền nay liên kết bằng Bank Link (PR #132, #134, Epic 10). Phạm vi hiện hành: § Epic List.

Owner tạo BTC, có thể bật 2FA, mời Admin, liên kết tài khoản nhận tiền và được Quản trị Tingee duyệt vào Closed Beta. Owner/Admin tạo Sự kiện, Hạng vé, form mua vé, mở bán và chia sẻ trang Sự kiện công khai có OG preview. Epic dựng guard quyền, audit, cách ly BTC và nguồn trạng thái bán mà mọi epic sau dựa vào.

### Story 2.1: Tạo BTC và khung dashboard

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: BTC được tạo ngay lúc đăng ký; không còn màn "Tạo BTC" và mục "Tạo BTC mới". PRD FR-1, FR-2.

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

> **Ghi chú 26/12/2026:** Đã gỡ 01/12/2026, PR #132: không còn 2FA; thao tác nhạy cảm xác nhận lại bằng mật khẩu. PRD FR-1.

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

> **Ghi chú 26/12/2026:** Đã thay một phần: CTA là "Bắt đầu bán vé" tới form đăng ký, không còn "Đăng ký Closed Beta". EXPERIENCE.md bộ 15/12/2026.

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

> **Ghi chú 26/12/2026:** Đã gỡ 01/12/2026, PR #132: BTC không cần duyệt. Closed Beta bỏ hẳn 26/12/2026, FR-37.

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

> **Ghi chú 26/12/2026:** Đã thay 04/12/2026, PR #134: Owner liên kết ngân hàng ngay trong Tickee, không nhập key, không cấu hình IPN. PRD FR-5, spine AD-6, AD-38.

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

> **Ghi chú 26/12/2026:** Điều kiện Closed Beta đã gỡ 01/12/2026, PR #132 (FR-37). Vé có phí chỉ cần tài khoản nhận tiền đang liên kết; tạm ngừng bán theo FR-15.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: năm trường mặc định bắt buộc (Họ tên, SĐT, Email, Giới tính, Tuổi), Người mua tự điền. PRD FR-9. Bản xem trước trong wizard chưa theo.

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

> **Ghi chú 26/12/2026:** Điều kiện Closed Beta đã gỡ 01/12/2026, PR #132 (FR-37). Vé có phí chỉ cần tài khoản nhận tiền đang liên kết; tạm ngừng bán theo FR-15.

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

> **Ghi chú 26/12/2026:** Điều kiện Closed Beta đã gỡ 01/12/2026, PR #132 (FR-37). Vé có phí chỉ cần tài khoản nhận tiền đang liên kết; tạm ngừng bán theo FR-15.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: không còn đổi key Tingee; phần xác nhận lại khi đổi nơi nhận tiền vẫn hiệu lực. PRD FR-1, FR-5.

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

> **Ghi chú 26/12/2026:** Người mua không đăng nhập; Mã QR vé hiện một lần trên Trang Đơn rồi nằm trong email; không còn "Vé của tôi" và link chia sẻ mới (PR #132). Phạm vi hiện hành: § Epic List.

Người mua chọn Vé, đăng nhập, điền form một lần, thanh toán qua Tingee Payment Gateway và tự thấy "Thành công" cùng từng Mã QR vé. Vé đến email, nằm trong "Vé của tôi" và chia sẻ được. Sự kiện miễn phí đi trọn luồng không thanh toán. IPN xử lý đủ mọi nhánh của AD-7, không để tiền về mà im lặng. Epic kết thúc bằng khung dashboard tối thiểu để BTC thấy Đơn đầu tiên realtime.

### Story 3.1: Chọn Vé và đăng nhập khi bấm "Mua"

> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: "Mua" đi thẳng Checkout, không đăng nhập. PRD FR-3, spine AD-39.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: Người mua tự điền mọi trường; giới hạn theo người mua tính bằng email trong form. PRD FR-3, spine AD-39. Quy tắc Giữ chỗ giữ nguyên.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: không đăng nhập; giới hạn Vé miễn phí tính theo email. PRD FR-11.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: link ký bằng key Master Merchant kèm mã Merchant con. PRD FR-16, spine AD-6.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: IPN về một địa chỉ chung, ký bằng key Master, BTC xác định bằng mã Merchant con. PRD FR-19, spine AD-7.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: BTC của IPN xác định theo mã Merchant con, không theo `ipnKey`. Mã Merchant con lạ thì không tạo `review_item`, chỉ cảnh báo vận hành. PRD FR-19, spine AD-7.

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

> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: Trang Đơn đọc `GET /v1/orders/:code?k=…`, không đăng nhập; không còn "Vé của tôi"; Mã QR vé hiện một lần. PRD FR-3, FR-22, spine AD-39.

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

> **Ghi chú 26/12/2026:** Đã thay 01/12/2026, PR #132: email Vé nhúng ảnh Mã QR, không có link; không tạo link chia sẻ mới. PRD FR-22, FR-23, spine AD-29.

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

> **Ghi chú 26/12/2026:** Đã gỡ 01/12/2026, PR #132: không còn "Vé của tôi" và Chi tiết Vé. PRD FR-22.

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

> **Ghi chú 26/12/2026:** BTC không theo dõi Token nữa (FR-34); tạm ngừng bán chuyển sang ba cấp (FR-15, chưa làm).

Tiền đã trả không bao giờ bị lạc: Đối soát bù khi IPN trễ hoặc mất, Sự kiện có phí tự "Tạm ngừng bán" khi BTC bị ngắt dịch vụ rồi tự mở lại, BTC xử lý hàng "Cần xử lý" bằng vài thao tác, Owner theo dõi Token, và đội vận hành được cảnh báo trước khi khách phàn nàn. Xong epic này, bốn tiêu chí hoàn thành Phase 1 đạt trên Tingee fake. Phần "trên sandbox Tingee" chờ Tingee trả lời các câu hỏi về API (action item Epic 4) và UAT với Tingee thật (E3-3). *(Sửa 21/11/2026, E4-7: retro Epic 4 xác nhận `accepted-with-open-items`.)*

### Story 4.1: Đối soát bù khi IPN trễ hoặc mất

> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: gọi Tingee bằng key Master Merchant; hai AC về key cũ của BTC hết đối tượng. Chưa chạy được trên môi trường thật vì Tingee chưa có API tra trạng thái. PRD FR-20, R-3.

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

> **Ghi chú 26/12/2026:** Sẽ thay: PRD FR-15 và spine AD-32 chia ba cấp nền tảng, BTC, tài khoản nhận tiền. Code còn một cấp BTC tới khi xong Task 7 của kế hoạch Master Merchant đợt 2.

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

> **Ghi chú 26/12/2026:** Hết hiệu lực: Tickee chịu phí Token, BTC không thấy Token. Trang Token gỡ 01/12/2026, PR #132; phần API, quyền và cảnh báo ngưỡng còn trong code, dọn ở Task 9. PRD FR-34.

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

> **Ghi chú 26/12/2026:** `ipnKey` và cảnh báo theo key từng BTC thuộc mô hình cũ, gỡ ở Task 10 của kế hoạch Master Merchant đợt 2.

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

> **Ghi chú 26/12/2026:** `TINGEE_CREDENTIAL_KEYS` thuộc mô hình key từng BTC, gỡ ở Task 10 của kế hoạch Master Merchant đợt 2. Key đang dùng là key Master (AD-9).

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

CTV nhận link mời *(từ Epic 11: Tài khoản Thành viên do Owner tạo và gán, không còn link mời)*, quét Vé xanh/đỏ dưới 1 giây, tra tay; Owner/Admin theo dõi check-in realtime và thu hồi CTV *(từ Epic 10: Owner và Thành viên Sự kiện có quyền tương ứng)*. Kiểm thử tải phần quét (NFR-2) và đo p95 ở staging chuyển sang Story 9.2.

### Story 5.1: Link mời CTV và tab Check-in

> **Ghi chú 26/12/2026:** Link mời CTV đã gỡ ở Epic 11 (09/12/2026): Owner tạo Tài khoản Thành viên rồi gán vào Sự kiện. PRD FR-2, FR-26.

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

> **Ghi chú 26/12/2026:** Bước nhận lời mời đã gỡ ở Epic 11 (09/12/2026): CTV đăng nhập bằng Tài khoản Thành viên được gán. PRD FR-2, FR-26.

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

> **Ghi chú 26/12/2026:** Từ Epic 11 (09/12/2026), thu hồi và khôi phục áp cho Tài khoản Thành viên; không còn link cũ để vào lại. PRD FR-26.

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

Người mua báo cáo Sự kiện; Quản trị Tingee khóa/mở khóa Sự kiện hoặc BTC và hủy Sự kiện đang bị khóa; BTC hủy Sự kiện kèm danh sách hoàn tiền; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý. *(Story 7.7 đóng 01/12/2026; 7.5 và 7.6 viết lại 12/12/2026; 7.6 thu gọn 26/12/2026: lệnh nội bộ, không có màn.)*

### Story 7.1: Hủy Sự kiện

> **Ghi chú 26/12/2026:** "Vé của tôi" và link mời CTV không còn (FR-22, FR-26). Quy tắc hủy giữ nguyên.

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

> **Ghi chú 26/12/2026:** Báo cáo không cần đăng nhập, giới hạn theo IP. PRD FR-35. Code còn đòi đăng nhập, sửa ở E7-3.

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

> **Ghi chú 26/12/2026:** TOTP đã gỡ 01/12/2026, PR #132: `/admin` dùng mật khẩu và giới hạn dải IP. PRD FR-4, R-17.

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

> **Ghi chú 26/12/2026:** Mason thu gọn: bỏ màn `/admin` › "Yêu cầu dữ liệu" và route dưới `/v1/admin`. Còn hai phần: ghi rõ kênh liên hệ, và một lệnh nội bộ cùng kiểu `account:reset-password`. PRD FR-38, spine AD-24.

As a Người mua hoặc Owner,
I want yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý xử lý dữ liệu,
So that dữ liệu của tôi không còn được dùng, đúng quyền của tôi theo NĐ 13/2023.

**Acceptance Criteria:**

**Given** màn đồng ý (`/dong-y`), trang chính sách dữ liệu và chân email Vé
**When** người dùng đọc phần quyền của mình
**Then** thấy cách gửi yêu cầu xóa dữ liệu hoặc rút đồng ý qua kênh liên hệ của Tingee (kênh do Mason chốt cùng pháp chế, action item E7-2), thay cho câu hứa tự làm được "bất kỳ lúc nào" (FR-38)
**And** ở chân email Vé, cách gửi yêu cầu chỉ là chữ (tên kênh, địa chỉ hoặc số điện thoại), không có link nào, kể cả `mailto:` (FR-23) *(26/12/2026)*
**And** trang chính sách nêu đúng dữ liệu đang thu của Người mua (họ tên, SĐT, email, giới tính, tuổi, câu trả lời form), và không nói Người mua dùng email để đăng nhập *(26/12/2026)*
**And** cách xác minh người yêu cầu (chủ email hoặc SĐT trên Đơn) ghi cùng hướng dẫn chạy lệnh trong README

**Given** Quản trị Tingee nhận một yêu cầu đã xác minh
**When** chạy lệnh nội bộ `account:delete-data <email hoặc SĐT> --by <email người chạy> --request <mã yêu cầu>` mà không có `--confirm` `[ASSUMPTION: tên lệnh và tên cờ]`
**Then** lệnh chỉ xem trước, không đổi gì: các bản ghi khớp (`buyer_record`, `owner_account`), số Đơn, Vé còn hiệu lực của Sự kiện chưa diễn ra, Đơn `pending`, Đơn sẽ được giữ liên hệ (Đơn `review`, Đơn trong danh sách hoàn tiền chưa `refunded`, Đơn có mục Cần xử lý còn `open`); mỗi lần xem ghi audit `platform_admin.read` (AD-26)
**And** `--by` phải là tài khoản có cờ `platform_admin`; thiếu `--by` hoặc `--request`, sai cờ, hoặc không tìm thấy ai thì thoát với mã lỗi, không đổi gì
**And** Tài khoản Thành viên không bao giờ khớp

**Given** người đó đang là Owner của một BTC, hoặc còn Đơn `pending`
**When** chạy lệnh, có hay không có `--confirm`
**Then** lệnh từ chối và in rõ lý do: "Cần chuyển quyền Owner trước (Story 10.5)" hoặc "Chờ Đơn đang thanh toán kết thúc" (AD-24)
**And** ngoại lệ: yêu cầu là của Người mua mà email nay thuộc một `owner_account` thì chỉ ẩn danh các Đơn mang email đó, không đòi chuyển Owner, không đụng tài khoản (AD-24)

**Given** người đó có Đơn `review`, Đơn thuộc danh sách hoàn tiền chưa `refunded`, hoặc Đơn có mục Cần xử lý còn `open`
**When** chạy lệnh với `--confirm`
**Then** vẫn xóa, nhưng email và SĐT trên các Đơn đó được giữ lại để BTC liên hệ hoàn tiền; lệnh in ra các Đơn này. Khoản đó đóng thì hệ thống tự ẩn danh Đơn, không phải chạy lại lệnh (FR-38) *(26/12/2026)*

**Given** đủ điều kiện và có `--confirm`
**When** lệnh gọi `flows.deleteAccount`
**Then** `identity` vô hiệu đăng nhập và xóa mọi phiên (với Owner cũ). Lệnh thay `users.email` và SĐT của bản ghi bằng giá trị ẩn danh duy nhất, gỡ mọi liên kết `accounts` ngay, không chờ job, rồi enqueue `<module>.anonymize-user` cho từng mô-đun có cột cá nhân khai báo trong `packages/contracts` (FR-38, AD-24)
**And** kết nối Google Sheets người đó cấp chuyển `auth_revoked` (`grantor_removed`) trong cùng transaction (AD-23)
**And** kết nối `auth_revoked` không giữ refresh token. Mọi lệnh chuyển `auth_revoked` (`invalid_grant`, người cấp thu hồi quyền, `grantor_removed`) xóa trắng `refresh_token` trong cùng UPDATE. Cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038), và migration xóa trắng token của các kết nối đang `auth_revoked`. "Kết nối lại" vẫn chạy vì luôn lấy token mới qua OAuth. Không gọi endpoint revoke của Google (AD-23, NFR-8) *(Mason chốt 28/11/2026, retro Epic 6 K5)*
**And** audit ghi người làm, mã yêu cầu và loại yêu cầu (xóa hay rút đồng ý), không ghi giá trị cá nhân; lệnh không in SĐT hay email đầy đủ ra màn hình hay log
**And** chạy lại lệnh cho người đã xóa thì báo không tìm thấy, không đổi gì

**Given** job `anonymize-user` chạy
**When** xong
**Then** tên, SĐT, email trên Đơn và Vé được thay bằng giá trị ẩn danh; Giới tính và Tuổi trên Đơn được xóa trắng *(26/12/2026: hai trường thêm từ 01/12/2026, FR-9)*. Đơn, `payment_events` và `audit_events` không bị xóa cứng; số tiền, mã Đơn và thời điểm được giữ ở dạng tối thiểu (FR-38, NFR-8)
**And** giá trị ẩn danh của `orders.buyer_phone` và `orders.buyer_email` là giá trị mà `parseLookupQuery` (`packages/contracts/src/checkin.ts`) từ chối, nên tra tay không bao giờ ra Vé đã ẩn danh. Có test tra tay bằng chính giá trị ẩn danh *(retro Epic 5 S6)*
**And** người đó không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra, trừ các Đơn đang giữ liên hệ để hoàn tiền ở AC trên. Vé đã phát vẫn check-in được bằng mã, nhưng không tra tay được (AD-24)
**And** handler `ordering.anonymize-user` dùng chính `tx` để enqueue `integration.sheet_row_changed` cho mọi Đơn bị ẩn danh, để lần flush kế tiếp ghi giá trị ẩn danh lên Sheet. Kết nối đang `auth_revoked` thì dòng được giữ trong hàng tồn đọng và ghi đè khi BTC kết nối lại (Story 6.5, 6.6, AD-12, AD-23) *(retro Epic 6 K2)*
**And** cột cá nhân ngoài Đơn được xử lý như sau:
  - `event_reports.reporter_user_id`, `reporter_ip_hmac`: gỡ; migration cho phép `NULL`, sửa `UPDATE_PROTECTED_COLUMNS`.
  - `event_reports.description`: ẩn danh.
  - `payout_accounts.created_by`, `account_name`, `account_last4` của các lần thử thất bại: xóa trắng.
  - Id Quản trị Tingee trên `moderation_log`, `event_reports.closed_by`, `events.locked_by`, `organizations.locked_by`: giữ nguyên, vì là tài khoản nội bộ và không đi qua luồng này.

**Given** người đó mua Vé lại bằng cùng email sau khi xóa
**When** tạo Đơn
**Then** tạo `buyer_record` mới, không nối với dữ liệu cũ. Unique email không trùng, vì email cũ đã được thay

**Given** yêu cầu là "Rút lại đồng ý" (không phải "Xóa dữ liệu")
**When** chạy lệnh với cờ loại yêu cầu là rút đồng ý
**Then** hệ quả giống xóa ở MVP; thời điểm rút đồng ý được lưu; bản xem trước nói rõ điều này (FR-38, NFR-8)

**And** có test kiểm mỗi cột cá nhân trong danh mục đều có handler ẩn danh; thiếu thì test fail
**And** thời hạn lưu dữ liệu Người mua (PRD Câu hỏi mở #8) chưa thuộc story này; chờ pháp chế (E7-2)

**Cần chốt khi làm** *(26/12/2026)*:
- Giao diện chuyển quyền Owner đang ẩn từ 14/12/2026, nên Owner bị từ chối xóa chưa có đường tự chuyển quyền. Hiện lại giao diện đó, hoặc Quản trị Tingee làm thay bằng lệnh nội bộ.
- Kênh nhận yêu cầu (email hoặc SĐT nào): Mason chốt cùng pháp chế, E7-2.
- SĐT, email và địa chỉ liên hệ của BTC trên `organizations` khi người yêu cầu là Owner cũ: BTC mới đổi, hay ẩn danh theo yêu cầu.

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

## Epic 8: Lan truyền *(bỏ, 26/12/2026)*

Social Ticket Card cho Story; dòng giới thiệu Tickee ở trang Sự kiện và email Vé.

### Story 8.1: Social Ticket Card để đăng Story

> **Ghi chú 26/12/2026:** Bỏ, không làm. FR-25 bỏ 26/12/2026.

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

> **Ghi chú 26/12/2026:** Bỏ, không làm. FR-36 bỏ 26/12/2026.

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

> **Ghi chú 26/12/2026:** Thông báo Token (FR-34) và đổi key Tingee (FR-5) không còn. Giao diện chuyển quyền Owner đang ẩn từ 14/12/2026.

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
**Then** có một ô "Số điện thoại hoặc email" (đổi 29/12/2026; trước đó "SĐT, email hoặc tên đăng nhập") (vẫn nhận tên đăng nhập; `type="text"`, `autocomplete="username"`, `autocapitalize="none"`, `autocorrect="off"`, `spellcheck="false"`) và ô mật khẩu (`autocomplete="current-password"`); sai thì hiện một lỗi chung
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

## Epic 12: Làm mới giao diện "Mực & Chanh" *(thêm 15/12/2026, chỉ sửa lớp giao diện)*

Người mua, BTC, Thành viên soát vé và Quản trị Tingee dùng Tickee với bộ nhận diện mới "Mực & Chanh". Ở Trang Sự kiện, Checkout, Trang Đơn và Landing, giao diện rực: khối mực, điểm nhấn chanh, chữ Bricolage cỡ lớn. Dashboard BTC và Quản trị Tingee tiết chế hơn, nút chính màu chanh. Ở cổng, CTV liếc là đọc được kết quả quét trong mọi điều kiện ánh sáng. Tương phản và vòng focus đạt WCAG 2.2 AA ở cả chế độ sáng và tối. Hành vi, câu chữ, dữ liệu và route giữ như code.

**Nguồn:**
- UX-DR47 đến UX-DR117, trong mục "Lượt làm mới giao diện Mực & Chanh" của Requirements Inventory.
- Spine `ux-designs/ux-tickee-2026-12-15/`: `DESIGN.md` quy định hình, `EXPERIENCE.md` quy định hành vi.
- Mock trong `ux-designs/ux-tickee-2026-12-15/mockups/`.

Khi các nguồn lệch nhau:
- AC lệch spine thì spine thắng.
- Spine lệch code về câu chữ, cấu trúc, dữ liệu, route hay điều hướng thì code thắng.
- Mock lệch spine thì spine thắng. Danh sách các chỗ lệch nằm ở EXPERIENCE.md › Open items › Xung đột mock.

**Thứ tự:**
- Làm 12.1, rồi 12.2, rồi 12.3.
- Sau 12.3, làm 12.4 đến 12.13 theo thứ tự nào cũng được, vì mỗi story chỉ chạm bề mặt của nó. Ngoại lệ: 12.5 làm sau 12.4, vì Checkout dùng `purchase-bar` do 12.4 dựng.
- 12.14 và 12.15 làm cuối, theo thứ tự nào cũng được.
- Story 7.6 (đang ở backlog) thêm màn Quản trị Tingee. Nên làm 7.6 trước 12.13. Nếu làm 7.6 sau 12.3 thì dựng thẳng theo "Mực & Chanh". *(26/12/2026: 7.6 không còn thêm màn.)*

Trong lúc làm epic, giao diện sẽ lẫn cũ và mới. Điều này chấp nhận được vì chưa có môi trường thật (Epic 9 đóng không làm). Mason commit cả lượt khi giao diện xong.

**Ràng buộc chung:** xem "Ràng buộc lượt Mực & Chanh" ở Requirements Inventory. Các AC dưới đây áp dụng cho **mọi story của Epic 12**. Từng story không chép lại:

**Given** diff của story
**When** review
**Then** diff chỉ chạm lớp giao diện trong `apps/web`: JSX, `className`, `globals.css`, component thuần hiển thị, hằng số thuần hiển thị
**And** diff không chạm `apps/api`, `packages/contracts`, database, hook, state, data fetching, route, guard, redirect, middleware, luồng thanh toán Tingee hay phân quyền
**And** không sửa `lib/checkin/scan-view.ts` và `lib/organizer/nav.ts`
**And** trong `lib/`, chỉ sửa hằng số mà CSS dùng. Hằng số do một hàm trả về thì không sửa, ví dụ `FALLBACK_PRIMARY_COLOR`
**And** mọi móc kiểm giữ nguyên: `data-slot`, `data-*` mang trạng thái, role, `aria-*`, tên truy cập. Khi cấu trúc DOM đổi, móc đi theo phần tử mang nghĩa đó
**And** câu chữ giữ như code, trừ chỗ spine ghi đổi. Câu chữ trong mock chỉ để minh họa
**And** từ 12.4 đến 12.13, file nào story chạm mà còn class chữ cũ (`text-meta`, `text-headline`, `text-amount`) thì đổi sang tên mới theo DESIGN.md › Typography › Vai trò. 12.1 giữ các tên cũ làm alias tạm; 12.14 xóa alias

**Given** story đã xong
**When** chạy kiểm tra
**Then** `pnpm typecheck`, `pnpm test`, `pnpm lint:deps` và `pnpm test:e2e` đều qua
**And** e2e chỉ được sửa selector hoặc câu chữ, không đổi điều kiện kiểm
**And** unit test chỉ được sửa snapshot thuần hoặc assertion về `className`
**And** chuyển động đang có giữ nguyên: marquee và hiện dần khi cuộn của Landing, `product-demo` tự chuyển tab, `ticket-rise`, rung (Q9, A8 còn mở)

**Given** bề mặt mà story chạm tới
**When** kiểm trên trình duyệt
**Then** đã xem ở cả chế độ sáng và tối, ở màn rộng 390px và trên desktop
**And** đã đối chiếu mock của bề mặt đó, nếu có
**And** tương phản của các cặp màu đã dùng đúng như DESIGN.md › Colors › Tương phản đã kiểm, không dùng cặp nào trong bảng "Cấm"

**Given** mock vẽ một phần tử cần lối vào điều hướng, fetch hay trường dữ liệu mới
**When** dựng
**Then** không dựng phần tử đó (Q2, Q3, Q4, N6)
**And** chỗ nào giao diện mới có vẻ đòi đổi hành vi thì giữ hành vi như code, rồi ghi câu hỏi vào EXPERIENCE.md › Open items

### Story 12.1: Nền màu, chữ, logo và chế độ tối

As a người dùng Tickee,
I want mọi màn của Tickee dùng chung bảng màu, kiểu chữ, bo góc và logo "Mực & Chanh" ở cả chế độ sáng lẫn tối,
So that tôi nhận ra Tickee ở mọi nơi, đọc rõ chữ tiếng Việt có dấu, và đổi Sáng ↔ Tối mà không gặp chỗ lệch màu.
**UX-DR:** UX-DR47–53
**Mock:** `color-themes-1.html#vD`, `type-specimens-1.html#p1` (chỉ tham chiếu, spine thắng)

**Acceptance Criteria:**

**Given** `app/globals.css`
**When** dựng token màu
**Then** `:root` mang giá trị sáng, `[data-theme='dark']` mang giá trị `-dark` của đủ 83 khóa `colors` trong frontmatter DESIGN.md
**And** khóa không có cặp `-dark` dùng chung hai chế độ: `on-brand`, `ink-foreground`, `ink-muted`, `ink-border`, `focus-on-brand`, `duotone-*`, `halftone-dot`, `scan-*`, `qr-module`, `qr-plate`, `scrim`
**And** chín khóa `[ASSUMPTION]` mang đúng giá trị spine đang ghi: `hover-dark`, `input-border`, `input-border-dark`, `scan-valid`, `scan-invalid`, `chart-bar-muted-dark`, `chart-band-dark`, `chart-tooltip-dark`, `scrim`
**And** pastel (`pastel-lime`, `pastel-pink`, `pastel-sky`, `pastel-peach`, `pastel-lilac`) chỉ dành cho `tag`
**And** tone `success`, `warning`, `danger` và bản `-bg` chỉ dành cho badge, banner, chữ trạng thái và nút phá hủy
**And** component dẫn màu qua biến CSS hoặc utility Tailwind sinh từ biến, không viết hex rời trong `className`

**Given** biến shadcn trong `globals.css`
**When** ánh xạ theo DESIGN.md › Colors › Ánh xạ biến shadcn (sáng → tối)
**Then** `--background` là `{colors.page}` → `page-dark`
**And** `--foreground` và mọi `--*-foreground` trung tính là `{colors.text}` → `text-dark`
**And** `--card`, `--popover` là `{colors.surface}` → `surface-dark`
**And** `--primary` / `--primary-foreground` là `{colors.brand}` / `{colors.on-brand}` → `brand-dark` / `on-brand`
**And** `--secondary`, `--muted` là `{colors.sunken}` → `sunken-dark`; `--muted-foreground` là `{colors.muted}` → `muted-dark`
**And** `--accent` (nền hover) là `{colors.hover}` → `hover-dark`
**And** `--destructive` / `--destructive-foreground` là `{colors.danger}` / `{colors.on-danger}` → `danger-dark` / `on-danger-dark`
**And** `--ring` là `{colors.focus}` → `focus-dark`
**And** `--border` là `{colors.border}` → `border-dark`; `--input` là `{colors.input-border}` → `input-border-dark`. `--input` không còn trùng `--border` như code, để viền ô nhập đạt 3:1

**Given** biến riêng Tickee trong `globals.css`
**When** đổi giá trị theo DESIGN.md › Colors › Biến riêng Tickee
**Then** tên biến giữ nguyên, chỉ đổi giá trị: `--stage`, `--bar` = `ink` → `ink-dark`; `--stage-foreground`, `--stage-muted`, `--stage-line` = `ink-foreground`, `ink-muted`, `ink-border`; `--stage-fallback` = `duotone-mid`; `--brand-border` = `ink-accent`; `--brand-text` = `brand-text` → `brand-text-dark`
**And** `--{success,warning,danger}-{text,subtle}` = `{tone}`, `{tone}-bg` → bản `-dark`
**And** `--neutral-text`, `--neutral-subtle` = `muted`, `sunken`
**And** `--scan-success`, `--scan-danger`, `--scan-foreground` = `scan-valid`, `scan-invalid`, `scan-foreground`
**And** `--btn-on-light-bg` / `--btn-on-light-fg` mang giá trị `components.button-ink`: sáng `{colors.ink}` / `{colors.ink-accent}`, tối `{colors.text-dark}` / `{colors.page-dark}` (code tối đang trỏ `--primary`)
**And** có các biến mới, mỗi biến kèm `--color-*` tương ứng trong `@theme inline`: `--ink-accent`, `--focus-on-ink`, `--focus-on-brand`, `--scan-danger-foreground` (`on-scan-invalid`), `--scan-stripe`, `--scan-aim-dim`, `--pastel-*`, `--chart-*`, `--hover`, `--scrim`

**Given** `THEME_CONFIG.themeColors` trong `lib/theme.ts`
**When** trình duyệt đọc `meta theme-color`
**Then** giá trị bằng `--background`: `{colors.page}` `#F5F5F0` ở sáng, `{colors.page-dark}` `#0B0C08` ở tối. Code đang là `#F7F3F2` / `#0B0809`
**And** `THEME_SCRIPT` và cách gắn `data-theme` giữ như code

**Given** `app/layout.tsx`
**When** nạp font qua `next/font/google`
**Then** có hai font sau (code đang chỉ có Be Vietnam Pro 400/500/700): `Bricolage_Grotesque({ subsets: ['vietnamese', 'latin'], axes: ['opsz', 'wdth'], variable: '--font-display', display: 'swap' })`; `Be_Vietnam_Pro({ subsets: ['vietnamese', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' })`
**And** `@theme` có `--font-display`; chữ Bricolage dùng `font-optical-sizing: auto`
**And** Mã Đơn dùng monospace hệ thống
**And** font không chặn hiển thị (`display: swap`); `lang="vi"` giữ

**Given** thang chữ trong `@theme`
**When** thay các `--text-*` cũ: `display`, `headline`, `title`, `body`, `input`, `label`, `meta`, `eyebrow`, `button`, `amount`, `total`, `scan-result`, `scan-detail`, `code`
**Then** có đủ 28 token `typography` của frontmatter, cỡ, nét, line-height và letter-spacing đúng frontmatter: `display-xl`, `display`, `display-sm`, `display-xs`, `display-stat`, `display-light`, `wordmark`, `h1`, `h2`, `h3`, `title`, `body`, `body-sm`, `caption`, `caption-strong`, `eyebrow`, `label`, `button`, `button-sm`, `price`, `total`, `figure`, `figure-lg`, `stamp`, `code`, `code-sm`, `scan-result`, `scan-detail`
**And** Bricolage dùng cho display, `h1`–`h3`, giá, số liệu, tem, wordmark
**And** Be Vietnam Pro dùng cho thân chữ, nhãn, nút, bảng, form; không dùng Bricolage cho thân chữ
**And** dưới `md`, mọi token display thu về `{typography.display-sm}` `[ASSUMPTION]`
**And** line-height của display không dưới 1.0
**And** chữ trong ô nhập là `{typography.body}` 16px

**Given** tiêu đề và số trên mọi màn
**When** hiển thị
**Then** khung tiêu đề không có `overflow: hidden`, nên dấu của Ở, Ẩ, Ữ không bị cắt
**And** chữ hoa chỉ tạo bằng `text-transform` của CSS, ở `eyebrow` và nhãn nhỏ trên cuống vé; chuỗi helper giữ nguyên
**And** không viết hoa chữ Bricolage cỡ lớn
**And** mọi số tiền, số Vé, giờ, đếm ngược và mã dùng `tabular-nums`; KPI dùng thêm `lining-nums`
**And** tiêu đề trộn đậm–mảnh dùng `{typography.display-light}` tối đa một lần. Phần mảnh là `<span>` trong cùng heading
**And** với tên Sự kiện, chỉ trộn đậm–mảnh khi tên có " — " (A11)

**Given** bo góc, khoảng cách và chiều sâu trong `@theme`
**When** dựng
**Then** bo góc mới (code đang là sm 10, md 12, lg 18, xl 20): `--radius-xs` 8px, `--radius-sm` 12px, `--radius-md` 16px; `--radius-lg` 20px, `--radius-xl` 24px, `--radius-2xl` 28px; `--radius` 12px
**And** thang 4px giữ; đủ token `spacing` của frontmatter thành `--spacing-*`
**And** biến đã có giữ tên, đổi giá trị: `control-height` 50 → 48, `card-padding` 14 → 20; `sidebar-width` 256 → 248, `purchase-bar` 70 → 80; `content-max-landing` 1120 → 1280, `qr-plate-padding` 12 → 14
**And** có biến mới: `gutter-desktop` 32, `block-inset-mobile` 10, `block-padding-desktop` 56; `card-padding-sm` 16, `grid-gap` 14, `grid-gap-wide` 16, `section-landing` 40; `control-height-sm` 40, `control-height-toolbar` 44, `control-height-lg` 56, `control-height-bar` 52; `nav-item-height` 42, `topbar-height` 60, `buy-panel-width` 420; `qr-plate` 224, `ticket-notch` 28
**And** `--elevation-card` = `0 0 0 1px var(--border)` ở cả hai chế độ: mọi `shadow-card` thành hairline mà không sửa `className`. Không còn bóng ấm của bộ cũ
**And** thứ tự lớp từ dưới lên: nội dung → `purchase-bar` → Sheet/Dialog → toast → `scan-result-overlay`
**And** xoay kiểu sticker chỉ có ở bề mặt Người mua và Landing. Không xoay ở Checkout, Trang Đơn (A10), và không bao giờ xoay trong Dashboard

**Given** `components/tickee/wordmark.tsx` và `lib/logo-mark.ts`
**When** hiển thị logo
**Then** hình vé có cuống bấm lỗ giữ nguyên (`LOGO_MARK_PATH` không đổi), chỉ đổi màu; màu coral của `imports/logo-icon.svg` hết hiệu lực
**And** trên nền sáng: icon và chữ "tickee" là `{colors.text}`
**And** trên khối mực (`tone="stage"`) hoặc ở chế độ tối: icon là `{colors.ink-accent}`, chữ là `{colors.ink-foreground}`
**And** không có logo chanh trên nền trắng hay nền sáng
**And** chữ "tickee" viết thường, `{typography.wordmark}` (Bricolage 24/800); icon 30px theo `components.wordmark` (code `size-7`)
**And** link về `/` giữ tên truy cập "Tickee — Trang chủ"

**Given** favicon, apple icon và ảnh OG
**When** hiển thị
**Then** `app/icon.svg` tô `#111209`, đổi sang `#D2FF3F` khi `prefers-color-scheme: dark`. Favicon theo hệ thống, không theo nút đổi giao diện trong app. Code đang là `#CF2147` / `#FF4D6A`
**And** ba file sau có nền mực, icon chanh `[ASSUMPTION]`: `app/apple-icon.tsx`, `app/(landing)/opengraph-image.tsx`, `app/(buyer)/e/[slug]/opengraph-image.tsx`
**And** hằng màu thuần hiển thị giữ tên, đổi giá trị theo token: `LOGO_CORAL`, `LOGO_BRAND_TEXT`, `LOGO_STAGE` của `lib/logo-mark.ts`; `STAGE`, `STAGE_FALLBACK`, `CORAL`, `FOREGROUND`, `MUTED` trong hai file OG
**And** sau story, các file sau không còn hex của bộ "Rạp tối" (`#FF4D6A`, `#CF2147`, `#1C1416`, `#F7F3F2`, `#0B0809`, `#FFF7F8`, `#C9BDBF`): `globals.css`, `lib/theme.ts`, `lib/logo-mark.ts`, `app/icon.svg`, `app/apple-icon.tsx` và hai file OG. Hex rời ở Landing đổi ở 12.7
**And** `FALLBACK_PRIMARY_COLOR` trong `lib/organizer/bank-link-sdk.ts` vẫn là `#FF4D6A`, vì đó là giá trị trả về của `readPrimaryColor()` (N13)
**And** spine chưa nhắc tới `app/manifest.ts` (`background_color`, `theme_color` `#1C1416`): giữ như code, ghi câu hỏi vào EXPERIENCE.md › Open items

**Given** chế độ tối
**When** người dùng bấm nút đổi giao diện ở header, hoặc hệ thống đổi chế độ
**Then** cơ chế `data-theme` và hành vi giữ như code: mặc định theo hệ thống; nút đổi Sáng ↔ Tối hiện cả với khách; lựa chọn lưu trên trình duyệt, tab khác đổi theo; không có JS thì hiện sáng và ẩn nút
**And** màu đổi ngay, không có hiệu ứng chuyển màu `[ASSUMPTION]`
**And** đảo màu không đổi vị trí, kích thước hay nhãn
**And** đổi chế độ tại chỗ không mất lựa chọn, ví dụ số Vé đang chọn ở Trang Sự kiện
**And** QR vẫn đen trên tấm trắng; Màn quét không đổi theo nút (12.6)

**Given** một component tham chiếu `colors.<tên>`
**When** ở chế độ tối
**Then** component tự dùng khóa `-dark` nếu khóa có cặp, nhờ biến trong `[data-theme='dark']`
**And** bảy khóa `*-dark` riêng, dành cho chỗ chữ hay glyph chanh nằm trên nền chanh hoặc nền sáng, có biến đích sẵn trong `globals.css` từ story này. Mỗi khóa gắn vào component ở story của component đó: `purchase-bar.total-color-dark`, `quantity-stepper.increment-foreground-dark` ở 12.4; `wizard-stepper.current-foreground-dark`, `dashboard-sidebar.count-dark`, `filter-chip.selected-foreground-dark`, `filter-chip.count-selected-dark`, `pagination.current-foreground-dark` ở story Dashboard
**And** không chỗ nào để chữ, glyph hay vòng focus chanh trên nền chanh (1.00:1)

**Given** `className` đang dùng tên chữ cũ không còn trong thang mới (đếm ngày 15/12: `text-meta` 237 chỗ trong 85 file, `text-headline` 24 chỗ trong 18 file, `text-amount` 2 chỗ, `text-input` 1 chỗ trong chú thích của `components/ui/input.tsx`)
**When** dựng thang chữ mới (người dùng chốt 15/12: giữ tên cũ làm alias)
**Then** story này **không** đổi tên ở các file đang dùng: `globals.css` giữ `--text-meta`, `--text-headline`, `--text-amount` làm alias tạm, nhận giá trị token mới theo vai trò phổ biến nhất: `text-meta` = `{typography.body-sm}`, `text-headline` = `{typography.h2}`, `text-amount` = `{typography.figure-lg}`; chú thích có `text-input` ghi lại theo `text-body`
**And** cả app đổi sang cỡ, nét và font của thang mới ngay sau story này, không file nào ngoài `globals.css` (và chú thích `input.tsx`) phải sửa vì thang chữ
**And** alias được đánh dấu tạm trong `globals.css` (chú thích "alias tạm, xóa ở Story 12.14"); story bề mặt 12.4–12.13 đổi tên ở các file mình chạm theo DESIGN.md › Typography › Vai trò (`text-meta` → `text-body-sm` hay `text-caption`; `text-headline` → `text-h2` hay `text-h3`; `text-amount` → token của component); 12.14 đổi nốt chỗ còn lại và xóa alias
**And** `className` trùng tên với thang mới giữ nguyên và nhận giá trị mới: `text-title`, `text-body`, `text-label`, `text-eyebrow`, `text-button`, `text-total`, `text-scan-result`, `text-scan-detail`, `text-code`, `text-display`

### Story 12.2: Bề mặt mực, vòng focus và nút

As a người dùng Tickee,
I want nút có hình và màu nhất quán theo từng bề mặt, và vòng focus luôn thấy rõ trên nền sáng, khối mực hay khối chanh,
So that tôi nhận ra ngay hành động chính, và khi dùng bàn phím luôn biết mình đang ở đâu.
**UX-DR:** UX-DR54–57

**Acceptance Criteria:**

**Given** `app/globals.css`
**When** thêm biến có phạm vi theo DESIGN.md › Colors › Biến có phạm vi theo bề mặt
**Then** có đúng ba khối sau. Khối mực `[data-surface="ink"], [data-surface="ink-brand"]` đặt: `--foreground: var(--stage-foreground)`, `--muted-foreground: var(--stage-muted)`; `--border: var(--stage-line)`, `--brand-text: var(--ink-accent)`; `--ring: var(--focus-on-ink)`; `--accent: var(--stage-line)`, `--accent-foreground: var(--stage-foreground)`
**And** khối chanh `[data-surface="brand"], [data-theme='dark'] [data-surface="ink-brand"]` đặt: `--foreground`, `--muted-foreground`, `--border`, `--brand-text` cùng bằng `var(--primary-foreground)`; `--ring: var(--focus-on-brand)`
**And** khối "dừng lại" `[data-surface="scan-stop"]` đặt `--ring: var(--focus-on-ink)`
**And** thuộc tính chỉ phục vụ trình bày: CSS chọn theo nó, JS không đọc theme
**And** giá trị tối của `--bar` không đổi, vì `bottom-tab-bar` và `organization-switcher` dùng chung

**Given** phần tử đang có nền mực trong code
**When** story xong
**Then** `components/tickee/stage-block.tsx` (hiển thị `ink-block`) luôn render `data-surface="ink"`. Nhờ vậy các khối sau, đang là `StageBlock`, đều mang thuộc tính này: `event-hero`, `payment-summary`, `order-success-head`, khối "Sự kiện đã kết thúc", `landing-hero`, khối cuối Landing và các `stat-card`
**And** các phần tử sau cũng mang `data-surface="ink"`: `reassurance-line.tsx`, `bottom-tab-bar.tsx`; `components/ui/tooltip.tsx`; khung `product-demo` (`data-slot="product-demo-frame"`); từng thẻ `landing-stat`
**And** control shadcn trong các khối trên tự có đúng màu, không cần chọn màu từng chỗ: chữ phụ là `{colors.ink-muted}`, không phải `{colors.muted}` (2.85:1); chữ thương hiệu là chanh, không phải ô-liu (2.86:1); vòng focus là `{colors.focus-on-ink}`
**And** phần tử còn lại trong danh sách của UX-DR54 nhận thuộc tính ở story của nó: `purchase-bar` (`ink-brand`) ở 12.4; cuống `ticket-card` ở 12.5; `landing-cta` (`brand`) ở 12.7; `toast` ở 12.3; `dashboard-topbar`, `stat-card-revenue` ở story Dashboard

**Given** rule `:focus-visible` trong `globals.css` (code: `outline` 2px, offset 2px)
**When** thay bằng `components.focus-ring`
**Then** vòng focus là `outline` 3px, `outline-offset` 3px, chỉ hiện khi `:focus-visible`, màu lấy từ `var(--ring)` của bề mặt
**And** màu vòng theo bề mặt: nền sáng `{colors.focus}` `#4A6600` (tối `{colors.focus-dark}`); `data-surface="ink"` và `ink-brand` ở sáng `{colors.focus-on-ink}`; `data-surface="brand"` và `ink-brand` ở tối `{colors.focus-on-brand}`
**And** nút `button-primary` chanh trên nền thường (Dashboard, Quản trị, Dialog) lấy vòng của nền, tức `{colors.focus}` / `{colors.focus-dark}`, không lấy `{colors.focus-on-brand}`. Ở tối vòng cùng màu nút, nhưng lệch 3px nên đứng trên dải nền
**And** bấm chuột không hiện vòng focus
**And** khối `scan-stop` đã có sẵn. Thuộc tính `data-theme`, `data-surface` trên portal của Màn quét (`manual-lookup`, `scan-result-overlay`) gắn ở 12.6, cùng `data-theme` của layout `(checkin)`

**Given** thanh dính ở đáy màn
**When** một phần tử nhận focus bằng bàn phím
**Then** thanh không che phần tử đó (SC 2.4.11)
**And** Người mua: giữ cơ chế `--purchase-bar-clearance`, áp qua `html:has([data-slot='purchase-bar'])` dưới `lg`. Khoảng chừa tính theo `{spacing.purchase-bar}` 80 và không nhỏ hơn `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + safe-area. Phần cộng 20px của code giữ
**And** Dashboard dưới `md`: khi `bottom-tab-bar` hiện, `scroll-padding-bottom` = `{spacing.tab-bar-height}` + safe-area + 6px (độ dày cộng độ lệch vòng focus; Mason chốt 16/12 sau review 12.2). Code đã chừa đáy, nhưng chưa có scroll-padding

**Given** `components/ui/button.tsx`
**When** restyle theo DESIGN.md › Components › Nút
**Then** API giữ nguyên: variant `primary`, `primary-on-light` (mặc định), `secondary`, `destructive`, `ghost`, `link`; size `default`, `sm`, `icon`; `loading`, `asChild`, `data-slot="button"`
**And** thêm variant `outline` (`button-outline`) và cỡ `lg` `{spacing.control-height-lg}` 56 cho Landing; cả hai chỉ là lớp hiển thị
**And** mọi nút là pill `rounded-full`, kể cả nút icon tròn `{spacing.icon-button}` 40
**And** chữ nút là `{typography.button}` 15/600 (code 16/700)
**And** chiều cao theo cỡ: mặc định `{spacing.control-height}` 48; `sm` `{spacing.control-height-sm}` 40 (bằng `h-10` của code; mock vẽ 38, dựng 40) với chữ `{typography.button-sm}`; nút trong `purchase-bar` `{spacing.control-height-bar}` 52, dựng ở 12.4

**Given** từng biến thể của `button.tsx`
**When** hiển thị ở chế độ sáng và tối
**Then** `primary` là `button-primary`: nền `{colors.brand}` (tối `brand-dark`), chữ `{colors.on-brand}`
**And** `primary-on-light` là `button-ink`, lấy màu qua `--btn-on-light-*`: sáng nền `{colors.ink}` chữ `{colors.ink-accent}`, tối nền `{colors.text-dark}` chữ `{colors.page-dark}`
**And** `secondary` là `button-secondary`: nền `{colors.surface}`, viền 1px `{colors.border}`, chữ `{colors.text}`, hover `{colors.hover}`, bỏ `shadow-card`; không đặt trên mực
**And** `ghost` là `button-ghost`: nền trong, chữ `{colors.text}`, hover `{colors.hover}` qua `--accent`. Trong `data-surface="ink"`, chữ `{colors.ink-foreground}` và hover `{colors.ink-border}` nhờ biến có phạm vi
**And** `outline` là `button-outline`: nền trong, viền 1.5px `{colors.text}`. Trong `data-surface="ink"`, viền và chữ `{colors.ink-foreground}`
**And** `destructive` là `button-destructive`: nền `{colors.danger}`, chữ `{colors.on-danger}`
**And** `link` là `text-link`: `{colors.brand-text}` 600, gạch dưới lệch 3px; trên mực là chanh, qua `--brand-text`

**Given** nút ở trạng thái hover, nhấn, tắt hay đang xử lý
**When** người dùng tương tác
**Then** hover sẫm hơn khoảng 8% `[ASSUMPTION]`
**And** nhấn là `scale(.98)`, thuần hình
**And** hover và nhấn chuyển trong 120–150ms `ease-out`
**And** tắt là `opacity .4` (code `.45`)
**And** `loading` giữ kích thước nút, thay nhãn bằng spinner và chặn bấm lặp như code. Hiệu ứng nhấn không thay spinner hay cơ chế chặn bấm lặp
**And** khi `prefers-reduced-motion: reduce`, nút không scale và không transition (rule hiện có giữ)

**Given** nút ngoài `app/(dashboard)/**` và `app/(admin)/**` vẫn dùng `primary-on-light`
**When** hiển thị
**Then** nút nhận giá trị `button-ink` qua `--btn-on-light-*`, vai trò không đổi: "Thanh toán" (`app/(buyer)/orders/[code]/order-payment.tsx`); nút trong Sheet chính sách hoàn vé của `order-payment.tsx`; "Mua lại" (`order-view.tsx`)
**And** `button-ink` còn dùng ở nút `landing-cta` (12.7) và nút `purchase-bar` ở chế độ tối (12.4)

**Given** `Button` trong `app/(dashboard)/**` và `app/(admin)/**`
**When** đang dùng variant mặc định hoặc ghi `primary-on-light`
**Then** JSX đổi `variant` sang `primary`, nút hiển thị `button-primary` chanh chữ mực. Phạm vi gồm nút không ghi variant (19 chỗ trong 18 file, đếm ngày 15/12), chỗ ghi thẳng `primary-on-light` (`organization-home.tsx`, `scan-event-picker.tsx`, `ticket-types-editor.tsx`, `purchase-form-editor.tsx`, `event-report-detail.tsx`), biểu thức có điều kiện (`link-account-button.tsx`, `member-accounts.tsx`, `event-tabs.tsx`) và hằng cục bộ (`review-actions.tsx`)
**And** các nút sau hiển thị chanh: "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi", "Lưu"/"Thêm" trong Dialog Hạng vé và câu hỏi, "Mở lại", "Requeue", "Mở khóa" (nút xác nhận trong Dialog), "Liên kết tài khoản ngân hàng"
**And** các biến thể khác đổi hình nhờ restyle của `button.tsx`, không cần sửa JSX: `secondary` → `button-secondary` ("Lưu nháp", "Sửa", "Xóa", "Lưu" giới hạn Vé/Đơn); `ghost` → `button-ghost` ("Quay lại" của wizard, "Bỏ lọc"); `link` → `text-link`; `destructive` → `button-destructive`
**And** sau story, không `Button` nào trong hai nhóm route này hiển thị `button-ink`. Mock `key-event-wizard.html` và `key-admin.html` vẽ nút chính màu mực: không làm theo

**Given** `components/tickee/confirm-dialog.tsx` (chỉ dùng trong `app/(dashboard)/**` và `app/(admin)/**`)
**When** nút xác nhận nhận `confirmVariant="primary-on-light"`, ghi thẳng (ví dụ `match-dialog.tsx`) hay qua `confirmVariant={view?.confirmVariant}` (`member-dialogs.tsx`, `checker-list.tsx`)
**Then** nút xác nhận hiển thị `button-primary`: `confirm-dialog.tsx` (hoặc JSX nơi gọi) ánh xạ `primary-on-light` sang `primary`
**And** không sửa `lib/organizer/event-members-view.ts` và `lib/checkin/checker-view.ts`; giá trị `confirmVariant` hai file trả về giữ nguyên
**And** khi `confirmVariant` mặc định là `destructive`, nút hiển thị `button-destructive`; nút hủy `secondary` rộng hết giữ

**Given** nút chính trên các bề mặt người dùng chốt ngày 15/12 (EXPERIENCE.md › Component Patterns › `button-primary`)
**When** JSX đổi `variant` sang `primary`
**Then** các nút sau hiển thị `button-primary`: "Đăng nhập" (`app/(public)/dang-nhap/login-form.tsx`); "Gửi mã", "Đặt lại mật khẩu" (`quen-mat-khau/reset-form.tsx`); "Đăng ký" (`dang-ky/register-form.tsx`); "Đồng ý" (`dong-y/consent-form.tsx`); "Đăng nhập", "Đăng xuất", "Nhận quyền Owner" (`nhan-quyen-owner/ownership-transfer-acceptance.tsx`); "Gửi báo cáo" (`app/(public)/e/[slug]/report/report-form.tsx`)
**And** ba nút ở Soát vé (code đều `primary-on-light`) hiển thị `button-primary`, không thành `button-ink` bản tối có nền sáng: "Bật camera" và "Thử lại" (`app/(checkin)/events/[eventId]/camera-step.tsx`), "Check-in" (`components/tickee/manual-lookup.tsx`)
**And** `chinh-sach-du-lieu/page.tsx` không có `Button` nên không đổi; "Không đồng ý" (`secondary`) của trang Đồng ý giữ

**Given** hành động phụ cần nút có viền, trên mực hoặc trên nền sáng
**When** JSX đổi `variant` sang `outline`
**Then** các nút sau hiển thị `button-outline`: "Chia sẻ" (`app/(buyer)/e/[slug]/event-hero.tsx`, code `primary` sm); "Tra tay" (`components/tickee/scanner-viewport.tsx`, code `secondary`); "Xem cách hoạt động" (`app/(landing)/page.tsx`, code `ghost` + viền)
**And** không dùng `button-outline` cho hành động chính ở bất cứ đâu

**Given** nút mặc định trong các hộp dùng chung sau, mở từ `dashboard-shell.tsx`, `account-menu.tsx` và `app/providers.tsx`, cả trong lẫn ngoài Dashboard: `components/tickee/change-password-dialog.tsx` ("Đổi mật khẩu"); `reauth-dialog.tsx` ("Xác nhận"); `event-access-revoked-dialog.tsx` ("Đồng ý"); `removed-from-organization-dialog.tsx` ("Đồng ý")
**When** dựng
**Then** nút chính của bốn hộp đổi `variant` trong JSX sang `primary` (`button-primary` chanh chữ mực) ở mọi nơi hộp mở, trong lẫn ngoài Dashboard (người dùng chốt 15/12, mở rộng ánh xạ (f) của UX-DR57)
**And** nút phụ và nút hủy giữ ánh xạ của chúng (`secondary` → `button-secondary`, `ghost` → `button-ghost`)

### Story 12.3: Ô nhập và thành phần dùng chung

As a người dùng Tickee,
I want ô nhập, khối mực, badge, banner, hộp thoại, thông báo và trạng thái trống trông giống nhau ở mọi màn,
So that tôi đọc được trạng thái bằng cả chữ, hình và màu, và nhập liệu thoải mái trên điện thoại.
**UX-DR:** UX-DR58–66, UX-DR103 (`radio-filter`, dùng chung cho Dashboard và Quản trị) (`tag` của UX-DR60 dựng ở 12.7, vì chỉ Landing dùng)
**Mock:** `key-admin.html` 1, 2a, 2b, 4, 5; `key-btc-orders.html` 4a, 4b; `key-btc-overview.html` 2; radio: `key-admin.html` 1, 2b, `key-event-wizard.html` 3, 5

**Acceptance Criteria:**

**Given** các ô nhập `components/ui/input.tsx`, `textarea.tsx`, `combobox.tsx` và `components/tickee/text-field.tsx`, `password-field.tsx`, `field-error.tsx`
**When** restyle theo `components.input`
**Then** ô có nền `{colors.surface}`, viền 1px `{colors.input-border}` (≥ 3:1), bo `{rounded.sm}`, không bo pill
**And** ô cao `{spacing.control-height}` 48
**And** chữ là `{typography.body}` 16px; không hạ dưới 16px, để iOS không tự zoom
**And** nhãn `{typography.label}` đặt trên ô
**And** focus dùng vòng focus của 12.2; ô tắt có nền `{colors.sunken}`
**And** ô lỗi (`aria-invalid`) có viền `{colors.danger}`, kèm dòng lỗi của `field-error.tsx`: `{typography.caption}` có icon `OctagonAlert`, không báo chỉ bằng màu. `role="alert"`, `id` và `aria-describedby` giữ
**And** ô trong hàng công cụ danh sách Đơn giữ cao `{spacing.control-height-toolbar}` 44 như code

**Given** Textarea có giới hạn ký tự: "Lý do" khi Khóa, Mở khóa, Hủy Sự kiện ở Quản trị (mock `key-admin.html` 2a, 2b)
**When** hiển thị
**Then** Textarea cao theo `rows` của code (4 dòng, khoảng 128px), padding 11×14
**And** ngay dưới ô là chuỗi gợi ý của code (`lib/admin/moderation.ts`), dạng "Bắt buộc, từ 5 đến 500 ký tự · n/500"
**And** chuỗi gợi ý dùng `{typography.caption}` `{colors.muted}` `tabular-nums`, không đổi màu khi thiếu hay vượt giới hạn
**And** lỗi là một dòng riêng, không gộp vào chuỗi gợi ý
**And** hành vi giữ: đếm sau khi bỏ khoảng trắng đầu và cuối; lỗi chỉ hiện sau khi gõ hoặc rời ô; `aria-describedby` trỏ tới gợi ý và lỗi

**Given** ô mã ở bước 2 của `app/(public)/quen-mat-khau/reset-form.tsx` (`otp-input`)
**When** restyle
**Then** số dùng `{typography.h3}` `tabular-nums`; ô theo kiểu `input`
**And** giữ một `<input>` của code, với `inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength` và việc dán nguyên mã
**And** spine vẽ 6 ô vuông cạnh `{spacing.control-height}`. Nếu vẽ được chỉ bằng CSS mà hành vi không đổi thì dựng theo spine; nếu không thì giữ một ô kiểu `input` và ghi câu hỏi vào EXPERIENCE.md › Open items
**And** không tách thành nhiều ô nhập

**Given** `components/ui/checkbox.tsx` và radio native của Checkout
**When** hiển thị
**Then** checkbox 20px, bo `{rounded.xs}`
**And** checkbox đã chọn có nền mực, dấu tích chanh; ở tối đảo ngược `[ASSUMPTION]`
**And** radio của Checkout giữ native, vùng chạm ≥ 44px như code

**Given** `components/tickee/stage-block.tsx` (hiển thị `ink-block`, giữ tên file)
**When** dùng ở bất cứ bề mặt nào
**Then** khối có nền `{colors.ink}`, chữ `{colors.ink-foreground}`, chữ phụ `{colors.ink-muted}`, nhấn `{colors.ink-accent}`, bo `{rounded.2xl}`, luôn mang `data-surface="ink"`
**And** ở tối, nền khối là `{colors.ink-dark}`, có viền 1px `{colors.ink-border}`
**And** khung khối không tương tác, không bấm được cả khối
**And** mỗi khối tô chanh tối đa một số liệu hoặc một từ khóa, cộng eyebrow
**And** hai khối mực không liền nhau. Ngoại lệ duy nhất: Vé đầu đè 30px lên `order-success-head` (12.5)

**Given** lớp `duotone-image` trong `globals.css`, thuần CSS trên `<img>` đang có
**When** áp cho ảnh Sự kiện (Trang Sự kiện ở 12.4)
**Then** khung có nền `{colors.duotone-highlight}`, bo `{rounded.lg}`
**And** `<img>` dùng `grayscale(1) contrast(1.1)` + `mix-blend-mode: multiply`
**And** `::before` là `{colors.duotone-shadow}` + `mix-blend-mode: lighten`
**And** `::after` là halftone `radial-gradient({colors.halftone-dot} 1px, transparent 1.6px)` ô 5×5px, `multiply`, `pointer-events: none`
**And** không có ảnh hoặc ảnh lỗi: nền `linear-gradient(160deg, {colors.duotone-mid}, {colors.ink} 70%)` + halftone `[ASSUMPTION]`, bố cục không đổi
**And** không tải thêm ảnh
**And** `alt` và `onError` → fallback giữ như code
**And** không đặt chữ lên ảnh duotone
**And** `event-image-picker.tsx` ở Dashboard giữ ảnh gốc (A6)

**Given** `components/tickee/status-badge.tsx` và `tone.ts`
**When** hiển thị badge
**Then** badge cao 24px, bo `{rounded.full}`, chữ `{typography.caption-strong}`
**And** trước chữ có chấm 6px màu `currentColor`; badge luôn có chữ
**And** màu chữ / nền theo tone, ở tối tự dùng `-dark`: success `{colors.success}` / `{colors.success-bg}`, warning và danger theo cùng cách; neutral `{colors.muted}` / `{colors.sunken}`; accent `{colors.on-brand}` / `{colors.brand}` (chưa trạng thái nào dùng, N5)
**And** gán tone giữ như code, `lib` không sửa: `ORDER_STATUS_BADGE` (`lib/reporting/overview.ts`); `TICKET_STATUS_BADGE` (`ticket-card.tsx`); badge Quản trị (`lib/admin/moderation.ts`, `event-report-detail.tsx`)
**And** không dựng các nhãn khác chỉ có trong mock 4a ("Đang mở bán", "Hết vé", "Chưa mở bán") thành badge

**Given** `status-banner.tsx`, `status-banner-stack.tsx` và `offline-banner.tsx`
**When** hiển thị thông báo
**Then** `status-banner` bo `{rounded.lg}`, tiêu đề `{typography.label}`, chi tiết `{typography.body-sm}`, màu theo tone của `status-badge`
**And** icon 20px, mỗi tone một hình như code: success `CircleCheck`, warning `TriangleAlert`, danger `OctagonAlert`, neutral `Info`
**And** đổi trạng thái thì đổi cả màu lẫn icon. Ví dụ "Bị khóa, Đã hủy" (danger, bát giác) → "Đã hoàn tay mọi Đơn." (neutral, i tròn)
**And** hành vi giữ: quy tắc đóng như code; tối đa 2 banner + "+N thông báo"; `aria-live="polite"`; thứ tự theo `STATUS_NOTICE_PRIORITY`, banner Token vẫn còn; Người mua chỉ thấy banner trạng thái Sự kiện
**And** chữ và trạng thái của mô hình key riêng (`lib/reporting/status-notices.ts`, `lib/organizer/payment-service.ts`) chỉ restyle như code, không sửa chữ (Q12)
**And** `offline-banner` có nền `{colors.warning-bg-dark}`, chữ `{colors.warning-dark}` (chỉ dùng ở Màn quét, luôn tối) và dính trên cùng
**And** hành vi `offline-banner` giữ: hiện ngay khi mất mạng, không đóng tay được, tự ẩn khi có mạng lại, camera dừng

**Given** `components/ui/sonner.tsx` và `components/ui/tooltip.tsx`
**When** hiện toast hay tooltip
**Then** toast ở sáng là khối mực nhỏ: nền `{colors.ink}`, chữ `{colors.ink-foreground}`
**And** toast lấy biến của `data-surface="ink"`: chữ phụ `{colors.ink-muted}`, vòng focus `{colors.focus-on-ink}`
**And** nút hành động của toast màu `{colors.ink-accent}` và bấm được bằng bàn phím; icon lỗi `{colors.danger-dark}`
**And** toast ở tối có nền `{colors.surface-dark}`; bo `{rounded.lg}`; hiện trong 200ms
**And** vị trí và thời gian hiện của toast giữ như code. Lỗi chặn luồng hiện tại chỗ, không bằng toast
**And** tooltip có nền `{colors.ink}`, chữ `{colors.ink-foreground}`, bo `{rounded.sm}`, chữ `{typography.caption}`, mũi tên cùng màu nền

**Given** `components/ui/dropdown-menu.tsx`, `popover.tsx`, `command.tsx` và menu của `components/tickee/account-menu.tsx` (`popover-menu`)
**When** mở menu
**Then** menu có nền `{colors.surface}`, viền 1px `{colors.border}`, bo `{rounded.lg}`, padding 6, không bóng
**And** mỗi mục cao 40px, bo `{rounded.sm}`, hover `{colors.hover}`
**And** mục phá hủy có chữ `{colors.danger}` và nằm cuối, sau separator, như code. Ví dụ "Xóa" trong menu hàng của `member-accounts.tsx` (`data-variant="destructive"`)

**Given** `components/ui/dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`
**When** mở Dialog hay Sheet
**Then** Dialog có nền `{colors.surface}`, bo `{rounded.2xl}`, padding `{spacing.card-padding}`, rộng tối đa 448 (`max-w-md`), nằm trên lớp phủ `{colors.scrim}`, không bóng
**And** tiêu đề Dialog `{typography.h3}`, mô tả `{typography.body}` muted
**And** nút "Đóng" (X) tròn `{spacing.icon-button}` ở góc phải trên
**And** footer xếp dọc như code (`DialogFooter` và `AlertDialogFooter` đều là cột): nút xác nhận rộng hết ở trên, nút hủy `button-secondary` rộng hết ở dưới
**And** nút xác nhận của thao tác phá hủy là `button-destructive`, của xác nhận thường là `button-primary`
**And** Sheet có nền `{colors.surface}`, bo hai góc trên `{rounded.2xl}`
**And** Sheet có tay nắm 36×4 chỉ để trang trí (`aria-hidden`). Không kéo để đóng (N8); đóng bằng nút, phím Esc hoặc chạm vào `{colors.scrim}`
**And** Dialog và Sheet mở trong 200–250ms; giảm chuyển động thì không có hiệu ứng

**Given** `components/tickee/confirm-dialog.tsx` (là `Dialog`, không phải `AlertDialog`) và các hộp thoại kế thừa
**When** mở, xác nhận hay hủy
**Then** chỉ restyle, hành vi giữ như code
**And** focus đầu tiên rơi vào trường đầu tiên nếu có (ô "Gõ tên Sự kiện để xác nhận", Textarea "Lý do", radio đối tượng); không có trường thì rơi vào nút đầu footer
**And** đang chạy thì không đóng được, nút xác nhận quay spinner; lỗi hiện thành `status-banner` danger trong hộp; hộp `asForm` nhận Enter là xác nhận
**And** hành vi kế thừa giữ: chỉ một tầng modal; Esc đóng; đóng xong trả focus về nút đã mở hộp; `AlertDialog` cho thao tác phá hủy đặt focus ban đầu ở nút an toàn
**And** Dialog giữ giữa màn ở mọi cỡ màn như code, không thành `sheet` dưới `md` (Quyết định 2 của spec 12.3: code chưa từng có hành vi này; câu hỏi ở EXPERIENCE.md › Open items)

**Given** `components/tickee/empty-state.tsx` (code đang vẽ icon trơn `size-icon-button`, không có ô)
**When** một danh sách hay trang trống
**Then** có ô minh họa 84px, nền `{colors.sunken}`, bo `{rounded.2xl}`, chứa icon lucide 40px `{colors.muted}` nét 1.5, `aria-hidden`
**And** tiêu đề `{typography.title}`; mô tả `{typography.body-sm}`, rộng tối đa 340px
**And** tối đa một nút
**And** câu và icon theo code ở từng chỗ gọi
**And** biến thể nút ở Dashboard, Quản trị theo code: nút phụ là `button-secondary` (ví dụ "Xem Sự kiện"), nút chính là `button-primary` sm
**And** nút của `event-not-found.tsx` là `button-primary` sm, vì trang chỉ render trong Dashboard (Quyết định 2 của spec 12.2)

**Given** `components/ui/skeleton.tsx`
**When** đang tải
**Then** khối skeleton có nền `{colors.sunken}`, bo cùng góc với phần tử thật, giữ nhịp mờ của shadcn
**And** giảm chuyển động thì skeleton đứng yên `[ASSUMPTION]`
**And** bố cục skeleton theo phần tử thật được chỉnh ở story của từng bề mặt (Trang Sự kiện ở 12.4)

**Given** `components/ui/tabs.tsx` (code: dải pill `bg-muted`, mục chọn `bg-card`), dùng ở `admin-console.tsx` và bảy tab của `event-tabs.tsx`
**When** restyle thành tab gạch chân, chỉ bằng `className`
**Then** bỏ nền dải; thêm đường chia 1px `{colors.border}` dưới dải
**And** tab đang chọn có chữ `{colors.text}` 700, vạch 4px bo trên đè lên đường chia; vạch `{colors.ink}` ở sáng, `{colors.ink-accent-dark}` ở tối `[ASSUMPTION]`
**And** tab khác có chữ `{colors.muted}` 500, cao ≥ 40px, `{typography.body-sm}`
**And** giữ Radix (phím mũi tên, `aria-selected`); tab thiếu quyền vẫn ẩn
**And** đổi tab trong ≤ 150ms

**Given** `components/tickee/progress-bar.tsx` và `components/tickee/countdown-chip.tsx`
**When** hiển thị
**Then** `progress-bar` có track `{colors.sunken}`, phần đầy `{colors.ink}` (tối `{colors.brand-dark}`), cao 8px, bo `{rounded.full}`
**And** `progress-bar` thuần hiển thị, luôn kèm số dạng chữ như code ("87 / 170")
**And** `countdown-chip` có viền 1.5px, bo `{rounded.full}`, chữ `{typography.label}` `tabular-nums`
**And** màu `countdown-chip` theo `surface`: `surface="stage"` (trên mực) viền và chữ `{colors.ink-accent}`; `surface="light"` viền và chữ `{colors.text}`
**And** `countdown-chip` không đổi đỏ, không nhấp nháy `[ASSUMPTION]`
**And** prop `surface` và `data-surface={surface}` hiện có của `countdown-chip` giữ. Giá trị `stage`/`light` không trùng khối `ink`/`brand` của 12.2
**And** hành vi giữ: đếm theo `serverNow`; về 0 thì hiện "Đang xác nhận thanh toán"; trình đọc màn hình chỉ nghe mốc 5 phút và 1 phút

**Given** mọi radio native trong `fieldset` của Dashboard và Quản trị: bộ lọc "Chờ xử lý / Tất cả" (`(admin)/admin/event-reports.tsx`); đối tượng của "Khóa Sự kiện hoặc BTC?" (`bao-cao/[eventId]/moderation-dialogs.tsx`); bản xem trước Form mua (`components/tickee/purchase-form-preview.tsx`, `purchase-form-editor.tsx`); `su-kien/[eventId]/event-payout-account.tsx`, `su-kien/[eventId]/member-permissions-field.tsx`, `can-xu-ly/match-dialog.tsx`
**When** dựng `radio-filter`
**Then** vòng 20px dựng chỉ bằng CSS trên `input` (`appearance: none` + viền + chấm bằng `radial-gradient`), đặt một lần, ví dụ một lớp chung trong `globals.css`
**And** chưa chọn: viền 1.5px `{colors.input-border}`, nền `{colors.surface}`
**And** đã chọn: viền 2px `{colors.text}` + chấm 10px `{colors.text}`
**And** ở tối các màu tự thay giá trị `-dark`
**And** hàng nhãn `{typography.body}`, vùng chạm ≥ 44px (`min-h-11`), khoảng cách 8px dọc · 16px ngang
**And** `legend` giữ như code; ở bộ lọc báo cáo là "Lọc nhóm báo cáo" `sr-only`
**And** radio vẫn là radio native, không đổi thành chip hay `segmented-control`
**And** phím mũi tên chuyển lựa chọn; đổi lựa chọn ở bộ lọc là đổi danh sách, không bấm thêm nút; vòng focus là vòng chung
**And** radio của Checkout và form báo cáo của Người mua không thuộc story này

**Given** radio ở trạng thái tắt
**When** đó là đối tượng "Đang bị khóa" trong "Khóa Sự kiện hoặc BTC?" (`fieldset data-slot="lock-target"`; mock `key-admin.html` 2b)
**Then** viền `{colors.border}`, nền `{colors.sunken}`; nhãn giữ màu chữ
**And** dòng "Đang bị khóa" bên dưới dùng `{typography.body-sm}` muted (code `text-meta`)

**Given** radio `disabled` của bản xem trước Form mua (`fieldset data-slot="purchase-form-field"`; mock `key-event-wizard.html` 3, 5)
**When** xem
**Then** viền `{colors.input-border}`, nền `{colors.sunken}`, nhãn `{colors.text}`
**And** không có `opacity .4`, để bản xem trước đọc được như Người mua sẽ thấy
**And** hai kiểu tắt được phân biệt bằng `data-slot` có sẵn của `fieldset`, không thêm thuộc tính trạng thái mới

### Story 12.4: Trang Sự kiện và header công khai

As a Người mua,
I want Trang Sự kiện có hero mực với ảnh duotone, thẻ Hạng vé rõ trạng thái và thanh mua nổi dễ bấm,
So that tôi nắm ngay Sự kiện diễn ra khi nào, ở đâu, Hạng vé nào còn, rồi chọn vé và đi tiếp mà không phải tìm nút.
**UX-DR:** UX-DR67–72
**Mock:** `direction-ink.html` 2a–2c (chỉ tham chiếu phong cách); `key-checkout.html` C1–C3 cho `purchase-bar` ở Checkout

**Acceptance Criteria:**

**Given** `components/tickee/site-header.tsx` ở layout `(public)` (bản 12.4 ban đầu: cả `(buyer)`; từ 29/12/2026 luồng mua vé ở `(buyer)` không có header)
**When** hiển thị
**Then** header có nền `{colors.page}`; logo `components.wordmark` đổi màu theo nền (12.1)
**And** bên phải đúng các nút code đang có: nút đổi giao diện (`theme-toggle.tsx`) tròn `{spacing.icon-button}` viền 1px; với khách là "Đăng nhập" (`account-menu.tsx`, code `ghost` sm) đổi sang `secondary` sm, hiển thị `button-secondary` sm; khi đã đăng nhập là menu tài khoản như code, không có "Vé của tôi"
**And** không dựng nút Chia sẻ ở header (N6)

**Given** `app/(buyer)/e/[slug]/event-hero.tsx`
**When** Trang Sự kiện hiển thị
**Then** hero là một `ink-block` duy nhất trên trang, `data-surface="ink"`, `data-slot="event-hero"` giữ
**And** hero có padding `{spacing.block-inset-mobile}`, bo `{rounded.2xl}`
**And** dưới `lg`, hero cách mép màn `{spacing.block-inset-mobile}`: gần tràn viền nhưng vẫn lộ bo góc
**And** từ `lg`, hero chia đôi: ảnh nửa trái cao tối thiểu 440px, chữ nửa phải
**And** ảnh màu gốc (đổi 29/12/2026; bản 12.4 ban đầu: qua `duotone-image` của 12.3, nay chỉ là nền khi không có ảnh), cao 210px trên mobile
**And** `data-slot="event-hero-image"` / `event-hero-fallback`, `alt` và `onError` giữ; fallback gradient coral thay bằng fallback của `duotone-image`

**Given** phần chữ của hero
**When** hiển thị
**Then** eyebrow chanh `{typography.eyebrow}` là chuỗi của helper ngày giờ đang có, `formatEventDateTime(startsAt)`, viết hoa bằng CSS. Spine thay chữ "Sự kiện" của code; không dùng định dạng "20.12" của mock
**And** dòng giờ `event-hero-time` (`formatEventTimeRange`) giữ như code; không viết helper định dạng mới. Ngày bị lặp giữa eyebrow và dòng giờ: ghi câu hỏi vào EXPERIENCE.md › Open items
**And** tiêu đề `<h1>`: `{typography.display-sm}` dưới `md`, `{typography.display}` từ `lg`
**And** khi tên Sự kiện có " — ", phần sau " — " xuống dòng, là `<span>` `{typography.display-light}` trong cùng `<h1>`
**And** meta dùng `{typography.body-sm}`; icon `CalendarDays` và `MapPin` của code nằm trong tròn chanh 22px
**And** địa chỉ có gạch dưới chanh 2px, mở Google Maps ở thẻ mới như code; chữ ẩn "(mở bản đồ trong thẻ mới)" giữ

**Given** hàng BTC của hero
**When** hiển thị
**Then** hàng BTC nằm cuối hero, ngăn với phần trên bằng đường `{colors.ink-border}`; gồm avatar chanh, tên BTC và nút `button-outline` "Chia sẻ"
**And** nút "Chia sẻ" dùng Web Share API như code (`shareLink`); không có thì sao chép link và hiện toast
**And** dòng "Tổ chức bởi {organizationName}" (`data-slot="event-organizer"`) chuyển từ dưới hero (`page.tsx`) vào hàng này; câu và móc giữ
**And** spine chưa định nghĩa nội dung avatar: dùng icon `Building2` đang có trong tròn chanh và ghi câu hỏi vào EXPERIENCE.md › Open items
**And** avatar không dùng dữ liệu mới: không logo BTC, không fetch

**Given** mock 2a–2c
**When** đối chiếu hero
**Then** không dựng tag loại Sự kiện trên ảnh (Q4)
**And** không dựng dòng "Khách mời" và "Vé của tôi" ở header của mock 2c
**And** vòng focus trong hero là `{colors.focus-on-ink}`, không phải vòng ô-liu như mock 2c

**Given** Hạng vé đang bán trong `app/(buyer)/e/[slug]/ticket-tiers.tsx` (`data-slot="ticket-tier-row"`)
**When** hiển thị
**Then** thẻ có viền 1px `{colors.border}`, bo `{rounded.xl}`, padding `{spacing.card-padding-sm}`; các thẻ cách nhau `{spacing.stack}`
**And** nền thẻ là `{colors.surface}`; từ `lg` thẻ nằm trong panel trắng nên nền là `{colors.page}`
**And** bên trái thẻ: tên Hạng vé `{typography.label}`; giá `{typography.price}` `tabular-nums` (`ticket-tier-price`); tình trạng chỗ `{typography.caption}` muted (`ticket-tier-status`)
**And** bên phải thẻ là `quantity-stepper`. Chỉ stepper tương tác được; thẻ không nhận focus
**And** Hạng vé đang chọn (số lượng > 0) có viền 2px `{colors.text}`
**And** Hạng vé sắp hết (`tierStatusText` báo `lowStock`; spine ghi ≤ 10, ngưỡng giữ như code): "Còn N vé" `{colors.brand-text}` 700
**And** "Còn N vé" giữ đúng số và cập nhật khi tải trang, khi quay lại tab, như code
**And** mô tả Hạng vé và dòng "Tối đa N vé mỗi Đơn" (`order-limit-note`) giữ như code

**Given** Hạng vé không bán được (`data-slot="ticket-tier-row-unavailable"`)
**When** hiển thị
**Then** Hết vé: nền trong suốt, viền nét đứt 1px `{colors.border}`; tên và giá muted, giá gạch ngang 2px; pill "Hết vé" nền `{colors.sunken}` thay chỗ stepper
**And** Chưa mở bán: như Hết vé nhưng giá không gạch. Nhãn hai dòng gồm "Chưa mở bán" và giờ mở, chữ theo chuỗi của `tierStatusText`; không sửa `lib/event/public-sale.ts`
**And** Đã đóng bán: như Chưa mở bán, không có giờ
**And** trạng thái hiện bằng viền đứt kèm chữ, không chỉ bằng màu; thẻ không nhận focus

**Given** `components/tickee/quantity-stepper.tsx`
**When** người mua chọn số Vé
**Then** track pill nền `{colors.sunken}`, padding 4 (code `rounded-md p-[3px]`)
**And** nút tròn `{spacing.stepper-button}` 34, nền `{colors.surface}`; số 16px 600 `tabular-nums`
**And** nút "+" khi còn tăng được: nền `{colors.ink}`, glyph `{colors.ink-accent}`
**And** ở tối, nút "+" có nền `{colors.text-dark}`, glyph `{colors.page-dark}` (`quantity-stepper.increment-foreground-dark`). Không để glyph chanh trên nền sáng (1.05:1)
**And** nút hết bấm được mất nền đậm, glyph muted `[ASSUMPTION]`; cách tắt nút (`aria-disabled`) giữ như code
**And** hành vi giữ: số bắt đầu từ 0; "+" dừng ở min(số còn lại, giới hạn Vé/Đơn), kèm dòng giải thích; nhãn nút "Giảm số vé {Hạng vé}" / "Tăng số vé {Hạng vé}"

**Given** `components/tickee/purchase-bar.tsx` ở chế độ sáng, trên Trang Sự kiện và Checkout
**When** hiển thị (mock `direction-ink.html` 2a, `key-checkout.html` C1)
**Then** thanh mang `data-surface="ink-brand"`, bo `{rounded.2xl}`, cao `{spacing.purchase-bar}` 80 + safe-area
**And** thanh là khối mực
**And** bên trái thanh là dòng đã chọn (ví dụ "2 × Vé thường") `{typography.caption}` `{colors.ink-muted}` và tổng tiền `{typography.total}` `{colors.ink-accent}` `tabular-nums`
**And** bên phải thanh là `button-primary` cao `{spacing.control-height-bar}` 52; vòng focus `{colors.focus-on-ink}`

**Given** `purchase-bar` ở chế độ tối (mock `key-checkout.html` C2)
**When** hiển thị
**Then** thanh đảo thành khối chanh, chỉ bằng selector `[data-theme='dark'] [data-surface="ink-brand"]`
**And** nền là `{colors.brand-dark}`, lấy từ `--primary`
**And** chữ và tổng tiền là `{colors.on-brand}` (`purchase-bar.total-color-dark`)
**And** nút "Mua", "Đăng ký", "Gửi Đơn" hiển thị `button-ink` bản tối: nền `{colors.text-dark}`, chữ `{colors.page-dark}`
**And** vòng focus là `{colors.focus-on-brand}`
**And** trên thanh chanh không có chữ hay vòng focus chanh; giá trị tối của `--bar` không đổi

**Given** vị trí và hành vi của `purchase-bar`
**When** cuộn trang và chọn Vé
**Then** dưới `lg`, thanh nổi dính đáy, cách hai mép và đáy `{spacing.block-inset-mobile}` + safe-area; nội dung chừa đáy bằng `--purchase-bar-clearance` (12.2)
**And** từ `lg`, thanh nằm tĩnh: trong panel Hạng vé ở Trang Sự kiện; ngay dưới dòng "Chính sách dữ liệu" ở Checkout
**And** hành vi giữ: tổng tiền cập nhật tức thì; chưa chọn Vé thì nút tắt, kèm "Chọn vé để tiếp tục"; Sự kiện miễn phí hiện "Miễn phí" / "Đăng ký"; mọi Hạng vé hết thì thanh giữ vị trí và chiều cao, chỉ hiện chữ "Hết vé"; "Mua" / "Đăng ký" đi thẳng tới Checkout; ở Checkout là "Tổng · N vé" + "Gửi Đơn" (0đ là "Đăng ký")
**And** đổi Sáng ↔ Tối tại chỗ không mất số Vé đang chọn

**Given** bố cục `app/(buyer)/e/[slug]/page.tsx` và `app/(buyer)/layout.tsx` (từ 29/12/2026; trước đó `app/(public)/layout.tsx`)
**When** xem ở 390px, ở `md` và từ `lg`
**Then** dưới `lg`: một cột, lề `{spacing.gutter-mobile}`; thẻ Hạng vé cách nhau `{spacing.stack}`; các khối cách nhau `{spacing.section}`
**And** `md`–`lg`: cột giữa rộng `{spacing.content-max-buyer}`, thanh mua nổi ở đáy (kế thừa `[ASSUMPTION]`)
**And** từ `lg`: lưới `1fr {spacing.buy-panel-width}` (420; code `minmax(0,24rem)`), khoảng cách 24px (code `gap-x-8`)
**And** cột trái từ `lg`: hero chia đôi, rồi thẻ "Giới thiệu" và "Chính sách hoàn vé" (`{colors.surface}`, hairline, `{rounded.xl}`, tiêu đề `{typography.h3}`). Spine gọi thẻ sau là "Lưu ý"; chữ giữ như code
**And** cột phải từ `lg`: panel Hạng vé `{colors.surface}` dính khi cuộn, tiêu đề `{typography.h2}`, chứa `purchase-bar` trong luồng. Spine gọi panel là "Chọn vé"; chữ "Hạng vé" giữ như code
**And** `aside aria-label="Hạng vé"` và `ReportLink` giữ

**Given** Sự kiện đang Tạm ngừng bán, Ẩn, Bị khóa, Đã hủy hay Đã kết thúc
**When** Người mua mở Trang Sự kiện
**Then** `SaleStatusBanner` (`status-banner`) nằm ngay dưới `event-hero`, không lồng vào khối mực; câu giữ như code

**Given** slug sai hoặc Sự kiện còn Nháp, hoặc trang đang tải
**When** Người mua mở `/e/{slug}`
**Then** không tìm thấy: `not-found.tsx` hiện `EmptyState` riêng (icon `SearchX`, "Không tìm thấy Sự kiện này.", mô tả "Kiểm tra lại link BTC gửi bạn.", không nút) theo `empty-state` của 12.3; trang không dùng `components/tickee/event-not-found.tsx` (chỉ render trong Dashboard, nút `primary` theo Quyết định 2 của spec 12.2)
**And** đang tải (`loading.tsx`): skeleton nền `{colors.sunken}` theo bố cục thật, gồm hero bo `{rounded.2xl}` và 2 thẻ Hạng vé bo `{rounded.xl}`
**And** giảm chuyển động thì skeleton đứng yên

**Given** trang Báo cáo Sự kiện `/e/{slug}/report` (`app/(public)/e/[slug]/report/report-form.tsx`) và các trang tài khoản (chưa có mock): Đăng nhập, Quên mật khẩu, Đăng ký, Đồng ý dữ liệu, Chính sách dữ liệu, Nhận quyền Owner (`app/(public)/dang-nhap`, `quen-mat-khau`, `dang-ky`, `dong-y`, `chinh-sach-du-lieu`, `nhan-quyen-owner`)
**When** hiển thị
**Then** các trang theo cường độ tiết chế
**And** trang dựng bằng `site-header`, `input` và `otp-input` (12.3); nút chính là `button-primary` (12.2)
**And** câu chữ, trường, bước và lỗi giữ như code

### Story 12.5: Checkout và Trang Đơn

As a Người mua,
I want Checkout gọn trong một cột sáng, Trang Đơn chờ thanh toán làm nổi số tiền và người nhận tiền, và Vé hiện rõ ngay sau khi thanh toán,
So that tôi tin tiền đi thẳng tới BTC, thanh toán không nhầm, và đưa đúng Mã QR vé cho CTV ở cổng.
**UX-DR:** UX-DR77–82
**Mock:** `key-checkout.html` C1–C3, P1; `key-order-success.html` 1–4; `direction-ink.html` 3a–3c (chỉ lấy hình `ticket-card`, `qr-plate`, `ticket-stamp`)

**Acceptance Criteria:**

**Given** Checkout `/e/{slug}/checkout` (`app/(buyer)/e/[slug]/checkout/page.tsx`)
**When** xem ở 390px và trên desktop (mock C1, C3)
**Then** trang là một cột căn giữa, rộng tối đa `{spacing.content-max-buyer}` ở mọi cỡ màn
**And** đầu trang: tên Sự kiện một dòng `{typography.body-sm}` muted, nằm trên `<h1>` "Tóm tắt Đơn" `{typography.h2}`
**And** không có khối mực tóm tắt Sự kiện, không ảnh, không sticker hay tag (A10)
**And** khối mực duy nhất của Checkout là `purchase-bar` (12.4)
**And** Checkout không có `payment-summary`, `recipient-trust-block`, `reassurance-line`

**Given** thẻ `checkout-summary` (`data-slot="order-summary"`)
**When** hiển thị
**Then** thẻ có nền `{colors.surface}`, hairline `{colors.border}`, bo `{rounded.xl}`, padding `{spacing.card-padding}`
**And** tiêu đề "Vé đã chọn" `{typography.title}` + `text-link` "Sửa lựa chọn"; link về Trang Sự kiện và giữ lựa chọn như code
**And** mỗi Hạng vé một dòng, các dòng ngăn bằng hairline
**And** chân thẻ: "Tổng · N vé" (`order-summary-count`) caption muted + tổng tiền (`order-summary-total`) `{typography.total}` `tabular-nums`

**Given** form Người mua (`checkout-order-form.tsx`)
**When** điền, gửi, gặp lỗi hoặc đang tải
**Then** ô nhập theo `input` (12.3); lỗi hiện ngay tại trường, gồm viền `{colors.danger}` và dòng caption có icon
**And** giữ như EXPERIENCE.md › Form Checkout: thứ tự trường, câu chữ, dấu bắt buộc, tự điền, và cuộn tới lỗi đầu tiên mà `purchase-bar` không che
**And** radio giữ native, vùng chạm ≥ 44px
**And** lỗi không thuộc trường nào là khối `role="alert"` (`checkout-submit-error`) ngay trên `purchase-bar`, có nút "Thử lại" `button-secondary`
**And** form chưa tải: skeleton một khối
**And** form tải lỗi: `status-banner` danger "Chưa tải được form mua" + "Thử lại"
**And** dòng "Chính sách dữ liệu" (`checkout-data-note`) giữ; từ `lg`, `purchase-bar` nằm trong luồng ngay dưới dòng này (mock C3)

**Given** Trang Đơn chờ thanh toán `/orders/{code}?k=…` (`app/(buyer)/orders/[code]/order-payment.tsx`, `data-slot="order-payment"`)
**When** hiển thị (mock P1)
**Then** thứ tự trên xuống giữ như code:
1. tên Sự kiện (`order-event-name`)
2. `payment-summary`
3. `recipient-trust-block`
4. link "Chính sách hoàn vé", mở `sheet`
5. dòng trạng thái (`payment-status`, `aria-live`)
6. nút "Thanh toán"
7. cuối màn: "Tickee không giữ tiền của bạn" (`payment-footer`)
**And** trang là một cột giữa, rộng `{spacing.content-max-buyer}`
**And** trên màn 375×667, thấy được mà không cần cuộn: `recipient-trust-block` với "Tiền chuyển thẳng cho…" và dòng "Tickee không giữ tiền của bạn"

**Given** khối `payment-summary`
**When** Đơn đang chờ thanh toán
**Then** khối là `ink-block` căn giữa, chứa "Số tiền cần trả" `{colors.ink-muted}`, số tiền (`payment-amount`) `{typography.figure-lg}` `{colors.ink-accent}` `tabular-nums`, `countdown-chip` `surface="stage"` "Giữ chỗ còn mm:ss", và "Mã Đơn" + mã (`order-code`) `{typography.code}` monospace
**And** không có QR thanh toán
**And** "Thanh toán" là `button-ink` (variant `primary-on-light` giữ, 12.2), rộng hết cột, nằm ngoài khối mực

**Given** `components/tickee/recipient-trust-block.tsx` và `components/tickee/reassurance-line.tsx`
**When** hiển thị trên Trang Đơn chờ thanh toán
**Then** `recipient-trust-block` là thẻ `{colors.surface}`, hairline, bo `{rounded.xl}`
**And** trong thẻ: ô icon mực 40px chứa khiên chanh; chữ nhấn "Tiền chuyển thẳng cho …" (`recipient-headline`) `{typography.title}`; nhãn `dt` `{typography.body-sm}` muted
**And** chờ lâu (khoảng 2 phút): `reassurance-line` thay dòng chờ, `aria-live="polite"`
**And** `reassurance-line` là `ink-block` nhỏ, padding 14, bo `{rounded.xl}`, icon khiên chanh, `{typography.body-sm}`; câu của code: "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại."
**And** `recipient-trust-block` nằm giữa `reassurance-line` và `payment-summary`, nên hai khối mực không liền nhau
**And** ba khối `payment-summary`, `recipient-trust-block`, `reassurance-line` chỉ có ở Trang Đơn chờ thanh toán

**Given** các trạng thái khác của Trang Đơn (`order-view.tsx`, `order-entry.tsx`; chưa có mock)
**When** Đơn đổi trạng thái hoặc link mở Đơn không dùng được
**Then** Đang xác nhận: `countdown-chip` hiện "Đang xác nhận thanh toán", ẩn nút "Thanh toán"
**And** Chưa tạo được link (`data-link="missing"`): "Thử lại" `button-secondary` thay chỗ nút "Thanh toán"
**And** Mất mạng: dòng "Mất kết nối — vé vẫn được gửi qua email."
**And** Hết hạn: `status-banner` warning "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" `button-ink` + "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn."
**And** Đang kiểm tra ("BTC đang kiểm tra thanh toán" + liên hệ BTC) và Đã hủy: `ink-block` và `status-banner` theo code
**And** không có mã truy cập: `empty-state` icon thư, "Mở đơn bằng link trong email xác nhận" + "Link trong email Tickee gửi cho bạn khi đặt vé có mã riêng để mở đơn này."; không chuyển sang đăng nhập, câu giữ (N11)
**And** mã truy cập sai hoặc Đơn không tồn tại: `empty-state` "Không tìm thấy Đơn này." + "Kiểm tra lại link trong email xác nhận."
**And** mọi trạng thái nằm trong cột giữa `{spacing.content-max-buyer}`

**Given** `order-success-head` trong `app/(buyer)/orders/[code]/order-success.tsx`, ở mọi trạng thái Thành công và màn "Sự kiện đã kết thúc" (`order-ended`)
**When** hiển thị (mock `key-order-success.html` 2, 3)
**Then** khối mực của code giữ, chỉ đổi token: `ink-block` căn giữa, padding 20, bo `{rounded.2xl}`
**And** wordmark `tone="stage"` trên mực
**And** icon 24px `{colors.ink-accent}` trong tròn 48px nền `{colors.ink-border}`: tích (`Check`) ở `shown` và `pending`, thư (`Mail`) ở `email`, không có icon ở màn đã kết thúc
**And** tên Sự kiện `{typography.body-sm}` `{colors.ink-muted}`
**And** `<h1>` `{typography.h2}` `{colors.ink-foreground}`
**And** dòng email `{typography.body-sm}` `{colors.ink-muted}`
**And** khối đầu có `aria-live="polite"`; `<h1>` nhận focus khi mount (ref, `tabIndex={-1}`) như code

**Given** `data-tickets="shown"` (mock 1 sáng)
**When** Người mua vừa thanh toán xong
**Then** `<h1>` "Vé của bạn đã sẵn sàng!", dòng "Đã gửi Vé tới {email}" (`order-success-email`)
**And** khối đầu chừa đáy, để thẻ Vé đầu trong `<ol aria-label="Vé của bạn">` đè 30px lên mép dưới khối
**And** dưới các thẻ là câu "Mã QR vé chỉ hiện trên trang này một lần. Sau khi rời trang, hãy mở email gửi tới {email} để lấy mã." (`order-success-once`), rồi đến Mã Đơn
**And** chỉ khi `data-celebrate="true"`: thẻ trượt `ticket-rise` 560ms (thẻ sau trễ hơn thẻ trước) và máy rung nhẹ
**And** giảm chuyển động: thẻ hiện ngay, không rung
**And** không dựng thanh chanh "Vé của bạn đã sẵn sàng!" của mock khung 1 và 4

**Given** `data-tickets="email"`, `data-tickets="pending"` hoặc Sự kiện đã kết thúc (mock 2, 3)
**When** hiển thị
**Then** `email`: `<h1>` "Mã QR vé đã gửi tới email của bạn" + "Mở email gửi tới {email} để lấy Mã QR vé khi vào cổng."
**And** `email`: dưới khối là câu "Mã QR vé chỉ hiện trên trang này một lần, ngay sau khi thanh toán. Không thấy email? Kiểm tra hộp thư rác hoặc liên hệ {BTC}." (`order-success-email-only`); không trượt, không rung, không có nút gửi lại
**And** `pending`: khối đầu như `shown`, rồi `status-banner` neutral "Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút."
**And** đã kết thúc: khối không có icon, `<h1>` "Sự kiện đã kết thúc"; không Vé, không QR, không rung; cuối màn là Mã Đơn

**Given** `components/tickee/ticket-card.tsx`, chỉ dùng ở Thành công `shown` và `/xem-ve`
**When** hiển thị một Vé (mock `key-order-success.html` 1 sáng, 4 tối)
**Then** vỏ thẻ nền `{colors.surface}`, bo `{rounded.2xl}`
**And** thẻ chỉ vẽ dữ liệu `TicketCard` đang nhận: tên Sự kiện, Hạng vé, "Vé k/N", giờ; Người mua (ở Thành công); địa điểm và badge trạng thái (chỉ ở `/xem-ve`, khi code truyền); Mã QR vé
**And** không ảnh Sự kiện, không lưới meta 2 cột, không dòng mã Vé
**And** cuống thẻ là `ink-block` `data-surface="ink"`, padding 18×20
**And** nền cuống là mực trơn, hoặc lớp fallback không ảnh của `duotone-image` ở `opacity ≤ .15` (`ticket-card.stub-image-max-opacity`), `aria-hidden`, `pointer-events: none`
**And** nội dung cuống, từ trên xuống:
1. eyebrow chanh: giá trị "Thời gian" (chuỗi `formatEventDateTime` của code), viết hoa bằng CSS
2. tên Sự kiện `{typography.display-xs}`, có phần mảnh khi tên có " — "
3. "{Hạng vé} · Vé k/N" `{typography.label}` (`ticket-card-tier`, `ticket-card-position`); "· Vé k/N" `{colors.ink-muted}` `tabular-nums`
4. meta một cột "Người mua" (`ticket-card-holder`): nhãn caption viết hoa `{colors.ink-muted}`, giá trị `{colors.ink-foreground}` 600
5. "Địa điểm" (`ticket-card-venue`), chỉ khi code truyền

**Given** phần dưới cuống của `ticket-card`
**When** hiển thị
**Then** răng cưa (`ticket-card-tear`) là nét đứt 2px `{colors.border}`, thụt 22px
**And** hai lỗ tròn `{spacing.ticket-notch}` 28px, màu nền trang, khoét mép trái và phải đúng chỗ răng cưa (code `size-5 bg-background`), `aria-hidden`
**And** vùng QR nền surface: nhãn "Mã QR vé · đưa cho CTV ở cổng" (`ticket-card-qr-label`, `{typography.label}` muted) nằm trên `qr-plate`
**And** dưới QR không có dòng mã hay hàng Người mua
**And** Vé đã hủy không có QR thì chỉ hiện phần thông tin như code
**And** Đơn nhiều Vé thì các thẻ xếp dọc trong `<ol aria-label="Vé của bạn">`
**And** không dựng vuốt, chấm phân trang, "Chia sẻ vé", "Tải ảnh Story", "Vé khác trong Đơn"

**Given** thẻ Vé đầu đè 30px lên `order-success-head`
**When** xem ở sáng và tối (mock 1, 4)
**Then** sáng: vỏ thẻ giữ hairline `{colors.border}` làm mép vé `[ASSUMPTION]`
**And** tối: vỏ có viền 1px; cuống nền `{colors.ink-dark}`, viền `{colors.ink-border}`
**And** tối: thêm viền tách 3px `{colors.page-dark}` quanh vỏ (`box-shadow: 0 0 0 3px`), chỉ bằng CSS
**And** đây là ngoại lệ duy nhất của quy tắc "hai khối mực không liền nhau"

**Given** `components/tickee/qr-plate.tsx`
**When** hiển thị QR ở sáng hay tối
**Then** QR là `{colors.qr-module}` trên `{colors.qr-plate}` ở mọi chế độ, không đảo màu, không đặt trên mực hay chanh, bo `{rounded.lg}`
**And** ảnh QR 200px + đệm 2 × `{spacing.qr-plate-padding}` 14 = tấm 228px, không nhỏ hơn `{spacing.qr-plate}` 224

**Given** Vé qua link cũ `/xem-ve` (`app/(buyer)/xem-ve/shared-ticket.tsx`), gồm Vé đã check-in
**When** hiển thị
**Then** trang là một cột `{spacing.content-max-buyer}`; Screen Wake Lock giữ; skeleton theo thẻ thật
**And** Vé đã check-in: cuống `saturate(.2)`, QR `opacity .18` (code `.25`)
**And** Vé đã check-in có `ticket-stamp` đặt giữa tấm QR: pill nền `{colors.ink}`, chữ `{colors.ink-accent}` `{typography.stamp}` "Đã check-in" (như mock 3c và nhãn badge của code), xoay −8°, không animation
**And** `ticket-stamp` mang `aria-hidden`, vì badge đã nói trạng thái (A5)
**And** badge "Đã check-in" tone neutral nằm trên thẻ; giờ check-in chỉ hiện khi dữ liệu có (N9)
**And** không dựng dòng "Cổng chính · Lan soát" và nút "Tải ảnh Story"

### Story 12.6: Màn Soát vé

As a Thành viên Sự kiện có quyền Soát vé (CTV),
I want Màn quét luôn nền mực, khung ngắm chanh, và bốn kết quả quét khác hẳn nhau về độ sáng, sọc và hình icon,
So that tôi liếc là biết cho vào hay dừng lại, kể cả dưới nắng, trong chỗ tối, hay khi tôi mù màu đỏ–lục.
**UX-DR:** UX-DR83–87
**Mock:** `key-checkin.html` 1–6

**Acceptance Criteria:**

**Given** layout `app/(checkin)/layout.tsx`
**When** CTV mở Màn quét khi app đang ở chế độ sáng hay tối
**Then** layout đặt `data-theme="dark"` cục bộ (thuộc tính hiển thị, A4), để component con lấy token tối
**And** nền phủ toàn màn là đúng `{colors.ink}` `#111209`. Không dùng `{colors.ink-dark}` `#15170F`, giá trị mà `--stage` cho ra dưới `data-theme="dark"` (validation-report: finding `scanner-screen.background`)
**And** nút đổi giao diện vẫn đổi theme của app; Màn quét không đổi theo
**And** route, guard và cấu trúc thư mục `(checkin)` giữ
**And** màn trình bày toàn màn, dọc, như điện thoại ở mọi cỡ màn
**And** "Tra tay" và trạng thái nằm ở nửa dưới, trong tầm ngón cái

**Given** `checkin-header.tsx`, `checkin-event-screen.tsx`, `camera-step.tsx`, `no-access-screen.tsx`
**When** hiển thị header và các màn trước camera
**Then** tên Sự kiện dùng `{typography.h3}` (code `text-label`)
**And** "Đã check-in k/N" (`scanner-count`): nhãn caption `{colors.ink-muted}`, số `{typography.total}` `tabular-nums`
**And** menu tài khoản như code
**And** không dựng `checkin-progress` theo Hạng vé ở màn này
**And** các màn trước camera có nền mực, chữ `{colors.ink-foreground}`; câu và nút kế thừa. Gồm: "Bật camera", bị từ chối quyền, không mở được camera, hết quyền ("Bạn không còn quyền soát vé cho Sự kiện này.")
**And** "Bật camera" và "Thử lại" hiển thị `button-primary` (variant đổi ở 12.2): nền `{colors.brand-dark}`, chữ `{colors.on-brand}`, vòng focus chanh thấy rõ trên mực
**And** không dựng `meta theme-color` riêng cho Màn quét, vì `THEME_SCRIPT` trong `lib/theme.ts` là logic; giữ theo `THEME_CONFIG` như code

**Given** `components/tickee/scanner-viewport.tsx`
**When** camera đang quét (mock 1)
**Then** khung ngắm vuông (`scanner-frame`) có viền 3px `{colors.ink-accent}` (code `border-white`), bo `{rounded.xl}`
**And** phần camera ngoài khung phủ `{colors.scan-aim-dim}` qua biến `--scan-aim-dim` (đen 28%, bằng `rgb(0 0 0/.28)` của code). Không dùng `{colors.scrim}` 60% như mock khung 1
**And** `scanner-camera` có nền `{colors.ink}`
**And** "Tra tay" là `button-outline` trên mực (viền và chữ `{colors.ink-foreground}`), cố định ở vùng ngón cái
**And** mất mạng: `offline-banner` (12.3) dính trên cùng; khung ngắm hiện "Camera tạm dừng · tự thử lại" (`CAMERA_PAUSED_TEXT`)
**And** hành vi giữ: camera quét liên tục; đọc được mã thì khóa quét tới khi kết quả đóng; kết quả hiện trong dưới 1 giây; màn hình giữ sáng

**Given** `components/tickee/scan-result-overlay.tsx` (portal ra `body`)
**When** có kết quả quét
**Then** gốc lớp phủ mang `data-theme="dark"`, phủ toàn màn trên mọi lớp
**And** trình bày đổi theo `data-tone` đang có (`success` · `neutral` · `danger`)
**And** `lib/checkin/scan-view.ts` không sửa: `ScanTone`, ánh xạ và chuỗi giữ nguyên
**And** tiêu đề (`scan-result-title`) theo `{typography.scan-result}` 40/44 (code 32px), cỡ lỏng `clamp(32px, 10vw, 40px)`, `hyphens: none` và `overflow-wrap: normal` thay `wrap-break-word`
**And** nhờ vậy "Bạn vừa check-in" nằm trên một dòng ở màn rộng 390px; không theo cỡ 48 của mock khung 5
**And** dòng dưới `{typography.scan-detail}`
**And** icon 128px (`size-32`, code `size-24`); mỗi nhóm kết quả một hình
**And** nhịp giữ: `role="alert"`, `aria-live="assertive"`; hiện ngay, giữ fade 150ms hiện có; lỗi mạng hay 5xx khi quét không hiện lớp phủ màu

**Given** kết quả `OK` (`data-tone="success"`, `scan-result-valid`)
**When** lớp phủ hiện (mock 2)
**Then** nền sáng trơn `{colors.scan-valid}` `#5BD68A`, không sọc
**And** chữ và icon `{colors.scan-foreground}`; icon tích tròn (`CircleCheck`)
**And** chữ "Thành công" / "{tên} · Vé k/N · {Hạng vé}" theo `scan-view.ts`
**And** bíp nhẹ, tự đóng sau 1500ms (`SCAN_AUTO_CLOSE_MS`) như code

**Given** kết quả `RECENT` (`data-tone="neutral"`)
**When** lớp phủ hiện (mock 5)
**Then** nền `{colors.ink-foreground}`; chữ và icon i tròn 128px (`Info`) màu `{colors.ink}`
**And** chữ "Bạn vừa check-in Vé này"
**And** im lặng, tự đóng sau 1500ms (A2, `[ASSUMPTION]`)
**And** không tạo token hay component `scan-result-recent` riêng (N2)

**Given** kết quả `INVALID` (`scan-result-invalid`) hoặc `ALREADY` (`scan-result-used`), cả hai `data-tone="danger"`
**When** lớp phủ hiện (mock 3, 4)
**Then** gốc lớp phủ mang `data-surface="scan-stop"`
**And** nền `{colors.scan-invalid}` `#A8122C` phủ sọc 45° `repeating-linear-gradient(45deg, transparent 0 12px, {colors.scan-stripe} 12px 24px)` toàn màn
**And** chữ và icon `{colors.on-scan-invalid}`; icon là X trong bát giác (`OctagonX`)
**And** `INVALID`: "Vé không hợp lệ" / lý do
**And** `ALREADY`: cùng hình với `INVALID`, chữ "Đã check-in" / "lúc HH:MM · bởi {người}". Hai kết quả tách nhau bằng tiêu đề và dòng dưới
**And** phát âm cảnh báo; chạm để đóng, như code
**And** nút "Chạm để quét tiếp": chữ và viền `{colors.on-scan-invalid}`, nhận focus sẵn, vòng focus `{colors.focus-on-ink}`
**And** không dựng nền hổ phách hay đồng hồ trong tam giác cho `ALREADY` (Q1)

**Given** bốn kết quả quét
**When** CTV chỉ liếc qua
**Then** kênh nhận biết chính là độ sáng + sọc + hình icon + tiêu đề; màu chỉ là kênh phụ
**And** "cho vào" (sáng trơn) và "dừng lại" (đỏ tối có sọc) chênh độ sáng 4.10 (mù đỏ 6.03, mù lục 3.30)
**And** không đặt `scan-valid` cạnh đỏ cũ `#FF6B81` hay hổ phách `#F5C451`

**Given** `components/tickee/manual-lookup.tsx` (`sheet`, portal)
**When** CTV bấm "Tra tay" (mock 6)
**Then** `SheetContent` (`data-slot="manual-lookup"`) mang `data-theme="dark"`; lớp phủ `{colors.scrim}`
**And** ô tìm theo `input`, tự focus, nhãn "SĐT hoặc email Người mua" (`MANUAL_LOOKUP_LABEL`)
**And** mỗi kết quả (`manual-lookup-row`): tên `{typography.title}` + meta caption
**And** "Check-in" hiển thị `button-primary`: nền `{colors.brand-dark}`, chữ `{colors.on-brand}`. Variant đổi ở 12.2, hành vi giữ
**And** hàng đã check-in (`data-checked-in`) không có nút
**And** không hiện Mã QR vé

### Story 12.7: Landing "Mực & Chanh"

As a BTC đang tìm hiểu Tickee,
I want Landing có nhịp sáng – mực – chanh rõ ràng, số liệu gom trong một khối và lời mời cuối trang nổi bật,
So that tôi hiểu nhanh Tickee giúp gì cho Sự kiện nhỏ, và bấm đúng nút để bắt đầu bán vé.
**UX-DR:** UX-DR74–76, UX-DR60 (phần `tag`)
**Mock:** `direction-ink.html` mock 1 (chỉ tham chiếu phong cách)

**Acceptance Criteria:**

**Given** header Landing (`app/(landing)/layout.tsx`, `data-slot="landing-header-bar"`, `SiteHeader compact`)
**When** hiển thị và khi cuộn
**Then** header phẳng trên nền `{colors.page}`, cao 84px
**And** bỏ thanh nổi bo tròn nền mờ của bộ cũ (`rounded-full bg-card/85 shadow-card backdrop-blur`, nút `bg-muted`)
**And** dính hay không dính giữ như code (A12)
**And** bên phải đúng nội dung code: "Đăng nhập" của khách (`button-secondary` sm, 12.4) hoặc menu tài khoản, cùng nút đổi giao diện
**And** liên kết dùng `{typography.body-sm}` 500
**And** không thêm CTA vào header (Q10); không dựng nút "Đăng ký Closed Beta" của mock 1

**Given** khung Landing (`app/(landing)/layout.tsx`, `page.tsx`)
**When** xem ở 390px, `md` và từ `lg`
**Then** khung rộng tối đa `{spacing.content-max-landing}` 1280, lề `{spacing.gutter-desktop}` 32 từ `md` như code
**And** nhịp section theo DESIGN.md › Layout › Landing: sáng → mực → sáng → mực → chanh; các section cách nhau `{spacing.section-landing}` 40 (code `pt-20 md:pt-24`)
**And** hai khối mực không liền nhau; tối đa một khối chanh lớn trên trang
**And** lưới: 4 cột từ `lg`, khoảng cách `{spacing.grid-gap-wide}`; 2 cột ở `md`–`lg`; 1–2 cột dưới `md`
**And** dưới `md`, các nút CTA xếp chồng

**Given** hero Landing (`StageBlock`, `aria-labelledby="landing-title"`)
**When** hiển thị
**Then** hero là `ink-block` `data-surface="ink"`, cao tối thiểu 600, padding `{spacing.block-padding-desktop}` 56 trên desktop
**And** từ `lg`, hero chia lưới `1.25fr 1fr`; dưới `md` giữ một cột như code
**And** eyebrow "Dành cho Ban tổ chức sự kiện nhỏ" màu chanh (code `text-stage-muted`)
**And** `<h1 id="landing-title">` dùng `{typography.display-xl}` (dưới `md` là `{typography.display-sm}`)
**And** `<h1>` trộn mảnh–đậm, tối đa một cụm `{typography.display-light}` là `<span>`; một từ khóa ("tiền về thẳng tài khoản" của code) tô `{colors.ink-accent}`
**And** đoạn dẫn 18/1.6 `{colors.ink-muted}`, rộng tối đa 560
**And** nút `LandingCta` là `button-primary` lg (`{spacing.control-height-lg}` 56). Chữ CTA theo tài khoản giữ: "Bắt đầu bán vé", "Vào trang làm việc", "Vào dashboard", "Vào Sự kiện được giao"
**And** "Xem cách hoạt động" là `button-outline` lg (variant đổi ở 12.2); link `#hanh-trinh` giữ
**And** cột phải là minh họa sản phẩm `aria-hidden` của code (`landing-hero-visual`), các thẻ nổi nghiêng tĩnh theo spine (thẻ mini xoay 3°, chip chanh xoay −4°)
**And** trong minh họa, hex rời (`#0B0809`, `#d9c7b8`, `#8b6f5c`, `#2E9E6A`) thay bằng biến token; bóng `rgba` bỏ, vì giao diện phẳng
**And** `landing-glow`, `landing-rise`, `landing-fade`, `landing-float` giữ như code (Q9)

**Given** `landing-marquee` (`ul aria-label="Phù hợp với"`)
**When** hiển thị
**Then** dải gồm nhãn "Phù hợp với" theo spine và các `tag`; tên truy cập của `ul` giữ
**And** mỗi `tag` cao 34px trong marquee (`tag` thường cao 26px), bo `{rounded.full}`, chữ `{typography.caption-strong}` `{colors.text}`, không viền, không bóng (code `bg-card shadow-card`)
**And** nền `tag` là pastel xoay vòng lime → pink → sky → peach → lilac `[ASSUMPTION]`; ở tối tự dùng `pastel-*-dark`
**And** `tag` thuần hiển thị: không focus, không bấm, không mang nghĩa trạng thái, ngoài thứ tự Tab
**And** chuyển động giữ như code (Q9): chạy vòng 36 giây, rê chuột thì dừng; bản lặp (`landing-marquee-dup`) ẩn với trình đọc màn hình; giảm chuyển động thì đứng yên

**Given** `app/(landing)/product-demo.tsx` (`data-slot="product-demo"`, `data-autoplay`)
**When** hiển thị và tự chuyển tab
**Then** tablist "Các bước dùng Tickee" theo kiểu `segmented-control` trên nền sáng: track `{colors.sunken}` cao 36px, bo `{rounded.full}`, chữ `{typography.caption-strong}`, mỗi mục rộng tối thiểu 44px
**And** mục chọn nền `{colors.ink}` chữ `{colors.ink-foreground}`, ở tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`; không dùng nền `surface` cho mục chọn
**And** khung (`product-demo-frame`) là `ink-block` `data-surface="ink"`
**And** panel trong khung có nền `{colors.surface}` hairline
**And** hex rời (`#d9c7b8`, `#8b6f5c`, `#2E9E6A`) thay bằng biến token
**And** hành vi chốt 14/12 giữ (Q9): ARIA tabs; tự chuyển mỗi 6 giây (`landing-tab-progress`); dừng khi hover, focus hay chọn; không tự chuyển khi giảm chuyển động

**Given** section "Vì sao chọn Tickee" (`aria-labelledby="stats-title"`), code đang có 4 thẻ mực rời
**When** restyle `landing-stat` (người dùng chốt 15/12)
**Then** 4 thẻ gộp thành một `ink-block` `data-surface="ink"`, padding 40×48, bo `{rounded.2xl}`, 4 cột từ `lg`
**And** mỗi cột giữ `data-slot="landing-stat"`, vì `e2e/landing.spec.ts` đếm đúng 4
**And** câu chữ của code giữ ("ngày giữ tiền", "lần đối soát tay", "đường link để bán", "bước để mở bán")
**And** mỗi cột gồm số (`value`) `{typography.display-stat}` `{colors.ink-accent}` `tabular-nums lining-nums`, đơn vị (`title`) `{typography.display-light}` 28px màu sáng, và mô tả (`body`) `{typography.body-sm}` `{colors.ink-muted}`
**And** khối thuần hiển thị, không đếm số chạy
**And** hiện dần khi cuộn (`Reveal`) giữ như code (Q9)
**And** hiệu ứng nhấc thẻ khi hover (`hover:-translate-y-1`) của thẻ rời bỏ đi cùng khối gộp, vì `ink-block` không tương tác

**Given** khối cuối Landing (code: `StageBlock` mực `aria-labelledby="final-cta-title"`, `LandingCta variant="primary"`)
**When** restyle thành `landing-cta`
**Then** khối thành khối chanh: nền `{colors.brand}` (tối `brand-dark`), chữ `{colors.on-brand}`, `data-surface="brand"` thay cho `ink`, padding 48×56, bo `{rounded.2xl}`
**And** tiêu đề "Sẵn sàng mở bán Sự kiện tiếp theo?" (`final-cta-title`) dùng `{typography.display}` màu mực, có tối đa một cụm chữ mảnh `{typography.display-light}`
**And** nút `LandingCta` là `button-ink` cao 60px: sáng nền `{colors.ink}` chữ `{colors.ink-accent}`; tối nền `{colors.text-dark}` chữ `{colors.page-dark}`
**And** vòng focus là `{colors.focus-on-brand}`
**And** CTA theo tài khoản và câu chữ giữ
**And** `landing-cta.tsx` nhận biến thể nút qua prop thuần trình bày (hero `primary`, khối cuối `primary-on-light`); logic chọn đích theo tài khoản không đổi
**And** `landing-glow` và hiện dần khi cuộn của khối giữ như code (Q9)

**Given** các phần mock 1 vẽ mà code không có
**When** dựng Landing
**Then** không dựng section `landing-steps`
**And** không dựng lưới `event-card` ví dụ
**And** không dựng footer, vì code không có footer; quy tắc "Footer caption muted" của spine chỉ áp khi có footer
**And** không thêm section, CTA hay liên kết điều hướng nào ngoài code

### Story 12.8: Khung Dashboard BTC: topbar mực, sidebar, thanh tab đáy và page-heading

As a Owner hoặc Tài khoản Thành viên của BTC,
I want khung Dashboard (thanh trên, điều hướng bên, thanh tab đáy và tiêu đề trang) mang nhận diện Mực & Chanh nhưng vẫn tiết chế,
So that tôi nhận ra Tickee ngay, thấy rõ mình đang ở mục nào, và màu sắc không lấn số liệu tôi đang làm việc.
**UX-DR:** UX-DR88, UX-DR89, UX-DR90, UX-DR91
**Mock:** `key-btc-overview.html` khung 1 (desktop), khung 3 (mobile + `bottom-tab-bar`); `key-admin.html` khung 5 (topbar tối)

**Acceptance Criteria:**

**Given** Owner mở một trang bất kỳ dưới `/btc/{orgId}` ở chế độ sáng, màn từ `lg`
**When** trang hiện
**Then** `data-slot="dashboard-header-bar"` (`components/tickee/dashboard-shell.tsx`) là thanh `{colors.ink}` mang `data-surface="ink"`, cao `{spacing.topbar-height}` 60, padding ngang 24, vẫn dính đầu trang như code
**And** thanh trải hết chiều ngang khung, nằm trên cả sidebar (mock khung 1, `grid-column: 1 / -1`), không còn chỉ nằm trên cột nội dung
**And** sidebar dính ngay dưới topbar, không bị thanh che
**And** thanh chứa đúng những gì `SiteHeader compact` đang có. Trái là wordmark (icon chanh, chữ `{colors.ink-foreground}`), giữ tên truy cập "Tickee — Trang chủ". Phải là menu tài khoản, rồi nút đổi giao diện
**And** menu tài khoản là `button-ghost` sm trên mực: icon `CircleUserRound` + email (không có thì số điện thoại) cắt `truncate`, không avatar chanh
**And** nút đổi giao diện tròn `{spacing.icon-button}` 40, viền 1px `{colors.ink-border}`, sát mép phải
**And** thanh bỏ `bg-card`, `border-b border-border` và lớp ép `[&_header_button]:bg-muted [&_header_button:hover]:bg-accent`. Màu chữ, nút và vòng focus trên thanh lấy từ biến của `data-surface="ink"`, nên vòng focus là `{colors.focus-on-ink}`
**And** `SiteHeader` ở Landing, bề mặt Người mua, trang công khai, `/btc` và Quản trị không đổi do story này. Màu mực chỉ đến từ `data-surface="ink"` của thanh trong `dashboard-shell.tsx`

**Given** chế độ tối
**When** xem topbar Dashboard
**Then** thanh dùng giá trị tối của `data-surface="ink"` (12.1), có thêm viền dưới 1px `{colors.ink-border}` để tách khỏi nền trang tối, giống `ink-block` ở tối (mock `key-admin.html` khung 5)
**And** wordmark, menu tài khoản và nút đổi giao diện vẫn dùng màu của khối mực. Không dùng `{colors.muted}` hay `{colors.brand-text}` trên mực

**Given** người dùng mở menu tài khoản trên topbar
**When** `DropdownMenuContent` hiện
**Then** menu portal ra ngoài thanh nên theo theme của app: `popover-menu` sáng ở chế độ sáng, tối ở chế độ tối, không nền mực, không mang `data-surface="ink"`
**And** mục menu, Esc đóng và trả focus về nút mở giữ như code
**And** nhấn Tab lần đầu trên trang vẫn tới "Bỏ qua đến nội dung" trước mọi phần tử của topbar

**Given** màn rộng từ `lg`
**When** xem sidebar (`components/tickee/dashboard-sidebar.tsx`)
**Then** sidebar nền `{colors.surface}` (bỏ `bg-stage text-stage-foreground`), rộng `{spacing.sidebar-width}` 248, viền phải 1px `{colors.border}`, padding 18×14
**And** các mục lấy từ `NAV_SECTIONS`, đúng thứ tự và điều kiện quyền của code: Tổng quan · Sự kiện · Đơn hàng · Cần xử lý · Thành viên · Tài khoản nhận tiền. Tổng quan và Đơn hàng chỉ hiện cho Owner
**And** mỗi mục là pill `{rounded.full}` cao `{spacing.nav-item-height}` 42, `{typography.body-sm}` 500, icon lucide `{colors.muted}`, hover nền `{colors.hover}`
**And** mục đang chọn là pill `{colors.brand}`, chữ và icon `{colors.on-brand}` 700, giữ `aria-current="page"` và `data-active`. Bỏ vạch trái `before:bg-primary`. Chanh không là chỉ báo duy nhất: còn chữ đậm và `aria-current`
**And** ở chế độ tối các màu trên lấy giá trị `-dark` của 12.1
**And** khung chờ của sidebar lúc tải (`bg-stage` trong `dashboard-shell.tsx`) đổi sang `{colors.surface}` cùng viền phải, để khung không nháy mực khi tải
**And** vùng nội dung có padding trên 24px, padding ngang `{spacing.gutter-desktop}` 32

**Given** màn rộng từ `md` tới dưới `lg`
**When** xem sidebar
**Then** sidebar thu còn icon như code (kế thừa `[ASSUMPTION]`): nền `{colors.surface}`, mục chọn pill `{colors.brand}` icon `{colors.on-brand}` + `aria-current="page"`, tooltip tên mục như code

**Given** BTC có mục Cần xử lý đang mở
**When** xem mục "Cần xử lý" ở sidebar
**Then** `nav-badge` là pill nền `{colors.ink}` chữ `{colors.ink-accent}`
**And** ở tối, pill nền `{colors.hover-dark}`, viền 1px `{colors.input-border-dark}`, chữ chanh, không nền `ink-dark` (trùng nền sidebar, bảng Cấm)
**And** số vẫn cập nhật real-time; tên truy cập của mục vẫn "Cần xử lý, {n} mục"; pill giữ `aria-hidden` và `data-slot="nav-badge"`
**And** màu riêng này chỉ áp ở sidebar, qua `className` mà `NavBadge` đã nhận. `nav-badge` trong `bottom-tab-bar` giữ `bg-primary text-primary-foreground` như code (sau 12.1 là chanh chữ mực, khớp mock khung 3)

**Given** `organization-switcher` (`components/tickee/organization-switcher.tsx`), cả `variant="sidebar"` và `variant="sheet"`
**When** hiện
**Then** khung viền 1px `{colors.border}`, `{rounded.lg}`, padding 10×12
**And** ô logo BTC 34px, nền `{colors.sunken}`, `{rounded.sm}`
**And** tên BTC `{typography.label}`; vai trò `{typography.caption}` `{colors.muted}`
**And** màu dành cho nền stage (`onStage`, `text-stage-muted`) không còn dùng ở sidebar, vì sidebar đã là nền sáng
**And** hành vi chọn BTC kế thừa

**Given** màn rộng dưới `md`, người dùng có từ hai mục điều hướng
**When** xem `bottom-tab-bar` (`components/tickee/bottom-tab-bar.tsx`)
**Then** thanh nền `{colors.ink}` `data-surface="ink"` (thay `bg-bar`), cao `{spacing.tab-bar-height}` 64, chữ và icon `{colors.ink-muted}`
**And** mục đang chọn: chữ `{colors.ink-accent}`, thêm pill `{colors.brand}` sau icon mực (52×30 theo mock khung 3, `[ASSUMPTION]`), giữ `aria-current`. Bỏ vạch 2px trên và `text-primary`
**And** mục và quyền như code: Sự kiện · Cần xử lý · Quét vé · Thêm
**And** "Thêm" mở `sheet` (`data-slot="bottom-tab-bar-sheet"`) chứa Tổng quan, Đơn hàng, Thành viên, Tài khoản nhận tiền và `organization-switcher`
**And** người dùng chỉ có một mục thì thanh ẩn; từ `md` thanh ẩn, như code
**And** nội dung vẫn chừa đáy `{spacing.tab-bar-height}` + safe-area như code
**And** khi thanh hiện, `html` có `scroll-padding-bottom` = `{spacing.tab-bar-height}` + safe-area, để phần tử focus bằng bàn phím không nằm dưới thanh (EXPERIENCE.md › Accessibility Floor, WCAG 2.4.11)

**Given** `components/tickee/page-heading.tsx` trên mọi trang Dashboard
**When** hiện
**Then** eyebrow `{typography.eyebrow}` `{colors.muted}`, chuỗi như code (tên BTC…), không breadcrumb
**And** `h1` dùng `{typography.h1}`; dưới `md` thu về `{typography.h2}` (`page-heading.title-mobile`); giữ `wrap-break-word`
**And** tiêu đề là tên Sự kiện có " — " thì phần sau " — " là `<span>` nét mảnh nằm trong cùng `h1`, không `overflow: hidden`. Không có " — " thì cả tiêu đề một nét (A11 `[ASSUMPTION]`)
**And** hàng meta (badge + `{typography.body-sm}` muted) và nút bên phải chỉ có ở trang đang có. Nút phụ là `button-secondary` sm, nút chính là `button-primary` sm
**And** `PageHeading` không thêm prop, nút hay meta mới ("Tạo Hạng vé" ở mock `direction-ink.html` 4a chỉ minh họa)
**And** Tổng quan BTC và Đơn hàng BTC: eyebrow tên BTC, không nút

**Given** mock `key-btc-overview.html`
**When** dựng khung
**Then** không dựng: breadcrumb (khung 1), "Quét vé" dưới nav của sidebar (Q2), số dư Token ở topbar (Q3), chân "Closed Beta"
**And** `lib/organizer/nav.ts` không đổi; không thêm, bớt hay đổi thứ tự mục
**And** khung chỉ dùng mực ở topbar và `bottom-tab-bar`; Tổng quan dùng thêm ở `stat-card-revenue` (12.9)
**And** ngoài nút chính, mục đang chọn và cột biểu đồ, khung chỉ dùng đen, trắng, xám; không phần tử nào bị xoay

### Story 12.9: Tổng quan BTC và Tổng quan Sự kiện theo Mực & Chanh

As a Owner,
I want trang Tổng quan BTC và Tổng quan của từng Sự kiện có thẻ số liệu, biểu đồ doanh thu và "Đơn gần đây" theo Mực & Chanh,
So that tôi liếc là thấy doanh thu và việc cần xử lý, với con số lớn dễ đọc trên mọi màn.
**UX-DR:** UX-DR92, UX-DR93, UX-DR94, UX-DR95, UX-DR96
**Mock:** `key-btc-overview.html` khung 1–4; `direction-ink.html` 4a, 4b (chỉ tham chiếu phong cách)

**Acceptance Criteria:**

**Given** Owner mở `/btc/{orgId}/tong-quan`
**When** xem bộ chọn khoảng thời gian (`RangePicker`, `data-slot="dashboard-range"`, `tong-quan/organization-dashboard.tsx`)
**Then** bộ chọn là `segmented-control` bên phải `page-heading` như code, nằm ngoài card biểu đồ
**And** track `{colors.sunken}` cao 36px, `{rounded.full}`; mỗi mục rộng tối thiểu 44px, `{typography.caption-strong}`
**And** mục chọn nền `{colors.ink}` chữ `{colors.ink-foreground}`; ở tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`
**And** bỏ `bg-card shadow-card` của mục chọn (nền `surface` chỉ 1.21:1, bảng Cấm)
**And** hành vi như code: "7 ngày · 30 ngày · 90 ngày", mặc định 30, `role="group"` "Khoảng thời gian", mỗi nút có `aria-pressed`, áp cho cả trang (KPI, biểu đồ, Sự kiện bán chạy, Đơn gần đây)
**And** URL đổi thành `?ngay=7` / `?ngay=90` qua `history.replaceState`; giá trị lạ thành 30; đổi khoảng thì giữ số cũ tới khi số mới về, không skeleton
**And** không dựng "7 · 14 ngày · Tất cả" của mock

**Given** `components/tickee/stat-card.tsx`
**When** dựng lại
**Then** mặc định là `stat-card` sáng: nền `{colors.surface}`, viền 1px `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding}`, cao tối thiểu 150
**And** nhãn `{typography.body-sm}` muted; giá trị `{typography.figure}` tabular + lining; chân thẻ là caption, `progress-bar` hoặc `text-link`
**And** có biến thể thuần hiển thị `stat-card-revenue`: `ink-block` (`data-surface="ink"`) `{rounded.xl}`, giá trị `{typography.figure-lg}` `{colors.ink-accent}`. Chỉ ô "Doanh thu" của Tổng quan BTC và Tổng quan Sự kiện dùng biến thể này
**And** thẻ check-in (`CheckinStatCard` ở `event-overview.tsx`, `checkin-progress.tsx`) chuyển sang `stat-card` sáng. `ProgressBar` của các thẻ này bỏ `tone="stage"` và dùng hình sáng: track `{colors.sunken}`, fill `{colors.ink}`, ở tối fill `{colors.brand-dark}`
**And** giữ `data-slot` `stat-card`, `stat-card-label`, `stat-card-value`, `stat-card-meter`, `stat-card-caption`
**And** chỗ code đang tách đơn vị ("/ 240") thì đơn vị dùng `{typography.display-light}` 24px muted. Chuỗi hiển thị giữ như code, ví dụ `progressLabel` vẫn trả "87/170"

**Given** BTC có Đơn trong khoảng đang chọn, chế độ sáng
**When** xem hàng KPI Tổng quan BTC (mock khung 1)
**Then** "Doanh thu" là `stat-card-revenue`, ô đầu và rộng nhất. Dòng so kỳ trước trên mực luôn `{colors.ink-foreground}`
**And** "Đơn đã thanh toán", "Vé đã bán", "Tỉ lệ check-in", "Đơn chờ thanh toán" và "Cần xử lý" là `stat-card`. `MetricCard` bỏ `rounded-lg shadow-card`
**And** chân thẻ như code: "Tỉ lệ check-in" kèm `progress-bar` (chưa có Vé thì "—"); "Đơn chờ thanh toán" có link "Xem các Đơn này"; "Cần xử lý" chỉ hiện khi có quyền, với "Xử lý ngay" khi > 0 và "Không có gì cần xử lý" khi bằng 0
**And** dòng so kỳ trước gồm mũi tên + chữ + "so với kỳ trước": tăng ↗ `{colors.success}`, giảm ↘ `{colors.danger}`; "0%" có gạch ngang, `{colors.muted}`; kỳ trước bằng 0 thì "Mới" (↗) hoặc "Chưa có số liệu kỳ trước" (không mũi tên)
**And** giữ `data-slot` `metric-*` và `dashboard-change` cùng `data-direction`
**And** đổi giá trị không nhấp nháy, không đếm chạy (A9)

**Given** lưới KPI Tổng quan BTC
**When** đổi cỡ màn
**Then** hàng 1 từ `lg` là bốn cột đều; "Doanh thu" chiếm hai cột (≈ `2fr 1fr 1fr`) cạnh "Đơn đã thanh toán" và "Vé đã bán"
**And** hàng 1 dưới `lg` là hai cột; dưới `md` "Doanh thu" chiếm cả hàng (mock khung 3)
**And** hàng 2 là ba cột từ `sm`, một cột dưới `sm`
**And** khoảng giữa các thẻ là `{spacing.grid-gap}`

**Given** chế độ tối (mock khung 4, 90 ngày)
**When** xem hàng KPI
**Then** `stat-card-revenue` thành surface tối có viền theo `ink-block` tối của 12.3; số vẫn `{colors.ink-accent}`
**And** `stat-card` dùng giá trị `-dark` của nền, viền, chữ

**Given** card "Doanh thu theo ngày" (`tong-quan/revenue-chart.tsx`), chế độ sáng
**When** xem biểu đồ
**Then** tiêu đề `{typography.title}`, không phụ đề khoảng ngày. Dưới tiêu đề là câu "Rê chuột hoặc chạm vào cột để xem từng ngày." `{typography.caption}` muted, giữ `aria-hidden`
**And** vùng vẽ cao 230px (`PLOT_HEIGHT` 200 → 230, hằng số hiển thị trong component); trục y `{typography.caption}` muted căn phải
**And** đường đáy 1.5px `{colors.chart-axis}`; lưới hairline `{colors.chart-grid}` thay `border-dashed border-border`
**And** cột `{colors.chart-bar}` bo hai góc trên `{rounded.xs}`, mép trên 2px `{colors.chart-bar-edge}` (`inset 0 2px 0`)
**And** cột đang trỏ (`data-active`) có viền mực 2px bao quanh, nhãn ngày của nó đậm; dải hover `{colors.chart-band}` thay `bg-muted`
**And** tooltip (`revenue-chart-tooltip`) nền `{colors.chart-tooltip}`, padding 10×14, `{rounded.md}`, giá trị `{typography.h3}` chanh
**And** chữ phụ trong tooltip dùng `{colors.ink-muted}`, không `{colors.muted}` trên mực (bảng Cấm)

**Given** biểu đồ doanh thu ở chế độ sáng hoặc tối
**When** người dùng trỏ, chạm hay kéo trên biểu đồ
**Then** ở tối cột không cần mép; ở sáng cột vẫn có mép như AC trên
**And** hành vi giữ như code: chọn cột theo vị trí ngang của con trỏ; tooltip đi theo và lật; chạm và kéo trên cảm ứng; bảng dữ liệu `sr-only`; đủ số ngày, ngày không có Đơn là cột 0; ẩn khi trang trống
**And** biểu đồ chỉ có một chuỗi; không thêm chuỗi so sánh, nên `{colors.chart-bar-muted}` không dùng ở đây

**Given** card "Đơn gần đây" ở Tổng quan BTC và Tổng quan Sự kiện, cùng card "Sự kiện bán chạy"
**When** xem
**Then** mỗi card nền `{colors.surface}`, `{rounded.xl}` (code `rounded-lg`); hairline lấy từ `--elevation-card` của 12.1
**And** "Đơn gần đây" có `text-link` "Xem tất cả Đơn" ở đầu card, không mũi tên
**And** mỗi hàng giữ trường của code. Ở Tổng quan BTC: Người mua; dòng mã Đơn · Sự kiện · số Vé · giờ bằng `{typography.caption}` muted; số tiền tabular; `status-badge` Đơn tone theo `ORDER_STATUS_BADGE`
**And** `review-line` của Tổng quan Sự kiện (`event-overview.tsx`, cả bảng và danh sách dưới `md`) dùng `{typography.caption}` `{colors.warning}`, thay `text-meta text-muted-foreground`

**Given** các trạng thái của Tổng quan BTC
**When** trang đang tải, lỗi, chưa có Đơn, khoảng không bán, hay người xem không phải Owner
**Then** đang tải: `dashboard-skeleton` gồm hàng KPI (ô Doanh thu rộng gấp đôi) và khối biểu đồ, theo hình `stat-card` `{rounded.xl}`
**And** lỗi: `status-banner` danger "Chưa tải được số liệu" + "Thử lại" như code
**And** BTC chưa có Đơn (mock khung 2): hàng KPI vẫn hiện, với "0đ", "0", "Chưa có số liệu kỳ trước", và "—" ở "Tỉ lệ check-in"; biểu đồ, Sự kiện bán chạy và Đơn gần đây thay bằng một `empty-state` "Chưa có số liệu bán vé." + "Khi có Đơn đầu tiên, doanh thu và biểu đồ sẽ hiện ở đây." + nút "Xem Sự kiện" `button-secondary`
**And** khoảng đang chọn không bán: biểu đồ toàn cột 0; "Chưa có Sự kiện nào bán được Vé trong khoảng này."; "Chưa có Đơn nào."
**And** không phải Owner: `empty-state` của `owner-only.tsx`, câu theo code, không gọi API
**And** số liệu tự tải lại sau 60 giây và khi quay lại tab; số đổi tại chỗ, không highlight

**Given** tab Tổng quan của Sự kiện (`su-kien/[eventId]/event-overview.tsx`)
**When** xem
**Then** KPI (`overview-stats`) hai cột từ `md`, ba cột từ `lg` như code
**And** ô đầu là `stat-card-revenue` (doanh thu chỉ tính Đơn Đã thanh toán, real-time); các thẻ khác là `stat-card`
**And** thẻ "Cần xử lý" (`needs-action-card`) dùng khung `stat-card`, giữ link "Mở tab Đơn, lọc Cần xử lý"
**And** bảng "Vé theo Hạng vé" (`ticket-types-table`) theo `data-table`. Cột Hạng vé: tên đậm + giá `{typography.caption}` muted. Cột Đã bán có thanh mini 48×6 cạnh số
**And** không thêm cột doanh thu (Q7); dưới `md` vẫn là danh sách `ticket-types-list` như code

**Given** khung Sự kiện (`su-kien/[eventId]/event-tabs.tsx`) và các tab Check-in, Cài đặt
**When** xem
**Then** bảy tab Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Thành viên · Cài đặt dùng `tabs` gạch chân của 12.3, giữ aria-label "Mục của Sự kiện"; tab thiếu quyền ẩn như code
**And** nút cạnh tiêu đề theo `page-heading`: `button-primary`, hoặc `button-secondary` khi Sự kiện bị khóa (code `lockReason ? 'secondary' : 'primary-on-light'`, ánh xạ 12.2)
**And** tab Check-in: `checkin-progress` mỗi Hạng vé một hàng gồm tên, số tabular (chuỗi `progressLabel` của code) và `progress-bar`
**And** banner Bị khóa là danger (icon bát giác). Khi Sự kiện Đã hủy và đã hoàn tay mọi Đơn, banner chuyển neutral (icon i tròn), theo `status-banner` của 12.3
**And** Sự kiện › Cài đặt "Hủy Sự kiện" (`cancel-event-section.tsx`): `ConfirmDialog` trên `{colors.scrim}`, `{rounded.2xl}`, nút `button-destructive`, focus ban đầu ở ô "Gõ tên Sự kiện để xác nhận"

### Story 12.10: Đơn hàng BTC, tab Đơn và Cần xử lý theo Mực & Chanh

As a Owner hoặc Tài khoản Thành viên có quyền xem Đơn,
I want danh sách Đơn và hàng Cần xử lý có bảng, chip lọc và phân trang theo Mực & Chanh,
So that tôi lọc, tìm, mở Đơn nhanh, thấy ngay Đơn nào lệch tiền, và dùng bàn phím mà vòng focus không đè lên nút bên cạnh.
**UX-DR:** UX-DR97, UX-DR98, UX-DR99, UX-DR100, UX-DR104
**Mock:** `key-btc-orders.html` khung 1, 2a, 2b, 3a, 3b, 4a, 4b, 5 (Cần xử lý chưa có mock)

**Acceptance Criteria:**

**Given** `components/ui/table.tsx`, dùng ở Đơn hàng BTC, tab Đơn, Tổng quan Sự kiện, Cần xử lý, Thành viên và các bảng Quản trị
**When** restyle thành `data-table`
**Then** header không nền, `{typography.caption-strong}`; hàng ngăn bằng hairline `{colors.border}`; ô `{typography.body-sm}`
**And** `TableRow` bỏ `hover:bg-muted/50`: hàng không có nền hover (`row-hover: none`)
**And** số căn phải, `tabular-nums`; Mã Đơn `{typography.code-sm}`; tiến độ trong ô là thanh mini 48×6
**And** chỗ bấm trong bảng giữ như code. Ở bảng Đơn chỉ nút Mã Đơn mở `sheet`; ở bảng báo cáo chỉ `text-link` "Xem chi tiết". Bôi đen email hay SĐT không mở `sheet`
**And** bảng không thêm cột nào

**Given** Đơn có mục Cần xử lý trong danh sách Đơn
**When** xem dòng phụ dưới badge Đơn, trong `su-kien/[eventId]/orders-table.tsx` (bảng và thẻ dưới `md`) và `StatusLines` của `don-hang/organization-orders.tsx`
**Then** dòng phụ (chuỗi `reviewItemLine` của code, ví dụ "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ" hay "Thanh toán trùng") dùng `{typography.caption}` `{colors.warning}`, thay `text-meta text-muted-foreground`
**And** `data-slot="review-line"` giữ ở chỗ code đang có

**Given** hàng chip trạng thái (`order-filter-chips`, `su-kien/[eventId]/orders-toolbar.tsx`) ở Đơn hàng BTC và tab Đơn, chế độ sáng
**When** xem `order-filter-chip`
**Then** mỗi chip là pill `{rounded.full}` cao 40px từ `md`, 44px dưới `md` như code, padding 0 10px, `{typography.label}`
**And** khoảng giữa các chip là 8px (code `gap-1` → 8px)
**And** chip tắt: nền `{colors.sunken}` chữ `{colors.text}`. Hover: nền `{colors.border}`, ở tối `{colors.hover-dark}`; không dùng `{colors.hover}` (trùng `sunken`)
**And** chip bật (`aria-pressed="true"`): nền `{colors.ink}` chữ `{colors.ink-foreground}` 700, icon tích 16px trước nhãn như code. Ở tối: nền `{colors.brand-dark}` chữ `{colors.on-brand}`
**And** pill số (`order-filter-chip-count`): cao 20, rộng tối thiểu 20, padding 0 6px, `{typography.caption-strong}` tabular, nền `{colors.surface}` chữ `{colors.muted}`; đếm bằng 0 thì nét 400
**And** pill số trên chip bật: nền `{colors.ink-border}` chữ `{colors.ink-foreground}`; ở tối nền `{colors.on-brand}` chữ `{colors.brand-dark}`
**And** dưới `md` chip là một hàng cuộn ngang như code. Hàng chừa đủ chỗ để vòng focus 3px lệch 3px của chip không bị `overflow` cắt
**And** chip, thứ tự và số đếm (theo ô tìm và Sự kiện) như code: "Tất cả · Đã thanh toán · Chờ thanh toán · Cần xử lý · Hết hạn · Đã hủy · Đã hoàn tay"

**Given** hàng công cụ cùng card với bảng
**When** xem ở Đơn hàng BTC và tab Đơn
**Then** card nền `{colors.surface}`, `{rounded.xl}` (code `rounded-lg`)
**And** card chứa: chip (hàng 1); ô tìm `input` cao `{spacing.control-height-toolbar}` 44 có icon kính lúp và nút "Xóa ô tìm" khi có chữ; "Tìm" `button-secondary` 44
**And** Đơn hàng BTC có thêm ô chọn "Tất cả Sự kiện" (`order-event-filter`): `<select>` native trông như `input`, cao 44, rộng 256 từ `md`
**And** tab Đơn có thêm "Xuất CSV" (`orders-export-csv`) cao 44
**And** "Bỏ lọc" (`orders-clear-filters`) là `button-ghost` 44, chỉ hiện khi đang lọc
**And** "Tìm" bỏ lớp `border shadow-none` riêng để lấy hình `button-secondary` của 12.2
**And** `<select>` "Tất cả Sự kiện" bỏ `outline-none focus-visible:ring-2` để dùng vòng focus chung (3px lệch 3px, `--ring`)
**And** không thêm cột, nút hay bộ lọc nào ngoài code

**Given** bảng Đơn từ `md` và danh sách dưới `md`
**When** người dùng mở một Đơn
**Then** Mã Đơn trong bảng là nút `{typography.code-sm}` mở `sheet` chi tiết (`order-sheet.tsx`) như code; số tiền căn phải tabular; `status-badge` Đơn tone theo `ORDER_STATUS_BADGE`
**And** dưới `md` bảng thành danh sách thẻ; mỗi thẻ (`event-order-card`, `organization-order-card`) là một nút mở `sheet` như code (mock khung 3a, 3b)
**And** `sheet` chi tiết theo `sheet` của 12.3

**Given** chân bảng (`components/tickee/pagination.tsx`)
**When** danh sách có nhiều trang
**Then** hàng chân ngăn bảng bằng hairline, padding 12×20
**And** bên trái là `pagination-range` ("Hiển thị 21–40 trong 128 Đơn") `{typography.body-sm}` muted tabular. Bên phải là `page-size-select`, rồi nút trước · số trang · sau
**And** nút trang là `button-secondary` tròn 40×40 (`{spacing.control-height-sm}`), `{typography.label}` tabular; khoảng giữa nút 8px (code `gap-1` → 8px)
**And** trang đang xem (`aria-current="page"`): nền `{colors.ink}` chữ `{colors.ink-foreground}` 700, không viền riêng; ở tối `{colors.brand-dark}` / `{colors.on-brand}`
**And** nút trước ở trang đầu và nút sau ở trang cuối có `opacity .4` và vẫn giữ chỗ
**And** "…" `{colors.muted}`, rộng 24, `aria-hidden`
**And** dưới `sm`, "Trang k/N" (`{typography.label}` tabular) thay dãy số như code
**And** hành vi như code: tối đa 7 ô, trang nằm trong URL, về trang 1 khi đổi bộ lọc, `aria-busy` khi tải

**Given** ô "Mỗi trang" (`<select data-slot="pagination-size">`)
**When** xem
**Then** ô vẫn là `<select>` native, không đổi sang popover; lựa chọn 10 · 20 · 50 như code
**And** cao 40, rộng 76, nền `{colors.surface}`, viền 1px `{colors.input-border}`, `{rounded.sm}`, `{typography.body}` 16px tabular
**And** `appearance: none`, chevron 16px `{colors.muted}` bên phải
**And** nhãn "Mỗi trang" `{typography.caption}` `{colors.muted}` đứng trước
**And** bỏ `focus-visible:ring-2` để dùng vòng focus chung

**Given** người dùng nhấn Tab qua chip lọc và nút trang (mock khung 2a, 2b)
**When** một chip hay một nút trang đang focus
**Then** vòng focus (ra ngoài 6px: lệch 3 + dày 3) không đè lên chip hay nút bên cạnh, vì khoảng cách ≥ 8px
**And** thứ tự Tab không đổi

**Given** các trạng thái của danh sách Đơn
**When** danh sách trống, lọc không khớp, lỗi, hay người xem không phải Owner ở Đơn hàng BTC
**Then** trống (mock khung 4b): `empty-state` "Chưa có Đơn nào." + "Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây." + "Xem Sự kiện" `button-secondary`
**And** lọc không khớp (mock khung 4a): "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" `button-secondary`
**And** lỗi: `status-banner` danger "Chưa tải được danh sách Đơn" + "Thử lại"
**And** không phải Owner ở `/btc/{orgId}/don-hang`: khung chỉ-Owner như code
**And** `page-heading` của Đơn hàng BTC: eyebrow tên BTC, không nút

**Given** `/btc/{orgId}/can-xu-ly` có mục (`can-xu-ly/review-queue-list.tsx`)
**When** xem hàng Cần xử lý
**Then** card chứa bảng và danh sách có nền `{colors.surface}`, `{rounded.xl}` (code `rounded-lg`)
**And** mỗi `needs-action-row` có: badge loại mục, mã `{typography.code-sm}`, Người mua, số tiền tabular
**And** số tiền lệch (`review-amount-diff`) dùng `{colors.danger}` và luôn đi cùng chữ "Lệch số tiền · …" như code
**And** badge loại mục giữ tone do `reviewTypeBadge` trả về (`danger`). Spine ghi "badge warning", nhưng tone là giá trị một hàm `lib/` trả về nên không sửa; ghi chỗ lệch vào EXPERIENCE.md › Open items
**And** hàng không có nền hover; bấm Mã Đơn (`needs-action-open`) hay bấm cả hàng vẫn mở `sheet` chi tiết, giữ `cursor-pointer` như code
**And** dưới `md` mỗi mục là một nút như code
**And** `review-filter-chip` (`event-filter-chip.tsx`) giữ cấu trúc và link "Bỏ lọc", chỉ restyle qua token

**Given** người dùng mở một mục Cần xử lý, hoặc hàng ở trạng thái khác
**When** xem `sheet`, hộp và trạng thái
**Then** `sheet` chi tiết (`review-item-sheet.tsx`) theo `sheet` của 12.3
**And** nút trong `review-actions.tsx` theo ánh xạ 12.2 (`primary-on-light` → `button-primary`)
**And** hộp "Ghép với Đơn" (`match-dialog.tsx`) có nút xác nhận `button-primary` (`confirmVariant="primary-on-light"` → `primary`). Radio chọn Đơn lấy hình `radio-filter` do 12.3 dựng; story này không đổi radio
**And** trạng thái giữ câu của code: trống: `empty-state` "Không có gì cần xử lý."; lỗi: `status-banner` danger "Chưa tải được hàng Cần xử lý" + "Thử lại"; không tìm thấy Sự kiện: "Không tìm thấy Sự kiện này." + "Xem mọi mục Cần xử lý" `button-secondary`

### Story 12.11: Wizard tạo và thiết lập Sự kiện theo Mực & Chanh

As a Owner hoặc Tài khoản Thành viên có quyền Sửa Sự kiện,
I want wizard tạo Sự kiện có thanh bước rõ ràng và nút chính màu chanh,
So that tôi biết mình đang ở bước nào, còn mấy bước, và đi tới mở bán mà không phải đoán.
**UX-DR:** UX-DR101, UX-DR102
**Mock:** `key-event-wizard.html` khung 1 (bước "Thông tin" lỗi tại ô), 2 ("Hạng vé"), 3 ("Form mua"), 4 (mobile "Bước 2/4"), 5 (stepper tối)

**Acceptance Criteria:**

**Given** wizard ở màn từ `md`, chế độ sáng
**When** xem `wizard-stepper` (`components/tickee/wizard-stepper.tsx`, `nav` aria-label "Các bước thiết lập Sự kiện")
**Then** mỗi bước có vòng tròn 28px chứa số `{typography.label}` `tabular-nums`, kèm tên bước `{typography.caption-strong}` (code `text-label` → caption-strong). Tên bước hiện tại `{colors.text}`, tên các bước khác `{colors.muted}`
**And** bước hiện tại (`data-state="current"`, `aria-current="step"`): nền `{colors.ink}`, số `{colors.ink-accent}`
**And** bước xong (`data-state="done"`): nền `{colors.success-bg}` + icon tích 16px `{colors.success}`; giữ chữ `sr-only` " (đã xong)"
**And** bước sắp tới (`data-state="upcoming"`): nền `{colors.sunken}`, số `{colors.muted}`
**And** các bước nối bằng hairline 1px `{colors.border}` rộng 24, rộng 40 từ `lg`, như code
**And** bốn bước như code: "Thông tin", "Hạng vé", "Form mua", "Xem trước & mở bán". Stepper thuần hiển thị, không bấm để nhảy bước

**Given** chế độ tối (mock khung 5)
**When** xem stepper
**Then** bước hiện tại có nền `{colors.brand-dark}` số `{colors.on-brand}`. Code tô bằng `bg-btn-on-light text-btn-on-light-foreground`, ở tối thành nền sáng `text-dark`, nên vòng này dựng bằng lớp riêng trong `globals.css` (ví dụ `[data-slot="wizard-stepper"] [data-state="current"]`)
**And** không đổi `data-state` hay `aria-current`
**And** bước xong dùng `success-bg-dark` / `success-dark`; bước sắp tới dùng giá trị `-dark` của `sunken` và `muted`

**Given** màn dưới `md` (mock khung 4)
**When** xem wizard
**Then** stepper chỉ là một dòng "Bước k/N · Tên bước" `{typography.label}` `{colors.text}`, không vòng tròn, giữ `aria-current="step"` như code
**And** `h1` của `page-heading` thu về `{typography.h2}`

**Given** hàng hành động của wizard (`su-kien/event-wizard.tsx`)
**When** ở bất kỳ bước nào
**Then** "Quay lại" là `button-ghost` bên trái, từ bước 2. Bên phải là "Lưu nháp" `button-secondary` và "Tiếp" `button-primary` chanh theo ánh xạ 12.2; không dùng `button-ink` như mock
**And** "Thêm Hạng vé" và "Thêm câu hỏi" là `button-primary` sm
**And** "Sửa", "Xóa", "Lên", "Xuống" là `button-secondary` sm; khi tắt có `opacity .4`
**And** "Lưu" / "Thêm" trong Dialog Hạng vé (`ticket-type-dialogs.tsx`) và Dialog câu hỏi là `button-primary`

**Given** bước "Thông tin" (`event-info-form.tsx`) có ô sai
**When** bấm "Tiếp" (mock khung 1)
**Then** lỗi hiện tại ô theo `input` của 12.3: viền `{colors.danger}` + dòng `{typography.caption}` có icon, ví dụ "Giờ kết thúc phải sau giờ bắt đầu."
**And** wizard ở lại bước như code
**And** từ bước 2, `h1` là tên Sự kiện theo `page-heading` (phần mảnh sau " — " theo A11)

**Given** ô ảnh bìa (`event-image-picker.tsx`)
**When** BTC đã chọn ảnh
**Then** ô hiện ảnh gốc, không `duotone-image` (A6); wizard không có bản xem trước ảnh
**And** hành vi chọn, đổi, xóa ảnh như code

**Given** bước "Hạng vé" (`ticket-types-editor.tsx`; mock khung 2)
**When** có Hạng vé
**Then** mỗi hàng có: tên `{typography.body}` 600, "giá · số suất", và dòng giờ bán của code ("Bán … đến …") `{typography.body-sm}` muted tabular
**And** không có badge "Chưa mở bán". Dòng giờ bán là chỗ duy nhất nói Hạng vé chưa tới giờ mở bán, như code

**Given** bước "Form mua" (`purchase-form-editor.tsx`, `read-only-purchase-form.tsx`, `components/tickee/purchase-form-preview.tsx`; mock khung 3)
**When** xem bản xem trước Form mua
**Then** ô của bản xem trước chỉ đọc, trông như `input`, không vào thứ tự Tab như code
**And** radio của bản xem trước dùng hình `radio-filter` › Xem trước. Hình radio do 12.3 dựng; story này không dựng lại
**And** chữ ba trường mặc định giữ như code, không sửa cho khớp Checkout (N14; đã sửa cho khớp ở lượt riêng 29/12/2026: năm trường như Checkout)

**Given** bước "Xem trước & mở bán" (`publish-panel.tsx`)
**When** xem điều kiện mở bán
**Then** không còn điều kiện Closed Beta
**And** "Mở bán" tắt với Sự kiện có phí khi BTC chưa liên kết tài khoản nhận tiền, như code. Nút dùng hình `button-primary` và trạng thái tắt của 12.2
**And** danh sách điều kiện, lối sửa nhanh và panel lý do khi không sửa được giữ như code

### Story 12.12: Tài khoản nhận tiền và các trang Dashboard còn lại theo Mực & Chanh

As a Owner,
I want trang Tài khoản nhận tiền, Thành viên, lưới Sự kiện và các trang Dashboard còn lại dùng cùng bộ Mực & Chanh,
So that mọi trang Dashboard nhìn thống nhất, và tôi liên kết tài khoản ngân hàng mà không phải đoán.
**UX-DR:** UX-DR105, UX-DR106, UX-DR73
**Mock:** chưa có mock cho các trang của story này; restyle qua token và component

**Acceptance Criteria:**

**Given** Owner mở `/btc/{orgId}/tai-khoan-nhan-tien` khi BTC chưa liên kết tài khoản nào
**When** trang hiện
**Then** thẻ "Tài khoản nhận tiền" (`payout-account-card`) có nền `{colors.surface}`, `{rounded.xl}`; `cardClass` trong `shared.tsx` đổi `rounded-lg` → `rounded-xl`
**And** thẻ có câu "BTC chưa liên kết tài khoản ngân hàng nào." và nút "Liên kết tài khoản ngân hàng" `button-primary` chanh (`link-account-button.tsx`, `primary-on-light` → `primary` theo 12.2)
**And** khi đang liên kết, nút bận như code và trình đọc màn hình nghe "Đang liên kết tài khoản, hoàn tất trong cửa sổ ngân hàng."
**And** liên kết xong hiện `toast` "Đã liên kết {ngân hàng} •••• {4 số cuối}." (chuỗi như code)
**And** liên kết chưa xong hiện `status-banner` danger dưới nút + "Thử lại", câu theo nguyên nhân như code
**And** cửa sổ liên kết ngân hàng của nhà cung cấp không restyle. Nó chỉ nhận màu nút từ `--primary` (sau 12.1 là chanh)
**And** `readPrimaryColor()` và `FALLBACK_PRIMARY_COLOR` giữ như code (N13 còn mở)

**Given** BTC đã liên kết ít nhất một tài khoản
**When** xem danh sách
**Then** mỗi tài khoản là một thẻ (`payout-account-row`), `{rounded.xl}` (code `rounded-lg`); tài khoản mặc định xếp đầu như code
**And** thẻ có ô chữ tắt ngân hàng nền `{colors.sunken}` và tên ngân hàng `{typography.label}`
**And** tài khoản mặc định có `status-badge` neutral "Mặc định" kèm dòng "Đơn mới nhận tiền vào tài khoản này."; tài khoản không nhận được tiền có `status-badge` danger "Không nhận được tiền"
**And** thẻ hiện "•••• 1234 · CHỦ TÀI KHOẢN" (số tabular), cùng "Mã VA" và nút sao chép như code
**And** "Đặt làm mặc định" là `button-secondary` sm; "Hủy liên kết" giữ variant của code
**And** cuối danh sách là "Thêm tài khoản" `button-secondary`
**And** `dialog` "Hủy liên kết tài khoản này?" với "Hủy liên kết" / "Giữ tài khoản" theo `ConfirmDialog` của 12.3; giữa màn ở mọi cỡ màn như code (Quyết định 2 của spec 12.3)

**Given** BTC có từ 3 tài khoản
**When** xem bộ lọc (`account-filters.tsx`)
**Then** ô tìm trông như `input`, có nút "Xóa chữ đang tìm" khi có chữ
**And** chip `payout-filter-chip` "Tất cả · Mặc định · Không mặc định · Không nhận được tiền" và các chip ngân hàng theo `filter-chip`: pill cao 40px từ `md`, 44px dưới `md`; khoảng giữa chip 8px; chip tắt nền `{colors.sunken}` chữ `{colors.text}`; hover nền `{colors.border}` (tối `{colors.hover-dark}`); chip bật nền `{colors.ink}` chữ `{colors.ink-foreground}` 700 + icon tích 16px; ở tối `{colors.brand-dark}` / `{colors.on-brand}`
**And** giữ `aria-pressed` và hai nhóm "Lọc theo trạng thái", "Lọc theo ngân hàng"
**And** không khớp: `payout-account-no-match` "Không có tài khoản nào khớp bộ lọc." cùng nút bỏ lọc như code

**Given** BTC chưa mở được tài khoản nhận tiền, trang đang tải, hay trang lỗi
**When** xem trang
**Then** khối thông báo (`merchant-notice.tsx`) thay nút liên kết, câu như code
**And** khối này có `input` số điện thoại (`phone-form.tsx`, `contact-phone-form`) theo `input` của 12.3, và nút "Thử lại" `button-secondary`
**And** khối "Tạm ngừng bán" (`payment-service-block.tsx`) chỉ restyle qua token. Câu và trạng thái mô hình key riêng giữ như code (Q12)
**And** đang tải: skeleton (`shared.tsx`) theo hình thẻ `{rounded.xl}`
**And** lỗi: "Chưa tải được tài khoản nhận tiền" + "Thử lại" như code

**Given** lưới Sự kiện `/btc/{orgId}` (`organization-home.tsx`), danh sách "Sự kiện được giao" (`assigned-events.tsx`) và trang Quét vé chọn Sự kiện (`quet-ve/scan-event-picker.tsx`)
**When** xem thẻ Sự kiện
**Then** mỗi thẻ (`event-card`, `assigned-event-card`, `scan-event-card`) có nền `{colors.surface}`, `{rounded.xl}` (code `rounded-lg`)
**And** ngày dùng `{colors.brand-text}`, tên `{typography.h3}`, giá `{typography.price}` tabular, ở chỗ thẻ đang có các trường này; badge theo `status-badge`
**And** lưới giữ như code (`gap-stack sm:grid-cols-2 lg:grid-cols-3`, quy tắc 14/12)
**And** nút đang `primary-on-light` (`organization-home.tsx`, `scan-event-picker.tsx`) là `button-primary` theo 12.2
**And** nút tắt trên thẻ (`event-card-shortcuts`, `SHORTCUT_CLASS`) bỏ `focus-visible:outline-2 focus-visible:outline-offset-2` riêng để dùng vòng focus chung

**Given** thẻ Sự kiện ở Dashboard có ảnh (`event-card-image`)
**When** xem thẻ
**Then** ảnh hiện là ảnh gốc 16:9 `object-cover`, không qua `duotone-image` (đổi 29/12/2026; bản 12.12 ban đầu: qua `duotone-image` của 12.3); giữ `alt` và `onError` → fallback như code
**And** thẻ không có ảnh giữ `event-card-placeholder` như code
**And** N7 đã chốt 29/12/2026: thẻ Dashboard không duotone

**Given** trang Thành viên `/btc/{orgId}/thanh-vien` (`member-accounts.tsx`, `member-account-form.tsx`, `reset-password-dialog.tsx`, `credential-result.tsx`) và `event-members`
**When** xem và thao tác
**Then** bảng theo `data-table` (12.10), menu của hàng theo `popover-menu`, hộp theo `dialog` (giữa màn ở mọi cỡ màn như code, Quyết định 2 của spec 12.3)
**And** `AlertDialog` có trong code (`member-accounts.tsx`) giữ là `AlertDialog`, focus ban đầu ở nút an toàn như code
**And** nút `primary-on-light`, kể cả nút lọc đang chọn, là `button-primary` theo 12.2
**And** hành vi kế thừa

**Given** trang đích `/btc` (`no-organization.tsx`, `assigned-events.tsx`), lưới Sự kiện trống, Quét vé không có Sự kiện, và Cài đặt BTC ẩn `/btc/{orgId}/cai-dat`
**When** các trang này hiện trạng thái rỗng
**Then** trạng thái rỗng theo `empty-state` của 12.3, câu như code
**And** `/btc` giữ `SiteHeader` thường và khung một cột như code
**And** Cài đặt BTC vẫn không có trong điều hướng; route vẫn còn

### Story 12.13: Quản trị Tingee theo Mực & Chanh

As a Quản trị Tingee,
I want trang Quản trị có topbar mực, tab gạch chân, bảng trong thẻ và hộp xác nhận nói rõ hậu quả,
So that tôi xử lý báo cáo, khóa hay mở lại nhanh, và không nhầm hành động phá hủy với hành động thường.
**UX-DR:** UX-DR107, UX-DR108, UX-DR109, UX-DR110
**Mock:** `key-admin.html` khung 1 (tab Báo cáo), 2a ("Hủy Sự kiện?"), 2b ("Khóa Sự kiện hoặc BTC?"), 3 (chi tiết báo cáo), 4 (rỗng), 5 (tối)

**Acceptance Criteria:**

**Given** Quản trị Tingee mở `/admin` hay `/admin/bao-cao/{eventId}` trên desktop, chế độ sáng
**When** trang hiện
**Then** `app/(admin)/layout.tsx` đặt `SiteHeader` trong thanh `dashboard-topbar`: nền `{colors.ink}`, `data-surface="ink"`, cao `{spacing.topbar-height}` 60; thanh tràn hết chiều ngang màn; nội dung thanh thẳng cột `max-w-6xl` 1152
**And** phần trong thanh giống topbar Dashboard: wordmark; menu tài khoản `button-ghost` sm có `CircleUserRound` + email hoặc số điện thoại `truncate`; nút đổi giao diện tròn 40 viền 1px `{colors.ink-border}` sát mép phải. Story nào trong 12.8 và 12.13 làm trước thì dựng phần này, story sau dùng lại
**And** không sidebar, không `bottom-tab-bar`, không thêm mục điều hướng
**And** nhãn "Quản trị Tingee" giữ ở eyebrow `page-heading`, không thêm vào topbar
**And** nội dung một cột tối đa 1152px (`max-w-6xl`); lề `{spacing.gutter-mobile}`, 32px từ `md`
**And** chỉ đổi JSX và className của `layout.tsx`
**And** mực chỉ ở topbar; chanh chỉ ở nút chính

**Given** chế độ tối (mock khung 5)
**When** xem `/admin`
**Then** topbar dùng giá trị mực tối, viền dưới 1px `{colors.ink-border}`
**And** vạch tab đang chọn là chanh, theo `tabs` của 12.3
**And** "Mở lại" là `button-primary` chanh tối, không phải bản `button-ink` đảo sáng của mock khung 5

**Given** `/admin` (`admin-console.tsx`; mock khung 1)
**When** trang hiện
**Then** `page-heading` có eyebrow "Quản trị Tingee", tiêu đề "Quản trị"
**And** `TabsList` (aria-label "Mục quản trị") là `tabs` gạch chân của 12.3: "Tạm ngừng bán · Dead-letter · Báo cáo"
**And** mỗi tab là một card nền `{colors.surface}`, hairline, `{rounded.xl}` (code `rounded-lg bg-card … shadow-card`) chứa `data-table`, ở `event-reports.tsx`, `dead-letter-jobs.tsx` và `suspended-payment-services.tsx`
**And** "Mở lại" và "Requeue" trong bảng là `button-primary` sm theo ánh xạ 12.2
**And** `empty-state` của các tab dùng `rounded-xl` thay `rounded-lg`, câu như code

**Given** tab Báo cáo (`event-reports.tsx`)
**When** xem danh sách nhóm báo cáo
**Then** `radio-filter` "Chờ xử lý" (mặc định) / "Tất cả" nằm trên bảng, trong card (`fieldset data-slot="event-report-filter"`, legend `sr-only` "Lọc nhóm báo cáo"). Hình radio do 12.3 dựng
**And** trạng thái nhóm là `status-badge` warning "Chờ xử lý" hoặc neutral "Đã xử lý"
**And** Sự kiện hay BTC bị khóa có badge danger "Bị khóa" dưới tên
**And** "Xem chi tiết" là `text-link` mở `/admin/bao-cao/{eventId}`, và là chỗ bấm duy nhất của hàng

**Given** tab Báo cáo không có nhóm nào (mock khung 4)
**When** trang hiện
**Then** `empty-state` nằm trong card thay bảng: ô `{colors.sunken}` 84px + icon cờ (`Flag`), "Chưa có báo cáo nào."
**And** mô tả theo bộ lọc như code. "Chờ xử lý": "Báo cáo mới của Người mua sẽ hiện ở đây. Chọn “Tất cả” để xem cả nhóm đã xử lý." "Tất cả": "Báo cáo của Người mua sẽ hiện ở đây."
**And** không có nút

**Given** `/admin/bao-cao/{eventId}` (`event-report-detail.tsx`, `organization-events.tsx`; mock khung 3)
**When** trang hiện
**Then** "Quay lại" là `text-link` có mũi tên, về tab Báo cáo như code
**And** thẻ "Xử lý báo cáo" (section aria-label "Xử lý báo cáo") có: `status-badge` và dòng đếm (`event-report-open-count`) `{typography.body-sm}` muted tabular; "Đánh dấu đã xử lý" `button-secondary`; "Khóa" và "Hủy Sự kiện" `button-destructive`
**And** hai thẻ "Sự kiện" và "BTC" (`Card` + `Row` của code) là `key-value-card`: nền `{colors.surface}`, hairline `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding}`, tiêu đề `{typography.title}`
**And** mỗi cặp trong thẻ là một cột: `dt` `{typography.body-sm}` `{colors.muted}`, cách 4px trên `dd` `{typography.body}` `wrap-break-word`. Các cặp cách nhau `{spacing.stack}`
**And** `dd` có thể chứa `status-badge` danger "Bị khóa", giờ tabular, và `text-link` đường dẫn công khai mở tab mới kèm chữ ẩn "(mở tab mới)", như code
**And** "Mở khóa Sự kiện" và "Mở khóa BTC" là `button-secondary` dưới danh sách
**And** card bảng "Báo cáo" và "Nhật ký khóa" theo `data-table`

**Given** mọi hộp xác nhận của Quản trị (`moderation-dialogs.tsx`, `dead-letter-jobs.tsx`, `suspended-payment-services.tsx`)
**When** hộp mở
**Then** hộp là `ConfirmDialog` (Dialog của 12.3) trên `{colors.scrim}`, nêu hậu quả như code, footer xếp dọc
**And** nút xác nhận "Mở lại", "Requeue", "Mở khóa", "Đánh dấu đã xử lý" là `button-primary` rộng hết (`confirmVariant="primary-on-light"` → `primary` theo 12.2), không theo nút mực của mock
**And** không đổi `ConfirmDialog` sang `AlertDialog`, cũng không thêm `AlertDialog`: Quản trị không có `AlertDialog` trong code

**Given** hộp "Khóa Sự kiện hoặc BTC?" (mock khung 2b)
**When** hộp mở
**Then** hộp có `radio-filter` chọn đối tượng (`lock-target`). Đối tượng đang bị khóa thì tắt kèm "Đang bị khóa"; mặc định chọn đối tượng còn khóa được; focus đầu ở radio đối tượng, như code
**And** Textarea "Lý do" (`moderation-reason`) theo `input` của 12.3: cao theo `rows={4}` (≈ 128px), padding 11×14
**And** ngay dưới Textarea là `moderation-reason-hint` "Bắt buộc, từ 5 đến 500 ký tự · n/500" `{typography.caption}` `{colors.muted}` `tabular-nums` (code `text-meta` → caption). Dòng này không đổi màu khi thiếu hay vượt; lỗi là dòng `FieldError` riêng
**And** hành vi đếm và lỗi như code: đếm sau khi bỏ khoảng trắng đầu và cuối; lỗi chỉ hiện sau khi gõ hoặc rời ô; `aria-describedby` trỏ tới gợi ý và lỗi
**And** nút "Khóa" là `button-destructive`, tắt (`opacity .4`) tới khi lý do hợp lệ, mang `aria-describedby` trỏ dòng gợi ý

**Given** hộp "Hủy Sự kiện?" cho Sự kiện đang bị khóa (mock khung 2a)
**When** hộp mở
**Then** focus đầu ở Textarea "Lý do"; Textarea và dòng đếm giống hộp "Khóa Sự kiện hoặc BTC?"
**And** nút "Hủy Sự kiện" là `button-destructive`, tắt (`opacity .4`) tới khi lý do hợp lệ và số liệu xem trước đã tải; nút mang `aria-describedby` trỏ dòng gợi ý
**And** lỗi tải số liệu xem trước có link "Thử lại" như code

### Story 12.14: Soát accessibility, chuyển động, responsive và nền tảng của lượt Mực & Chanh

As a người dùng Tickee,
I want mọi màn sau lượt làm mới đạt tương phản, focus, vùng chạm, chuyển động và bố cục như spine,
So that tôi dùng được Tickee bằng bàn phím, trình đọc màn hình, trên màn nhỏ hay khi bật giảm chuyển động.
**UX-DR:** UX-DR111, UX-DR112, UX-DR113, UX-DR114, UX-DR115, UX-DR116; dọn alias chữ của UX-DR50

**Acceptance Criteria:**

**Given** 12.1 đến 12.13 đã xong
**When** soát toàn bộ `apps/web` ở chế độ sáng và tối bằng công cụ đo tương phản
**Then** mọi cặp màu đang dùng có trong các bảng ở DESIGN.md › Colors › Tương phản đã kiểm (Nền, chữ và trạng thái; Khối mực và cuống vé; Vòng focus; Component; Soát vé) và đạt: chữ ≥ 4.5:1, UI ≥ 3:1
**And** không còn cặp nào trong bảng "Cấm": `#FFFFFF` trên `brand`; `brand` trên `page`/`surface` làm chữ; `focus` trên `ink`; `muted`/`brand-text` trên `ink`; `focus-dark` so với `brand-dark` trên `purchase-bar` tối; `focus-on-brand` cho nút chanh ngoài khối chanh; `ink-accent-dark` trên `brand-dark`; glyph "+" `ink-accent-dark` trên `text-dark`; pill đếm sidebar tối nền `ink-dark`; chữ trên ảnh duotone `.55`; mục chọn `segmented-control` nền `surface`; `scan-valid` cạnh đỏ cũ #FF6B81 hay hổ phách #F5C451
**And** chữ trên mọi nền chanh là chữ mực; chữ thương hiệu trên nền sáng dùng `{colors.brand-text}`
**And** viền `{colors.border}` chỉ để trang trí; ô nhập dùng `{colors.input-border}`

**Given** mọi bề mặt
**When** soát chỉ báo trạng thái và cây truy cập
**Then** chanh không bao giờ là chỉ báo duy nhất trên nền sáng: mục chọn có chữ đậm + `aria-current`; cột biểu đồ có mép mực; nút chanh nhận diện bằng nhãn mực
**And** banner trạng thái đổi cả màu lẫn icon; chiều so kỳ trước có mũi tên và dấu
**And** Soát vé dùng kênh liếc chính là độ sáng + sọc + hình icon 128px, cộng tiêu đề và âm thanh. "Đã check-in" và "Vé không hợp lệ" cùng hình "dừng lại", tách nhau bằng tiêu đề và dòng dưới
**And** tiêu đề trộn đậm–mảnh là một heading, phần mảnh là `<span>` bên trong, không `overflow: hidden`
**And** các phần sau có `aria-hidden`: halftone, lớp duotone, tem (khi badge đã nói), sticker, minh họa landing, lỗ bấm và răng cưa vé
**And** `tag` và `event-card` ví dụ của Landing nằm ngoài thứ tự Tab
**And** mọi `aria-*`, role và tên truy cập có trước Epic 12 vẫn còn

**Given** người dùng điều hướng bằng bàn phím trên mọi bề mặt
**When** một phần tử nhận focus
**Then** vòng focus là `outline` 3px lệch 3px, chỉ khi `:focus-visible`, màu lấy từ `--ring` của `data-surface` (12.2)
**And** trong `apps/web` không còn lớp focus riêng đè vòng chung (`focus-visible:outline-2`, `focus-visible:outline-offset-2`, `outline-none focus-visible:ring-2`); kiểm bằng tìm kiếm trong mã
**And** vòng focus không bị thanh dính che (WCAG 2.4.11): bề mặt Người mua có `purchase-bar`: `scroll-padding-bottom` = `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + safe-area; Dashboard khi có `bottom-tab-bar`: `scroll-padding-bottom` = `{spacing.tab-bar-height}` + safe-area
**And** vòng focus của chip trong hàng cuộn ngang và của phần tử trong khung bảng `overflow-x-auto` hiện đủ, không bị cắt

**Given** mọi control tương tác
**When** đo vùng chạm và khoảng cách
**Then** các cỡ đều ≥ 24px: `{spacing.stepper-button}` 34, `{spacing.control-height}` 48, `{spacing.control-height-sm}` 40 (nút sm, nút trang, "Mỗi trang"), `{spacing.control-height-toolbar}` 44, `{spacing.icon-button}` 40, `{spacing.nav-item-height}` 42
**And** `filter-chip` cao 44px dưới `md`; hàng radio cao ≥ 44px
**And** chip với chip, nút trang với nút trang cách nhau ≥ 8px; thứ tự Tab không đổi
**And** phần kế thừa của WCAG 2.2 AA vẫn đạt: thu phóng 200% và màn 320px không cuộn ngang; `lang="vi"`; thông báo cho trình đọc màn hình như code; ngoại lệ thời gian của Giữ chỗ

**Given** các chuyển động của lượt này (thời lượng là `[ASSUMPTION]`)
**When** hover, nhấn, mở `sheet` hay `dialog`, hiện `toast`, đổi `tabs`, đổi theme
**Then** hover và nhấn 120–150ms `ease-out`; `sheet` và `dialog` 200–250ms; `toast` 200ms; đổi `tabs` ≤ 150ms
**And** `scan-result-overlay` hiện ngay, giữ fade 150ms đang có; đổi theme không có hiệu ứng
**And** giữ như code (Q9, A8 còn mở): animation Landing trong `globals.css` (marquee, hiện dần khi cuộn `Reveal`, glow, bob, sweep, caret, rise), `product-demo` tự chuyển tab sau 6 giây, `ticket-rise` 560ms, rung Thành công `shown`, tooltip biểu đồ
**And** không có parallax, animation lặp mới, chuyển động trang trí, đếm số chạy, nhấp nháy khi KPI đổi hay highlight Đơn mới; sticker nghiêng đứng yên

**Given** hệ thống bật `prefers-reduced-motion: reduce`
**When** dùng mọi bề mặt
**Then** rule trong `globals.css` vẫn tắt mọi animation và transition, kể cả những cái thêm trong Epic 12
**And** kết quả quét hiện tức thì; Vé không trượt; không rung; `product-demo` không tự chuyển; skeleton đứng yên

**Given** mọi bề mặt ở 390px, `md`–`lg` và từ `lg`
**When** soát bố cục theo EXPERIENCE.md › Responsive & Platform
**Then** Trang Sự kiện: dưới `md`: một cột, lề `{spacing.gutter-mobile}`; hero và thanh mua cách mép `{spacing.block-inset-mobile}`; tiêu đề `{typography.display-sm}`; `md`–`lg`: cột giữa `{spacing.content-max-buyer}`, thanh nổi đáy; từ `lg`: lưới `1fr` + `{spacing.buy-panel-width}`, panel "Chọn vé" dính, thanh mua tĩnh trong panel, tiêu đề `{typography.display}`
**And** Checkout, Trang Đơn, `/xem-ve`: một cột; từ `md` cột giữa `{spacing.content-max-buyer}`
**And** Dashboard và Quản trị dưới `md`: topbar `{spacing.topbar-height}`; `bottom-tab-bar` chỉ ở Dashboard BTC; bảng thành thẻ; chip lọc 44px cuộn ngang; phân trang "Trang k/N" dưới `sm`; `h1` page-heading `{typography.h2}`; `wizard-stepper` một dòng; `dialog` giữ giữa màn như code (Quyết định 2 của spec 12.3); KPI Tổng quan BTC: hàng 1 hai cột (Doanh thu chiếm cả hàng); hàng 2 một cột dưới `sm`, ba cột từ `sm`
**And** Dashboard `md`–`lg`: sidebar thu icon, kế thừa bố cục bộ cũ. Từ `lg`: sidebar `{spacing.sidebar-width}`, KPI theo lưới code
**And** Màn quét: toàn màn, dọc, mực ở mọi cỡ
**And** Landing: 1–2 cột dưới `md` (CTA xếp chồng); 2 cột `md`–`lg`; 4 cột từ `lg`, khoảng `{spacing.grid-gap-wide}`, khung `{spacing.content-max-landing}`

**Given** nền tảng
**When** tải trang và đổi theme
**Then** font nạp qua `next/font` (`vietnamese`, `display: swap`), không chặn hiển thị
**And** `meta theme-color` lấy từ `THEME_CONFIG.themeColors` (`page` / `page-dark`, đã đổi ở 12.1) qua `THEME_SCRIPT` như code
**And** không dựng `theme-color` riêng cho Màn quét. Spine ghi Màn quét theo `{colors.ink}` là `[ASSUMPTION]`, phải đổi meta theo route nên giữ như code
**And** favicon theo `prefers-color-scheme` của hệ thống, không theo nút đổi giao diện trong app
**And** kế thừa: `getUserMedia` trên HTTPS, Vibration API, redirect giống nhau mọi thiết bị, OG preview, safe-area, mã truy cập Đơn trong `localStorage` (`tickee:order-access`)
**And** trang thanh toán Tingee và cửa sổ liên kết ngân hàng ngoài Tickee không restyle

**Given** alias chữ tạm của Story 12.1 (`--text-meta`, `--text-headline`, `--text-amount`)
**When** dọn cuối epic
**Then** mọi `className` còn dùng `text-meta`, `text-headline`, `text-amount` trong `apps/web` đổi sang tên mới theo vai trò ở DESIGN.md › Typography › Vai trò (`text-meta` → `text-body-sm` cho bảng, meta, sidebar hay `text-caption` cho chú thích; `text-headline` → `text-h2` cho tiêu đề panel, `<h1>` của Checkout và Thành công hay `text-h3` cho Giới thiệu, Dialog, `event-card`)
**And** ba alias bị xóa khỏi `globals.css`; tìm trong `apps/web` không còn `text-meta`, `text-headline`, `text-amount`, `text-input`
**And** đổi tên giữ vai trò và giá trị hiển thị: chỗ nào vai trò khác với alias (ví dụ chú thích đang `text-meta` thành `text-caption`) thì đối chiếu lại bằng mắt ở sáng và tối

**Given** các mục còn mở của lượt Mực & Chanh
**When** soát diff của cả epic
**Then** các mục sau giữ như code, không đụng: Q1: `ALREADY` đỏ, cùng hình `scan-result-invalid`; Q9: animation Landing, `product-demo` tự chuyển; Q10: không CTA trong `landing-header`; Q12: chữ và trạng thái mô hình key riêng trong `lib/reporting/status-notices.ts`, `lib/organizer/payment-service.ts`; N2: không token hay component `scan-result-recent`; N11: câu `empty-state` của Trang Đơn khi không có mã; N13: `readPrimaryColor()`, `FALLBACK_PRIMARY_COLOR`; N14: chữ ba trường mặc định của bản xem trước Form mua; J1, J2, J3: không thêm bước, lối vào hay màn nào cho Tổng quan BTC, Đơn hàng BTC hay người nhận Vé

### Story 12.15: UI kit nội bộ theo Mực & Chanh

As a người duyệt giao diện của Tickee,
I want trang `/ui-kit` hiện đủ mọi component và trạng thái của lượt Mực & Chanh ở cả sáng lẫn tối,
So that tôi đối chiếu được từng component với DESIGN.md ở một chỗ, không phải đi qua từng màn.
**UX-DR:** UX-DR117

**Acceptance Criteria:**

**Given** 12.1 đến 12.13 đã xong
**When** bắt đầu story
**Then** mọi component trong kit lấy từ component thật của app (không vẽ lại riêng cho kit), nên kit phản ánh đúng kết quả các story trước

**Given** `/ui-kit` (`app/(public)/ui-kit/ui-kit.tsx`)
**When** mở ở chế độ sáng rồi tối
**Then** trang hiện đủ 69 khóa `components` của DESIGN.md (danh sách ở UX-DR117), cộng skeleton, checkbox và `checkin-progress`; mỗi mục đối chiếu được theo tên khóa
**And** trang hiện các trạng thái spine quy định: nút: các biến thể, tắt, đang chạy; `status-badge` và `status-banner`: đủ tone; `radio-filter`: chưa chọn, chọn, tắt, xem trước; `filter-chip`: tắt, bật, đếm bằng 0; `pagination`: trang đang xem, nút tắt; `wizard-stepper`: xong, hiện tại, sắp tới, và dòng mobile; ba kết quả quét `scan-result-valid`, `scan-result-invalid`, `scan-result-used`
**And** các mục cũ của kit (`kit-stage`, `kit-buttons`, `kit-loading`, `kit-badges`, `kit-banners`, `kit-empty`, `kit-form`, `kit-image`, `kit-overlays`, `kit-type`) cập nhật theo component mới; không còn mẫu stage hay coral của bộ cũ
**And** kit chỉ hiển thị: dữ liệu mẫu tĩnh, không thêm hành vi, fetch hay route
