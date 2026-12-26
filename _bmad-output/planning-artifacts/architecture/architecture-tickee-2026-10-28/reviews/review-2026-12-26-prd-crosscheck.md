# Đối chiếu epics và UX với PRD 26/12/2026

**Nguồn đúng:** `prds/prd-tickee-2026-10-27/prd.md` (bản 26/12/2026).
**Đối chiếu:** `epics.md`; `ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` (gọi tắt **UX mới**); `ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md` (gọi tắt **UX cũ**). Số dòng theo working tree ngày 26/12/2026, chưa commit.

## Kết luận

Không có phát hiện critical hay high. Các tóm tắt FR và NFR trong `epics.md` khớp PRD, trừ NFR-3 (M1). Còn 23 phát hiện medium, thuộc ba nhóm:

- việc PRD đã chốt hoặc bắt buộc mà chưa nơi nào nhận (M1–M7);
- câu mâu thuẫn trong phần tóm tắt và ở Story 7.6 (M8–M12);
- story `done` có hành vi đã bị thay mà chưa có ghi chú (M13–M23).

**Phạm vi đã kiểm.** Đọc hết PRD, UX mới, phần Requirements Inventory, FR Coverage Map và Epic List của `epics.md`. Epic 1–7 đọc phần lớn. Epic 8–12 chỉ đọc các đoạn có từ khóa của mô hình cũ. UX cũ chỉ đọc phần diff, bảng banner, Open Questions và các đoạn có từ khóa. Ngày và số PR kiểm bằng `git log`. Code chỉ được tra ở những chỗ ghi "Code:"; không chạy app hay test.

## A. Việc PRD đòi mà chưa nơi nào nhận

### M1 (medium). Phòng chờ của NFR-3 bị ghi là hoãn, trong khi PRD vẫn yêu cầu
- **Vị trí:** `epics.md:102`; bảng "Việc còn mở chưa có story" `epics.md:488-499`.
- **Trích:** "Phòng chờ đang hoãn; tạm dựa vào giới hạn tốc độ và cache trang (AD-31, AD-37)."
- **PRD (NFR-3):** "Có phòng chờ cho Sự kiện đông Người mua `[ASSUMPTION: tiêu chí bật phòng chờ — Câu hỏi mở #5]`". Chỉ tiêu chí bật còn mở. Spine có dòng này ở Deferred, bảng việc còn mở của epics thì không.
- **Sửa đề xuất, dòng 102:** "PRD yêu cầu có phòng chờ cho Sự kiện đông Người mua; **chưa làm**, tiêu chí bật chờ PRD Câu hỏi mở #5. Hiện dựa vào giới hạn tốc độ và cache trang (AD-31, AD-37)."
- **Thêm vào bảng:** "| Phòng chờ cho Sự kiện đông | NFR-3 | PRD Câu hỏi mở #5; spine Deferred | Sau kiểm thử tải trên staging, hoặc trước Sự kiện dự kiến trên 5.000 người cùng mua |"

### M2 (medium). Chưa có màn để Quản trị Tingee xác nhận Merchant con trùng SĐT
- **Vị trí:** `epics.md:252` (UX-DR44); `epics.md:488-499`; UX mới dòng 140 và bảng § Hành vi đích (dòng 94-104).
- **Trích (epics 252):** "thêm xác nhận Merchant con trùng SĐT (FR-5) và mở lại cấp nền tảng (FR-15)". **Trích (UX mới 140):** "`/admin` (Tạm ngừng bán · Dead-letter · Báo cáo; thêm Yêu cầu dữ liệu khi làm Story 7.6)".
- **PRD:** FR-4 cho Quản trị Tingee "quyền xác nhận Merchant con của BTC khi SĐT bị trùng"; FR-5: "Owner đổi sang SĐT khác, hoặc chờ Quản trị Tingee xác nhận".
- **Code:** API đã có (`apps/api/src/modules/admin/merchant.controller.ts`), web không gọi API đó và `/admin` chỉ có ba tab. Trong khi đó màn của BTC bảo "chờ Tickee xác nhận" (UX mới dòng 355). BTC gặp ca này chưa liên kết được ngân hàng, nên chưa bán được Vé có phí nếu không đổi SĐT.
- **Sửa đề xuất, epics 252:** "…*(26/12/2026: bỏ hàng duyệt Closed Beta. **Chưa có giao diện:** xác nhận Merchant con trùng SĐT (FR-5, API đã có) và mở lại cấp nền tảng (FR-15, Task 7).)*"
- **Thêm vào bảng việc còn mở:** "| Màn `/admin` xác nhận Merchant con trùng SĐT (API đã có) | FR-4, FR-5 | Chưa có | Trước Sự kiện thật đầu tiên |"
- **Thêm vào UX mới § Hành vi đích:** "| Xác nhận Merchant con trùng SĐT (FR-5) | `/admin` | Danh sách BTC chờ xác nhận: tên, SĐT, chờ từ lúc nào; "Xác nhận" qua `ConfirmDialog` | Chưa có việc nhận |"

### M3 (medium). Hai điều kiện mở công khai không có trong bảng việc còn mở
- **Vị trí:** `epics.md:488-499`; dòng cuối bảng chỉ có KYC (FR-6).
- **PRD §11.4:** điều kiện 3 "KYC đầy đủ **và các biện pháp chống lừa đảo** đã hoạt động"; điều kiện 4 "Pháp chế xác nhận mô hình Token và nghĩa vụ thương mại điện tử, thuế" (cũng ở §8, R-6, R-7).
- **Sửa đề xuất, thêm hai dòng:**
  - "| Biện pháp chống lừa đảo ngoài KYC (chưa đặc tả) | FR-6 | PRD §11.4 điều kiện 3, R-1 | Trước khi mở công khai |"
  - "| Pháp chế xác nhận mô hình Token, nghĩa vụ thương mại điện tử và thuế | — | PRD §8, §11.4 điều kiện 4 | Trước khi mở công khai |"

### M4 (medium). Giao diện chuyển quyền Owner đang ẩn, làm Story 7.6 có đường cụt
- **Vị trí:** `epics.md:488-499` (không có dòng nào); `epics.md:2363-2421` (Story 7.6); UX mới dòng 88 và 135.
- **Trích (7.6):** từ chối xóa với lý do "Cần chuyển quyền Owner trước (Story 10.5)". Phần "Cần chốt khi làm" mới nhắc giao diện này đang ẩn từ 14/12/2026.
- **PRD:** FR-2 "Owner chuyển quyền Owner bằng cách nhập email người nhận"; FR-38 "Người đang là Owner của một BTC phải chuyển quyền Owner (FR-2) trước khi xóa được."
- **Code:** `cai-dat/page.tsx` ẩn khối này bằng cờ `SHOW_OWNERSHIP_TRANSFER`; mục "Cài đặt" cũng ẩn khỏi điều hướng (`lib/organizer/nav.ts:98-100`).
- **Sửa đề xuất:** thêm vào bảng "| Hiện lại giao diện chuyển quyền Owner (ẩn từ 14/12/2026) | FR-2, FR-38 | Story 10.5; Story 7.6 "Cần chốt khi làm" | Trước hoặc cùng Story 7.6 |", và thêm một dòng tương ứng vào UX mới § Hành vi đích.

### M5 (medium). Hai lỗi đã có đích rõ nhưng không việc nào nhận sửa
- **Vị trí:** UX mới dòng 554 (N11) và 556 (N14); § Hành vi đích dòng 94-104; `epics.md:488-499`.
- **Trích (N14):** "PRD FR-9 chốt năm trường mặc định… bản xem trước phải theo." **Trích (N11):** "link không mã của email "BTC đã hủy Đơn" là lỗi code, chưa sửa."
- **PRD:** FR-9 có năm trường mặc định bắt buộc; FR-3 "Trang Đơn chỉ mở được bằng link có mã truy cập của Đơn".
- **Code:** cả hai lỗi còn: `purchase-form-preview.tsx:14-26` vẫn có ba trường; `buyer-email-jobs.ts:185` gọi `orderPath(order.code)`, thiếu `accessToken`.
- **Sửa đề xuất:** thêm hai dòng vào bảng của epics (và hai hàng vào § Hành vi đích):
  - "| Bản xem trước Form mua hiện đủ năm trường mặc định | FR-9 | UX mới N14 | Trước Sự kiện thật đầu tiên |"
  - "| Email "BTC đã hủy Đơn" dùng link có mã truy cập | FR-3 | UX mới N11, AD-39 | Trước Sự kiện thật đầu tiên |"

### M6 (medium). Mốc của báo cáo Sự kiện không cần đăng nhập muộn hơn mốc của Epic 7
- **Vị trí:** `epics.md:495`.
- **Trích:** "| Báo cáo Sự kiện không cần đăng nhập, giới hạn IP | FR-35 | `sprint-status.yaml` E7-3 | Trước khi bán Vé có phí thật |"
- **PRD:** §4.9 coi báo cáo, khóa và hủy là "lớp kiểm soát chính chống Sự kiện lừa đảo"; §11.4 định nghĩa Sự kiện thật đầu tiên là "có phí hay miễn phí". Tiêu đề Epic 7 ghi "bắt buộc trước Sự kiện thật đầu tiên". Theo mốc hiện tại, một Sự kiện thật miễn phí có thể chạy khi Người mua chưa báo cáo được.
- **Sửa đề xuất:** đổi mốc thành "Trước Sự kiện thật đầu tiên", và sửa cùng mốc ở E7-3 trong `sprint-status.yaml`. Nếu cố ý giữ mốc cũ thì ghi lý do.

### M7 (medium). Story 9.1 là đặc tả duy nhất của việc hạ tầng nhưng còn dùng key theo từng BTC
- **Vị trí:** `epics.md:2518`; `epics.md:498` ("PRD §11.4 (Epic 9 đóng)").
- **Trích (2518):** "mỗi nơi một `TINGEE_BASE_URL` và một bộ `TINGEE_CREDENTIAL_KEYS` riêng; credential Tingee là của từng BTC".
- **PRD:** NFR-6 "Key Master Merchant chỉ nằm trong cấu hình bí mật của máy chủ"; FR-5 "BTC… không nhập key". §11.4 vẫn đòi phần việc này trước Sự kiện thật đầu tiên. Người nhận việc sẽ đọc Story 9.1 và cấu hình sai biến.
- **Sửa đề xuất, thêm ghi chú dưới tiêu đề Epic 9:** "> **Ghi chú 26/12/2026:** Epic đóng, nhưng phần việc vẫn bắt buộc trước Sự kiện thật đầu tiên (PRD §11.4). Khi dùng lại AC dưới đây: key Tingee là key Master (`TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`, AD-9), không phải credential từng BTC."

## B. Mâu thuẫn trong tài liệu

### M8 (medium). UX mới coi câu báo thiếu mã truy cập là chưa chốt, trong khi PRD đã chốt
- **Vị trí:** UX mới dòng 329, 457, 554 (N11). `epics.md:3708` (Story 12.5, đã `done`) ghi cùng câu, "câu giữ (N11)".
- **Trích (329):** ""Mở đơn bằng link trong email xác nhận" + "Link trong email Tickee gửi cho bạn khi đặt vé có mã riêng để mở đơn này."" **Trích (554):** "Câu hiện khi không có mã vẫn chờ quyết."
- **PRD FR-3:** "Thiếu mã hoặc sai mã thì báo "Không tìm thấy Đơn này", không cho biết Đơn có tồn tại hay không." FR-23: "Email Vé không có link nào", nên câu hiện tại hứa một link không có.
- **Code:** thiếu mã hiện câu cũ (`order-entry.tsx:34`); sai mã đã hiện "Không tìm thấy Đơn này." (`order-view.tsx:295`), nhưng dòng mô tả vẫn nhắc "link trong email xác nhận".
- **Sửa đề xuất:**
  - N11: "Đã chốt (PRD FR-3): thiếu mã hay sai mã đều hiện "Không tìm thấy Đơn này." Câu của code chưa theo, xem § Hành vi đích."
  - § Hành vi đích: "| Thiếu hoặc sai mã truy cập (FR-3) | Trang Đơn | Một `empty-state` chung "Không tìm thấy Đơn này."; không nhắc email xác nhận | Chưa có việc nhận |"
  - Dòng 329 và 457 trỏ về hàng đó.

### M9 (medium). Các dòng tóm tắt AD mâu thuẫn nhau và với Epic 10, 11
- **Vị trí:** `epics.md:126` (AD-25), `146` (AD-15), `159` (AD-27).
- **Trích:** (126) "`deleteAccount`, `acceptCheckerInvite`"; (146) "`CANCELLED`, `VOIDED`, `OTHER_EVENT`, `EXPIRED`, `CHECKER_REVOKED`, `EVENT_ENDED`"; (159) "Vé `valid` → `cancelled` (`event_cancelled` | `voided`)".
- **Mâu thuẫn với:** `epics.md:151` "bỏ `checker_invites`"; `epics.md:160` "không có trạng thái `voided`"; ghi chú Epic 5 "`CHECKER_REVOKED` thành `EVENT_ACCESS_REVOKED`". PRD FR-26 bỏ link soát vé chung; FR-35 thay vô hiệu Vé bằng hủy Sự kiện đang bị khóa.
- **Code:** `packages/contracts/src/checkin.ts` không còn `VOIDED`; `ticketing/schema.ts:12` ghi "Story 7.5 bỏ `voided`". Ngoài phạm vi review: `ARCHITECTURE-SPINE.md:259` và `:398` cũng còn `VOIDED`, `voided`, trái với AD-28 ở dòng 404.
- **Sửa đề xuất:**
  - 126: bỏ `acceptCheckerInvite`, thêm `createMemberAccount`, `deleteMemberAccount`.
  - 146: "…các lý do `BAD_SIGNATURE`, `CANCELLED`, `OTHER_EVENT`, `EVENT_ENDED`. Người bị thu hồi quyền nhận `403 EVENT_ACCESS_REVOKED`."
  - 159: "Vé `valid` → `cancelled` (`event_cancelled`)."

### M10 (medium). Dòng 190 hứa mọi UX-DR bị thay đều có ghi chú, nhưng nhiều mục không có
- **Vị trí:** `epics.md:190` và các dòng UX-DR dưới đây.
- **Trích (190):** "mục nào đã bị thay thì có ghi chú ở cuối dòng."
- **Các mục thiếu ghi chú:**
  - UX-DR39 (244): "link mời CTV chung ("Sao chép link", tạo link mới)". PRD FR-26 đã thay. Dòng 441 có ghi đã gỡ, nhưng ở chính mục này thì không.
  - UX-DR9 (205): "`google-signin-button`". PRD FR-1 không có đăng nhập bằng Google.
  - UX-DR8 (204): "Thứ tự ưu tiên 11 mức", gồm các mức Closed Beta và Token (FR-37, FR-34).
  - UX-DR7 (203): "Key không còn dùng được → danger" (FR-5).
  - UX-DR20 (219): "Mở Chi tiết Vé thì giữ màn hình không tối" (FR-22: Trang Đơn hiện Mã QR vé một lần).
  - UX-DR34 (239): "ẩn với Admin"; danh sách tab Sự kiện thiếu "Thành viên" (FR-4).
- **Sửa đề xuất:** thêm vào cuối từng dòng, ví dụ UX-DR39: "*(Đã thay một phần: không còn link mời CTV; CTV là Tài khoản Thành viên được gán, FR-26, Epic 11.)*". Cách khác, gọn hơn: sửa dòng 190 thành "mục bị thay có ghi chú cuối dòng hoặc nằm trong danh sách "Đã gỡ về hành vi" (dòng 441)", rồi bổ sung UX-DR7, 8, 9, 20, 34 vào danh sách đó.

### M11 (medium). Story 7.6: email Vé "thấy cách gửi yêu cầu" nhưng không nói là không được có link
- **Vị trí:** `epics.md:2363-2421`, AC đầu ("màn đồng ý (`/dong-y`), trang chính sách dữ liệu và chân email Vé"); UX mới dòng 104 cũng gộp chân email Vé với hai trang web.
- **PRD FR-23:** "Email Vé không có link nào."
- **Rủi ro:** người làm story dễ đặt link tới trang chính sách hoặc `mailto:` ở chân email.
- **Sửa đề xuất, thêm vào AC:** "**And** ở chân email Vé, cách gửi yêu cầu chỉ là chữ (tên kênh, địa chỉ hoặc số điện thoại), không có link nào, kể cả `mailto:` (FR-23)". Dòng 104 của UX mới thêm: "Chân email Vé chỉ là chữ, không link (FR-23)."

### M12 (medium). Story 7.6: phần giữ lại email và SĐT mâu thuẫn với PRD và với AC khác của chính story
- **Vị trí:** `epics.md:2363-2421`. AC về Đơn `review` hoặc chưa `refunded`: "email và SĐT trên các Đơn đó được giữ lại (không ẩn danh)". AC của job ẩn danh: "người đó không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra".
- **PRD FR-38:** "người đó không còn xuất hiện trong dữ liệu Người mua của các Sự kiện sắp diễn ra", không nêu ngoại lệ. PRD chỉ cho giữ "Dữ liệu giao dịch mà pháp luật bắt buộc lưu", và lý do "để BTC còn liên hệ hoàn tiền" chưa được PRD hay pháp chế xác nhận.
- **Sửa đề xuất:** Mason chốt một trong hai cách:
  - Giữ ngoại lệ: bổ sung vào PRD FR-38, và sửa AC của job thành "…trừ các Đơn còn chờ hoàn tiền hoặc Cần xử lý, nơi email và SĐT giữ tới khi mục đóng (FR-38)".
  - Bỏ ngoại lệ: từ chối xóa tới khi các Đơn đó đóng, như với Đơn `pending`.

## C. Story đã `done`, hành vi đã bị thay, chưa có ghi chú

`epics.md:28` viết: "Story nào có hành vi đã bị thay thì mang ghi chú ngay dưới tiêu đề." Các story dưới đây chưa có, hoặc ghi chú hiện có thiếu phần quan trọng. Câu đề xuất là ghi chú thêm dưới tiêu đề; AC giữ nguyên.

### M13 (medium). Story 2.1, tạo BTC
- **Vị trí:** `epics.md:733`; trích (742) "tôi nhập tên BTC (và kênh liên hệ BTC) rồi bấm "Tạo BTC"", (761) "cuối BTC switcher có mục "Tạo BTC mới"".
- **PRD FR-1, FR-2:** BTC được tạo cùng lúc đăng ký; "Một Tài khoản Tickee đăng ký là Owner của một BTC". PR #134 đã gỡ màn tạo BTC và `POST /v1/orgs`.
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: BTC được tạo lúc đăng ký, không còn màn "Tạo BTC" và "Tạo BTC mới". Vai Admin bỏ ở Epic 10. PRD FR-1, FR-2."

### M14 (medium). Stories 2.8, 2.10, 2.11, điều kiện Closed Beta
- **Vị trí:** `epics.md:996` "(Closed Beta, tài khoản nhận tiền)"; `1039` "Closed Beta đã duyệt"; `1062-1063` "Closed Beta bị thu hồi làm Hạng vé có phí "Tạm ngừng bán"" (FR-37). Chỉ có ghi chú chung ở cấp epic (729).
- **PRD:** FR-37 đã bỏ; FR-5 chỉ đòi có tài khoản nhận tiền.
- **Đề xuất (cả ba):** "> **Ghi chú 26/12/2026:** Điều kiện Closed Beta đã gỡ 01/12/2026, PR #132 (FR-37). Vé có phí chỉ cần tài khoản nhận tiền; tạm ngừng bán theo FR-15."

### M15 (medium). Story 2.9, form mua vé
- **Vị trí:** `epics.md:1018`; trích "Tên, SĐT (chỉ hỏi nếu tài khoản người mua chưa có), email (tự điền từ tài khoản, không sửa được)".
- **PRD FR-9:** "Họ tên, SĐT, Email, Giới tính (Nam, Nữ, Khác), Tuổi", luôn có và bắt buộc, Người mua tự điền.
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay 01/12/2026, PR #132: năm trường mặc định bắt buộc (Họ tên, SĐT, Email, Giới tính, Tuổi), Người mua tự điền. PRD FR-9. Bản xem trước trong wizard chưa theo."

### M16 (medium). Story 3.2, Checkout
- **Vị trí:** `epics.md:1222` "email tự điền từ tài khoản; SĐT tự điền nếu tài khoản đã có"; `1238` "giới hạn tốc độ tạo Đơn theo user và IP".
- **PRD FR-3, FR-9:** không có tài khoản Người mua; giới hạn "theo email và theo IP".
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: Người mua tự điền mọi trường; "người mua" trong các giới hạn dưới đây là email trong form. PRD FR-3, spine AD-39. Quy tắc Giữ chỗ giữ nguyên."

### M17 (medium). Story 3.6, IPN biên
- **Vị trí:** `epics.md:1382`, `1383`, `1421-1426`, `1433`; trích (1422) "mọi IPN đã qua chữ ký đều xác định được BTC theo `ipnKey`, nên `review_item` luôn có `organization_id`".
- **PRD FR-19:** một địa chỉ IPN chung, BTC xác định theo mã Merchant con. Mã lạ thì "không vào hàng "Cần xử lý" của BTC nào; đội vận hành được cảnh báo". Khẳng định ở dòng 1422 không còn đúng.
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: đọc "BTC sở hữu `ipnKey`" là "BTC có mã Merchant con trong IPN". Mã Merchant con lạ thì không tạo `review_item`, chỉ cảnh báo vận hành. PRD FR-19, spine AD-7."

### M18 (medium). Story 3.7, Trang Đơn
- **Vị trí:** `epics.md:1450` "`GET /v1/me/orders/:code`"; `1454` "kiểm tra Vé của tôi hoặc email"; `1462` "vé vẫn được gửi qua email và Vé của tôi".
- **PRD:** FR-3 Trang Đơn mở bằng mã truy cập; FR-22 "bỏ trang "Vé của tôi"", Mã QR vé hiện đúng một lần.
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay một phần 01/12/2026, PR #132: Trang Đơn đọc `GET /v1/orders/:code?k=…`, không cần đăng nhập; không còn "Vé của tôi"; Mã QR vé hiện một lần. PRD FR-3, FR-22, spine AD-39."

### M19 (medium). Story 4.1, Đối soát bù
- **Vị trí:** `epics.md:1593` "gọi Tingee bằng credential chụp trong `orders.payout_account_id`"; `1606-1609` "BTC đã thu hồi key cũ trên Tingee".
- **PRD:** FR-5 BTC không nhập key; FR-20 "Tingee chưa công bố API tra trạng thái theo mã Đơn", nên story chưa chạy được trên môi trường thật.
- **Đề xuất:** "> **Ghi chú 26/12/2026:** Đã thay một phần 04/12/2026, PR #134: gọi Tingee bằng key Master Merchant, không còn key từng BTC; hai AC về key cũ hết đối tượng. Chưa chạy được trên môi trường thật vì Tingee chưa có API tra trạng thái. PRD FR-20, R-3."

### M20 (medium). Epic 5 và Stories 5.1, 5.2, 5.6, link mời CTV
- **Vị trí:** `epics.md:535` và `1851` "CTV nhận link mời"; `1853`, `1881`, `2005`. Ghi chú hiện có (vd. 1855) chỉ nói đổi tên bảng và quyền của Epic 10. Trong Epic List, Epic 5 cũng không có ghi chú 26/12 như Epic 1–4.
- **PRD FR-26:** gán Tài khoản Thành viên có sẵn, "thay link soát vé chung"; FR-2: Owner tạo tài khoản.
- **Đề xuất:**
  - 535 và 1851 thêm "*(từ Epic 11: CTV là Tài khoản Thành viên do Owner tạo và gán, không còn link mời)*".
  - 5.1 và 5.2: "> **Thay bởi Epic 11 (09/12/2026):** link mời CTV và bước nhận lời mời đã gỡ. PRD FR-2, FR-26."
  - 5.6: "> **Epic 11 (09/12/2026):** thu hồi và khôi phục áp cho Tài khoản Thành viên; không còn link cũ để vào lại."

### M21 (medium). Stories 6.4, 6.5, 6.6, người kết nối Google Sheets
- **Vị trí:** `epics.md:2137`, `2161`, `2187` "As a Owner hoặc Admin"; `2202` "Owner hoặc Admin mở dashboard". Epic 6 không có ghi chú nào.
- **PRD FR-32:** "chỉ Owner kết nối"; mất quyền thì "báo cho Owner"; "Chuyển quyền Owner thì kết nối do Owner cũ cấp được coi là mất quyền."
- **Đề xuất, dưới tiêu đề Epic 6:** "> **Ghi chú 26/12/2026:** Không còn vai Admin (Epic 10). Google Sheets chỉ Owner kết nối và nhận báo mất quyền (09/12/2026, Epic 11). PRD FR-32."

### M22 (medium). Story 7.4, khu Quản trị Tingee
- **Vị trí:** `epics.md:2305`; trích "`/admin` (desktop, shadcn mặc định, yêu cầu step-up TOTP)".
- **PRD FR-4:** "đăng nhập bằng mật khẩu và chỉ truy cập được từ dải IP cho phép. Không yêu cầu SSO hay 2FA (R-17)."
- **Đề xuất:** "> **Ghi chú 26/12/2026:** TOTP đã gỡ 01/12/2026, PR #132. `/admin` dùng mật khẩu và giới hạn dải IP. PRD FR-4, R-17."

### M23 (medium). UX mới J3 vẫn coi việc đưa Vé cho người đi cùng là chưa có cách
- **Vị trí:** UX mới dòng 446 "Tickee không còn cách chuyển Vé cho bạn đánh đôi (J3)"; dòng 564 "Bạn đánh đôi có Vé ở cổng bằng cách nào? Cần người dùng kể; spine không tự đặt bước."
- **PRD FR-22:** "Người mua chia sẻ Vé bằng cách gửi ảnh Mã QR của từng Vé cho người đi cùng"; UJ-1 cũng mô tả bước này.
- **Sửa đề xuất:**
  - 446: "Minh gửi ảnh Mã QR vé thứ hai cho bạn đánh đôi; Tickee không có chuyển nhượng Vé (FR-22)."
  - J3: "Đã chốt (PRD FR-22, UJ-1): gửi ảnh Mã QR của từng Vé."

## D. Phát hiện mức low

- **L1.** `epics.md:188`: "màn đăng ký TOTP và step-up TOTP" không có ghi chú. PRD FR-1, FR-4 không có 2FA. Thêm "*(2FA đã gỡ 01/12/2026)*".
- **L2.** `epics.md:562`: Epic 10 có dòng thứ hai "**UX-DR chính:** không có", trái với dòng 561. Lỗi có từ trước đợt đồng bộ; dòng này có vẻ thuộc Epic 9. Chuyển lên Epic 9.
- **L3.** `epics.md:478`: hàng FR-32 chỉ ghi "E6", trong khi Epic 11 (566) cũng nhận FR-32. Sửa thành "E6, E11 | Google Sheets; chỉ Owner kết nối (E11)".
- **L4.** `epics.md:507-508`: "E9… làm sau E5–E8" dù E9 đã đóng và E8 đã bỏ; "Story 7.6 (backlog)… làm trước story Quản trị của E12" dù E12 xong 22/12/2026 (#144). Sửa: E9 đóng, xem Việc còn mở; 7.6 dựng thẳng theo "Mực & Chanh".
- **L5.** `epics.md:532`: "UX-DR40 (Token, Closed Beta bị thu hồi)" không có ghi chú hết hiệu lực (FR-34, FR-37).
- **L6.** Ngày của PR #134 không thống nhất: "03/12/2026, PR #134" (447, 658, 699) và "04/12/2026, PR #134" (894, 1115, 1294, 1335). `git log`: PR merge 04/12/2026; PRD dùng 03/12 làm ngày đổi quy định. Ghi "quyết định 03/12/2026, PR #134 ngày 04/12/2026" ở ba dòng đầu.
- **L7.** `epics.md:498`: dòng hạ tầng không nêu staging và production, việc chốt nhà cung cấp theo NĐ 53/2022, và NFR-10. PRD §11.4 nêu hai việc đầu.
- **L8.** `epics.md:32`, `35`, `77` (FR-1, FR-4, FR-26): thiếu luật mật khẩu 8–128 ký tự, sai mật khẩu xác nhận 5 lần khóa 15 phút, đặt lại mật khẩu cho Owner không có email, quyền Soát vé hết khi Sự kiện bị hủy, và Quản lý CTV không đổi được tập quyền của ai. Dòng 28 đã nói PRD thắng.
- **L9.** `epics.md:71`, `86`, `107` (FR-23, FR-32, NFR-8): thiếu lời dặn đừng chuyển tiếp email Vé (code đã có), thiếu "chuyển quyền Owner thì kết nối Sheets coi như mất quyền", và đồng ý của Tài khoản Thành viên theo §8.
- **L10.** `epics.md:1769` (4.6, "`ipnKey` lạ (404)") và Story 4.7 (`TINGEE_CREDENTIAL_KEYS`): theo mô hình key riêng, chưa có ghi chú. Dọn ở Task 10.
- **L11.** `epics.md:2235`, `2243` (7.1): "Vé của tôi", "link mời CTV" không còn. Thêm ghi chú PRD FR-22, FR-26.
- **L12.** `epics.md:2817`, `2826` (10.5): câu cho Owner mới và danh sách thông báo còn "Token", "đổi key". PRD FR-34, FR-5. Thêm vào ghi chú sẵn có của story.
- **L13.** "Owner hoặc Admin" còn ở nhiều story `done` ngoài các story đã nêu (Epic 2–7). Thêm một câu vào dòng 28: "Trong AC cũ, "Admin" của BTC đọc theo ma trận quyền PRD FR-4."
- **L14.** Story 7.6: SĐT, email, địa chỉ liên hệ trên `organizations` của Owner cũ không có trong danh sách cột xử lý. Nói rõ là đổi khi chuyển quyền hay ẩn danh.
- **L15.** Story 7.6: chặn xóa khi còn Đơn `pending` có nguồn là AD-24, không có trong PRD FR-38. Giữ được, nhưng nên bổ sung vào PRD.
- **L16.** UX mới dòng 85: "Tạo tài khoản, đặt lại mật khẩu, mở khóa: không hỏi mật khẩu Owner" thiếu hai thao tác gán và sửa quyền (PRD FR-1).
- **L17.** UX mới dòng 87: "dòng giới thiệu Tickee trên Trang Đơn", trong khi PRD FR-36 nói trang mua Vé và email Vé. Sửa cho khớp.
- **L18.** UX mới dòng 87, 140: đăng nhập Quản trị Tingee thiếu "chỉ từ dải IP cho phép" (PRD FR-4).
- **L19.** UX mới dòng 572 (Q12): "chờ Task 10… dọn", trong khi dòng 101 ghi "Task 7, 9, 10". Dùng một câu.
- **L20.** UX cũ dòng 26: "Phần đăng nhập của Người mua… để cho một lượt riêng" đã lỗi thời; lượt đó đã xong ở UX mới (dòng 86). Thêm "*(đã đồng bộ 15/12/2026 ở bộ mới)*".

## E. Đã kiểm và khớp

- Số FR ở `epics.md:486` đúng: 38 trừ 4 còn 34; 33 có epic nhận, FR-6 chờ.
- Sáu việc "Trước Sự kiện thật đầu tiên" của PRD §11.4 đều có dòng trong bảng (496-498), trừ phần chi tiết ở L7.
- Task 7, 9, 10, 11, E7-3, E4-6 mà bảng dẫn tới đều có thật và còn mở.
- PR #132 (01/12/2026) đúng là đã xóa trang Token của web; phần API vẫn còn, khớp ghi chú ở `epics.md:1726`.
- Khối "Đã được thay" của UX cũ dẫn đúng: banner bậc 3 và 6 (Closed Beta), bậc 4 và 9 (Token), Open Questions #10 (báo cáo Sự kiện).
- Story 7.7 và Epic 8 có đánh dấu đóng hoặc bỏ đúng với PRD.
