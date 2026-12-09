---
title: 'Review EXPERIENCE.md / DESIGN.md — Tài khoản Thành viên (09/12/2026)'
date: '2026-12-09'
reviewer: 'Reviewer độc lập (chỉ đọc)'
target:
  - EXPERIENCE.md (bản chưa commit, updated 2026-12-09)
  - DESIGN.md dòng 682
reconciled_against:
  - ../../sprint-change-proposal-2026-12-09-tai-khoan-thanh-vien-do-btc-tao.md §3 (M1–M12), §4.4
  - ../../prds/prd-tickee-2026-10-27/prd.md FR-1, FR-2, FR-4, FR-26, FR-32 (bản chưa commit; PRD thắng proposal)
  - ../../architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md AD-19, AD-26, AD-30
out_of_scope: 'Đăng nhập Người mua, Vé của tôi (Flow 1, Checkout), Closed Beta, Master Merchant'
---

# Review: Tài khoản Thành viên trong EXPERIENCE.md

**Kết luận:** Bản cập nhật đã thay đúng phần lớn mô hình cũ (không còn lời mời, link soát vé chung, "Rời Sự kiện", 2FA, Admin). Nhưng còn ba lỗ hổng lớn: luồng tạo, đặt lại mật khẩu và xác nhận lại đang xếp `Dialog` chồng `Dialog`, điều mà chính spine cấm; quyền hết hạn từng phần trong 30 ngày ân hạn chưa có bề mặt nào; và tạo tài khoản theo kiểu idempotent có thể làm mất mật khẩu ở dialog kết quả. Hai hàng mới (`member-accounts`, `member-account-form`) còn nằm ngoài bảng vì một dòng trống. Nên sửa trước khi Story 11.2 bắt đầu.

Số dòng theo EXPERIENCE.md hiện tại (616 dòng) và DESIGN.md hiện tại.

Mức độ: **cao** = dev sẽ dựng sai hoặc phải tự đoán ở luồng chính; **trung bình** = thiếu trạng thái, copy lệch hoặc thiếu a11y mà dev sẽ gặp; **thấp** = chỉnh câu chữ, dọn dẹp.

---

## A. Yêu cầu hoặc quyết định chưa có bề mặt / trạng thái

### 1. [Cao] Quyền hết hạn từng phần trong ân hạn 30 ngày chưa có bề mặt nào — dòng 68, 88, 94, 213, 214, 350, 355–356

PRD FR-4 và AD-26 quy định: `checkin.*` hết ở `accessEndsAt`, các quyền khác hết ở `accessEndsAt` + 30 ngày. Context chỉ chứa quyền còn hạn; route cần quyền đã hết trả `403 EVENT_ACCESS_EXPIRED`; gán, khôi phục hay thêm quyền đã hết trả `409 EVENT_ACCESS_WINDOW_CLOSED` kèm `details.permission`. Trong ân hạn, chỉ Owner sửa được giờ của Sự kiện đã quá `effective_end_at`. Spine mới chỉ có một badge "Hết quyền" (dòng 350), nên còn thiếu:

- Một Thành viên "Quản lý Sự kiện" sau mốc kết thúc mất "Quét vé" và quyền gán soát vé, nhưng vẫn còn Tổng quan và Đơn. Spine chưa nói mục nào biến mất, hay người đó có được báo không.
- Chưa có trạng thái giữa phiên cho `EVENT_ACCESS_EXPIRED`. Dòng 355 chỉ nói về thu hồi, dòng 356 về sửa quyền.
- `checkin-progress` (dòng 213) vẫn hiện ô chọn và nút "Gán soát vé" sau khi Sự kiện kết thúc, nên chắc chắn dính 409.
- Trong ân hạn, Thành viên có Sửa Sự kiện thấy ô giờ kết thúc nhưng không sửa được, và spine chưa nói vì sao.
- Owner không thấy quyền của từng người hết vào ngày nào.

**Đề xuất thêm vào bảng Dashboard BTC (sau dòng 350):**

> | Trong ân hạn sau Sự kiện | Mọi trang của Sự kiện (Thành viên) | Mục và tab cần quyền đã hết bị ẩn theo luật dòng 94 (sau mốc kết thúc: "Quét vé", ô gán ở `checkin-progress`). `status-banner` neutral, đóng được: "Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới {ngày giờ}." |
> | Hết hạn quyền giữa phiên (`EVENT_ACCESS_EXPIRED`) | Mọi trang của Sự kiện đó | Như "Bị thu hồi khỏi Sự kiện giữa phiên", với copy "Quyền của bạn ở Sự kiện {tên} đã hết hạn." Nếu vẫn còn quyền khác: tải lại điều hướng như dòng 356, không hiện `Dialog`. |
> | Gán sau mốc kết thúc | `checkin-progress`, tab Thành viên | Ô chọn và "Gán soát vé" ẩn; thay bằng dòng "Sự kiện đã kết thúc — không gán thêm người soát vé." Ở tab Thành viên, radio "Soát vé" và checkbox Soát vé, Quản lý CTV tắt kèm cùng lý do. Sau ân hạn, cả form gán ẩn: "Đã quá thời hạn cấp quyền cho Sự kiện này." |
> | Sửa giờ trong ân hạn | Sửa Sự kiện (Thành viên) | Ô giờ bắt đầu và kết thúc chỉ đọc, kèm "Sự kiện đã kết thúc. Chỉ Owner đổi được giờ." |

Thêm vào `event-members` (dòng 214): "Mỗi dòng hiện 'Còn quyền tới {ngày}' (chữ phụ) khi Sự kiện đã kết thúc; badge 'Hết quyền' khi mọi quyền đã hết."

### 2. [Trung bình] Trang đích khi được giao nhiều Sự kiện, và màn chọn Sự kiện của CTV, chưa được định nghĩa — dòng 88, 90, 101, 105, 207

Dòng 88 nói "danh sách 'Sự kiện được giao'". Dòng 101 nói CTV "chọn Sự kiện khi được giao nhiều Sự kiện". Dòng 207 nói "nếu nhiều Sự kiện đang diễn ra → chọn Sự kiện trước". Đây là ba cách nói khác nhau, và không cách nào nói mỗi mục hiện gì, sắp xếp ra sao, hay chọn xong thì đi đâu. Với người chỉ Soát vé, dòng 105 nói họ "không thấy bất kỳ bề mặt nào khác". Vậy danh sách này có phải dashboard "Sự kiện" (dòng 72) không? Màn quét cũng không có lối đổi Sự kiện hay đăng xuất.

**Thay dòng 88 bằng:**

> **Trang đích sau đăng nhập** của Tài khoản Thành viên, theo `GET /v1/me/memberships` (chỉ Sự kiện còn quyền):
> - **Không có Sự kiện nào:** `empty-state` "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn." + "Đăng xuất".
> - **Một Sự kiện:** vào thẳng tab đầu tiên có quyền, theo thứ tự Tổng quan → Đơn → Hạng vé → Form mua → Check-in → Cài đặt. Nếu chỉ còn quyền Soát vé, vào thẳng Màn quét.
> - **Nhiều Sự kiện:** màn "Sự kiện được giao", là danh sách `event-card` gồm tên, ngày giờ và tóm tắt quyền ("Soát vé" / "Quản lý Sự kiện" / "Tùy chọn"). Sự kiện đang diễn ra xếp đầu, rồi sắp diễn ra, rồi đã kết thúc (còn ân hạn). Chạm vào một Sự kiện chỉ có Soát vé thì mở Màn quét, Sự kiện khác thì mở tab đầu tiên có quyền. Người chỉ có Soát vé thấy đúng màn này, không có sidebar hay `bottom-tab-bar`.
> - Màn quét có menu tài khoản tối giản: tên Sự kiện (chạm để về "Sự kiện được giao" khi có nhiều hơn một), tên đăng nhập, "Đăng xuất".

Ở dòng 101, sửa "chọn Sự kiện khi được giao nhiều Sự kiện" thành "màn 'Sự kiện được giao' (dòng 88) khi được giao nhiều Sự kiện".

### 3. [Cao] Tạo tài khoản idempotent: lần thử lại không trả mật khẩu — dòng 217

AD-30: "gửi lại cùng khóa trả tài khoản đã tạo, không trả mật khẩu". Nếu response đầu bị mất (mạng chập ở bãi giữ xe, tab ngủ), lần thử lại thành công nhưng không có mật khẩu, và dialog kết quả "Mật khẩu chỉ hiện một lần" không có gì để hiện. Spine chưa có trạng thái lỗi mạng hay thử lại cho form này.

**Thêm vào `member-account-form`:**

> Gửi lỗi mạng: lỗi tại nút "Chưa tạo được tài khoản. Kiểm tra kết nối rồi thử lại." + "Thử lại"; form giữ nguyên dữ liệu, kể cả mật khẩu. Thử lại dùng cùng `Idempotency-Key` nên không tạo tài khoản thứ hai (AD-31). Dialog kết quả luôn hiện mật khẩu **lấy từ form trên máy Owner**, không từ response, nên lần thử lại vẫn hiện đúng mật khẩu. Nếu Owner tải lại trang trước khi thấy kết quả, tài khoản vẫn có trong danh sách; Owner dùng "Đặt lại mật khẩu" để có mật khẩu mới.

Thêm hàng State Patterns:

> | Tạo trùng sau khi mất kết nối | `member-account-form` | Máy chủ trả tài khoản đã tạo → dialog kết quả như bình thường (mật khẩu từ form), toast "Đã tạo {tên đăng nhập}." |

### 4. [Trung bình] Copy "tên đã dùng" gây hiểu lầm với tên của tài khoản đã xóa; thiếu trạng thái tiền tố bị khóa và giới hạn tần suất — dòng 344–345, 217

- AD-19: `users.username` unique tính cả dòng đã xóa. Với tên đã xóa, "Tên này đã có trong BTC." làm Owner đi tìm một tài khoản không còn trong danh sách.
- `409 USERNAME_PREFIX_LOCKED` (một tab khác vừa tạo tài khoản đầu tiên với tiền tố khác) chưa có trạng thái.
- M12 và AD-30 có giới hạn tần suất tạo theo Owner, nhưng chưa có copy.
- `409 MEMBER_ACCOUNT_LIMIT` có thể về ngay trong form, khi tài khoản thứ 200 vừa được tạo ở tab khác.
- Luật độ dài (tiền tố 3–16 ký tự, bắt đầu bằng chữ cái; phần tên 2–32 ký tự) chưa có trong form. Owner chỉ biết khi gặp lỗi.

**Thay dòng 345:**

> | Tên đăng nhập đã dùng | `member-account-form` | Lỗi tại ô tên: "Tên đăng nhập này đã được dùng, kể cả bởi tài khoản đã xóa. Chọn tên khác." Lỗi tại ô tiền tố: "Tiền tố này đã được BTC khác dùng. Chọn tiền tố khác." Giữ dữ liệu đã nhập. |
> | Tiền tố vừa được chốt ở nơi khác | `member-account-form` | `USERNAME_PREFIX_LOCKED`: ô tiền tố đổi thành phần cố định "{tiền tố}." và hiện "BTC đã chốt tiền tố {tiền tố}. Kiểm tra lại tên đăng nhập." Giữ phần tên. |
> | Tạo quá nhanh | `member-account-form` | "Bạn vừa tạo nhiều tài khoản. Thử lại sau {n} phút." Giữ dữ liệu. |
> | Đủ 200 khi đang mở form | `member-account-form` | Lỗi chung trong form với cùng copy dòng 344; nút "Tạo" tắt. |

Trong `member-account-form`, thêm chữ hướng dẫn luôn hiện (gắn `aria-describedby`): tiền tố "3–16 ký tự, bắt đầu bằng chữ cái"; phần tên "2–32 ký tự: chữ thường không dấu, số, - hoặc _". Từ lần tạo thứ hai, tiền tố hiện thành phần cố định "clbabc." ở trước ô phần tên. Thêm một dòng ở đầu trang Thành viên: "Tiền tố tên đăng nhập: clbabc (không đổi được)".

Thêm luật nhập: chữ có dấu tự bỏ dấu ("Lân" → "lan"); khoảng trắng và ký tự khác báo lỗi tại ô, không tự thay. Ở dòng 217, thay "gõ chữ hoa tự chuyển thường" bằng "chữ hoa và chữ có dấu được chuẩn hóa khi rời ô; bản xem trước tên đăng nhập luôn hiện kết quả sau khi chuẩn hóa". Chuẩn hóa khi rời ô, không theo từng phím, để trình đọc màn hình không đọc lại một giá trị vừa bị đổi.

### 5. [Trung bình] Copy tạm khóa đăng nhập sai với khóa theo IP; "khóa" được dùng cho ba khái niệm — dòng 268, 349, 357, 406, 541

AD-19: Owner gỡ được khóa theo tài khoản, **không gỡ được khóa theo IP** (100 lượt sai cho nhánh username). Khi cả đội CTV ở cùng Wi-Fi chạm ngưỡng IP, câu "Hoặc nhờ BTC gỡ khóa." (dòng 268) hứa một việc Owner không làm được. Dòng 268 cũng chưa nói cách nhận ra "Tài khoản Thành viên" mà không lộ tài khoản có tồn tại hay không.

Copy đang lệch nhau:
- Nhãn thao tác "Gỡ tạm khóa" (dòng 216, 349);
- Toast "Đã gỡ khóa." (dòng 349);
- "nhờ BTC gỡ khóa" (dòng 268);
- "Tài khoản đã bị khóa" (dòng 357, 406, cho vô hiệu hóa) trùng chữ với "Bị khóa" của Sự kiện/BTC (dòng 237, 263, 359).

**Thay dòng 268:**

> | Đăng nhập: tạm khóa | Đăng nhập | "Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau {n} phút." Khi ô định danh có dạng tên đăng nhập (có dấu chấm, không có @), thêm: "Tài khoản do BTC cấp: BTC có thể gỡ tạm khóa cho bạn." Câu này dựa vào dạng đã nhập, không phụ thuộc tài khoản có tồn tại hay không. Khi khóa theo mạng (IP), chỉ hiện câu đầu. `[ASSUMPTION: API cần phân biệt khóa theo IP với khóa theo tài khoản; nếu không phân biệt, bỏ câu thứ hai]` |

**Dòng 349:** đổi toast thành "Đã gỡ tạm khóa. {tên} đăng nhập lại được ngay."

**Bảng thuật ngữ** (thêm vào Voice and Tone › Với BTC):

> | Nên | Không nên |
> |---|---|
> | "Khóa tài khoản" / "Đã khóa" (Owner vô hiệu hóa) | "Bị khóa" (dành cho Sự kiện/BTC do Quản trị Tingee khóa) |
> | "Tạm khóa đăng nhập" / "Gỡ tạm khóa" (sai mật khẩu nhiều lần) | "Gỡ khóa" (dễ lẫn với "Mở khóa") |

### 6. [Trung bình] Luồng "Quên mật khẩu" của Owner chưa có trạng thái nào; `otp-input` còn gắn với "Đăng nhập" — dòng 45, 168, 437

FR-1 và AD-19: Tài khoản Tickee có email nhận mã qua email, hiệu lực 5 phút, tối đa 5 lần sai. Tài khoản không có email phải nhờ Quản trị Tingee. Dòng 45 chỉ có link "mở đặt lại qua email". Spine không có màn nhập mã, mã hết hạn, sai 5 lần, hay nhánh không có email. Nếu một Thành viên gõ tên đăng nhập vào màn đặt lại, cũng chưa có phản hồi. Ở dòng 168, `otp-input` vẫn ghi "Dùng ở: Đăng nhập", dù đăng nhập không còn OTP.

**Dòng 168:** đổi "Đăng nhập" thành "Đặt lại mật khẩu (Tài khoản Tickee có email)".

**Thêm vào State Patterns › Trang Sự kiện & mua vé (hoặc một nhóm "Đăng nhập" riêng):**

> | Đặt lại mật khẩu | Quên mật khẩu | Một ô "SĐT hoặc email". Luôn trả lời "Nếu tài khoản có email, mã đã được gửi. Mã có hiệu lực 5 phút." (không lộ tồn tại) → `otp-input` + ô mật khẩu mới (theo luật FR-1). Sai 5 lần hoặc hết hạn: "Mã không còn dùng được. Gửi mã mới." Dòng phụ luôn hiện: "Tài khoản không có email: liên hệ Tingee. Tài khoản do BTC cấp: liên hệ BTC." Ô này không nhận tên đăng nhập; gõ dạng tên đăng nhập → lỗi tại ô "Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC." |

### 7. [Thấp] Xác nhận lại theo nhóm: thiếu email báo Owner; chưa nêu lý do Khóa, Xóa, Gỡ tạm khóa không cần xác nhận lại — dòng 369

FR-1 (dòng 157 PRD) và AD-26: Owner nhận email báo, gom theo cửa sổ 5 phút. Spine không nhắc, nên Owner sẽ bất ngờ khi nhận email. AD-30 viết "mọi thao tác cần `members.manage` và xác nhận lại theo AD-26", còn AD-26 chỉ liệt kê tạo, đặt lại mật khẩu, mở khóa, gán hoặc sửa quyền ngoài `scanner`. Spine theo AD-26, nên đúng, nhưng chưa ghi lý do.

**Thêm vào cuối ô "Cách thể hiện" ở dòng 369:**

> Nhóm này chỉ gồm các thao tác **mở thêm** quyền truy cập. Khóa, Xóa, Gỡ tạm khóa, Thu hồi và gán bộ Soát vé không hỏi mật khẩu. Sau mỗi đợt thao tác nhóm này, Owner nhận một email tóm tắt (gom trong 5 phút). Lần đầu mở trang Thành viên, có dòng phụ: "Tickee gửi email báo cho bạn mỗi khi có tài khoản được tạo, đặt lại mật khẩu hoặc mở khóa."

Ghi chú cho Architect: sửa câu ở AD-30 thành "cần xác nhận lại khi thao tác thuộc nhóm ở AD-26", để hai AD không lệch nhau.

### 8. [Thấp] Tài khoản Thành viên mở link chuyển quyền Owner: chưa có trạng thái — dòng 111, 352

AD-26: `member_account` luôn bị từ chối. Thiết bị dùng chung (laptop CLB) có thể đang đăng nhập bằng `clbabc.lan` khi Owner mới bấm link trong email.

**Thêm vào bảng "Người nhận quyền Owner":**

> | Mở link khi đang đăng nhập bằng tài khoản khác | Link chuyển quyền | Tài khoản Thành viên, hoặc Tài khoản Tickee khác email: "Link này dành cho tài khoản có email {email che một phần}. Đăng xuất rồi đăng nhập bằng tài khoản đó." + "Đăng xuất". Không lộ tên BTC. |

### 9. [Thấp] Thành viên không có email: spine chưa nói ở đâu — Foundation (dòng 33), dòng 166

M4, FR-2 và AD-26: Tài khoản Thành viên chỉ nhận thông báo trên dashboard. Hiện chỉ suy ra được điều này từ các dòng nói "Owner". **Thêm vào cuối dòng 33:** "Tài khoản Thành viên không có email: mọi cảnh báo về Sự kiện đến với họ qua `status-banner` và badge trên dashboard, theo quyền; email chỉ gửi Owner (FR-4)."

---

## B. Phần còn sót của mô hình cũ

### 10. [Trung bình] "Màn tạo BTC" cho Tài khoản Tickee đã có — dòng 376, 378, 230

PRD FR-2 mới: "Một Tài khoản Tickee **đăng ký** là Owner của một BTC". AD-26: "đăng ký chỉ tạo một BTC". Không còn đường "Tài khoản Tickee tạo BTC" như mô hình cũ. Dòng 376 ("Đã có Tài khoản Tickee, chưa có BTC → vào thẳng màn tạo BTC") và dòng 378 ("Lỗi tạo tài khoản / tạo BTC | Đăng nhập, tạo BTC") là phần sót. Dòng 230 cũng chưa nói một Tài khoản Thành viên đang đăng nhập thấy gì ở Landing. Bấm "Đăng ký Closed Beta" khi đó sẽ dính `403 FORBIDDEN_ROLE`.

**Thay dòng 376:**

> | Đã đăng nhập (Owner không còn BTC nào sau khi chuyển quyền) | Landing | CTA "Vào dashboard" → `empty-state` "Bạn không còn là Owner của BTC nào." `[ASSUMPTION: chưa có đường tạo BTC thứ hai; chờ PM]` |
> | Đã đăng nhập bằng Tài khoản Thành viên | Landing | CTA đổi thành "Vào trang làm việc" → trang đích dòng 88. Không có form đăng ký. |

**Dòng 378:** đổi bề mặt thành "Đăng ký" và bỏ "tạo BTC".

### 11. [Thấp] Hàng "Tài khoản" của Tài khoản Thành viên đặt sai nhóm — dòng 56–62

Hàng nằm dưới "### Người mua (đã đăng nhập)", nhưng Tài khoản Thành viên không phải Người mua. Proposal (dòng 328) yêu cầu "chỉ có 'Đăng xuất'". Spine thêm tên hiển thị và tên đăng nhập, và như vậy là hợp lý. **Đề xuất:** chuyển phần "Tài khoản Thành viên: …" sang bảng CTV (dòng 98–103) thành một hàng riêng:

> | Menu tài khoản | Header (dashboard và Màn quét) | Tên hiển thị, tên đăng nhập, nút chuyển giao diện, "Đăng xuất". Không có đổi mật khẩu, xóa tài khoản hay rời Sự kiện (FR-2). |

### 12. [Thấp] "trang chủ" là đích của Tài khoản Thành viên — dòng 355

Tài khoản Thành viên không có "trang chủ" nào khác ngoài trang đích ở dòng 88. Thay "hoặc trang chủ nếu không còn Sự kiện nào" bằng "hoặc `empty-state` 'Bạn chưa được giao Sự kiện nào…' (dòng 88) nếu không còn Sự kiện nào".

---

## C. Mâu thuẫn và copy lệch

### 13. [Cao] `Dialog` chồng `Dialog` trong ba luồng mới, trái với điều cấm ở dòng 420 — dòng 217, 347, 369, 214, 527

Dòng 420 cấm "modal chồng modal". Nhưng có ba chỗ làm đúng điều đó:

- `member-account-form` là một `Dialog` (dòng 217). Gửi form → `REAUTH_REQUIRED` → `Dialog` "Nhập mật khẩu để tiếp tục" (dòng 369) mở chồng lên. Xong lại mở thêm "`Dialog` kết quả".
- "Đặt lại mật khẩu" (dòng 347) và "Sửa quyền" (dòng 214, khi thêm quyền ngoài Soát vé) gặp cùng vấn đề.
- Trên điện thoại (dòng 581), mỗi `Dialog` là một `Sheet` toàn màn. Chồng hai `Sheet` toàn màn là rủi ro bẫy focus thật.

**Đề xuất, thêm vào dòng 369:**

> Khi thao tác bắt đầu trong một `Dialog` hay `Sheet`, xác nhận lại là **một bước trong cùng `Dialog`**: nội dung đổi sang ô "Mật khẩu của bạn" + "Xác nhận", có nút "Quay lại" để về form với dữ liệu giữ nguyên. Không mở `Dialog` thứ hai. Kết quả (tên đăng nhập, mật khẩu) cũng thay nội dung trong cùng `Dialog`. Focus chuyển tới tiêu đề của bước mới.

Ở dòng 217, sửa "Tạo xong: `Dialog` kết quả…" thành "Tạo xong: cùng `Dialog` chuyển sang bước kết quả…".

### 14. [Trung bình] Hai hàng mới nằm ngoài bảng — dòng 215

Dòng 215 trống, nên bảng `### Dashboard` kết thúc ở dòng 214. Hai hàng `member-accounts` và `member-account-form` (dòng 216–217) sẽ hiện thành hai đoạn văn bắt đầu bằng "|", không phải hàng bảng. **Xóa dòng 215.**

### 15. [Trung bình] Flow 3 gửi mật khẩu vào nhóm chat, trái với UJ-3 của PRD — dòng 100, 527

PRD UJ-3 (dòng 82): "gửi tên đăng nhập và mật khẩu **cho Lan**". Spine viết "gửi … vào nhóm CTV" (dòng 527) và "thường qua nhóm chat" (dòng 100), theo proposal. PRD thắng proposal. Gửi vào nhóm còn làm hỏng chính cách giảm rủi ro R-13 ("mỗi người một tài khoản"): mọi CTV đều thấy mật khẩu của nhau.

- **Dòng 527:** "… rồi nhắn riêng tên đăng nhập và mật khẩu cho Lan qua Zalo."
- **Dòng 100:** "Tên đăng nhập và mật khẩu BTC gửi riêng (vd. Zalo)".
- **Dòng 217, dialog kết quả**, thêm dòng phụ: "Gửi riêng cho từng người, không gửi vào nhóm chung."

### 16. [Trung bình] `event-members` và `checkin-progress`: ô chọn và trạng thái dòng chưa rõ — dòng 213, 214, 216

- **Dòng 214:** dòng 213 nói ô chọn của Quản lý CTV chỉ gồm tài khoản "chưa được gán vào Sự kiện này" (đúng AD-26). Ô chọn của Owner ở dòng 214 không nói gì về tài khoản đã có dòng `active` hay `revoked`. AD-30: gán lại dòng `revoked` = khôi phục với tập quyền mới; gán lại dòng `active` cùng tập quyền thì trả trạng thái hiện tại.
- **Dòng 214:** "trạng thái" của một dòng chưa có danh sách giá trị. Một dòng `active` của một tài khoản **Đã khóa** thì hiện gì?
- **Dòng 213, 214:** tài khoản Đã khóa có hiện trong ô chọn không? Backend cho gán, vì AD-30 chỉ chặn tài khoản đã xóa.
- **Dòng 214:** "Sửa quyền" chỉ có checkbox, còn form gán có radio bộ quyền + checkbox. Hai chỗ lệch nhau.
- "Thu hồi" là `button-destructive` (dòng 162), nên phải qua `Dialog`, nhưng chưa có copy.
- **Dòng 213:** chưa có trường hợp mọi tài khoản của BTC đều đã được gán.
- **Dòng 216:** cột "các Sự kiện đang gán" có gồm dòng `revoked` hay đã hết hạn không?

**Thay phần đầu dòng 214:**

> Ô chọn (`Combobox`) gồm mọi Tài khoản Thành viên chưa xóa của BTC, tìm theo tên hiển thị hoặc tên đăng nhập. Tài khoản đã có dòng ở Sự kiện này hiện chữ phụ "Đã gán · {bộ quyền}" hoặc "Đã thu hồi". Chọn tài khoản "Đã gán" thì mở "Sửa quyền" của dòng đó. Chọn tài khoản "Đã thu hồi" thì đổi nút thành "Khôi phục với quyền này". Tài khoản Đã khóa hiện badge neutral "Đã khóa" và vẫn gán được, kèm chữ phụ "Mở khóa ở trang Thành viên để người này đăng nhập được."

**Thêm vào danh sách thành viên của dòng 214:**

> Trạng thái: không badge (đang có quyền) · "Đã thu hồi" (neutral) · "Hết quyền" (neutral) · "Tài khoản đã khóa" (neutral). "Sửa quyền" dùng cùng nhóm radio + checkbox như form gán. "Thu hồi" mở `Dialog`: "Thu hồi {tên} khỏi {Sự kiện}? Người này mất quyền ngay ở thao tác kế tiếp. Khôi phục được sau, khi Sự kiện chưa quá thời hạn." Hai nút "Giữ lại" và "Thu hồi".

**Thêm vào dòng 213:**

> Mọi tài khoản đã được gán: "Mọi tài khoản của BTC đã có trong Sự kiện này." Người có Quản lý CTV chỉ thấy tên hiển thị và tên đăng nhập trong ô chọn (FR-26); không thấy trạng thái hay Sự kiện khác của tài khoản.

**Thêm vào dòng 216:** "Các Sự kiện đang gán: chỉ dòng còn quyền. Dòng hết hạn hoặc đã thu hồi không hiện."

### 17. [Thấp] `bottom-tab-bar` "4 mục cố định" mâu thuẫn với dòng 94 — dòng 207

Dòng 94 nói `bottom-tab-bar` của Thành viên Sự kiện "chỉ còn các mục họ có quyền". Dòng 207 nói "4 mục cố định". **Thay dòng 207:** "Owner: 4 mục cố định. Tài khoản Thành viên: chỉ các mục có quyền (dòng 94); một mục duy nhất thì ẩn thanh. Badge số ở 'Cần xử lý' cập nhật real-time. …"

### 18. [Thấp] Gọi người cấp quyền bằng ba cách — dòng 88, 213, 268, 329, 335, 353, 354, 357

Với cùng một người (Owner), Thành viên đọc thấy: "Liên hệ BTC đã cấp tài khoản cho bạn" (dòng 88), "Liên hệ BTC" (dòng 357, 406), "nhờ BTC gỡ khóa" (dòng 268), "Nhờ Owner …" (dòng 213, 329, 335, 353), "Liên hệ Owner của Sự kiện" (dòng 354). CTV không biết "Owner" là ai. **Đề xuất một luật trong Voice and Tone:** "Copy cho Tài khoản Thành viên gọi người cấp quyền là 'BTC' (vd. 'Nhờ BTC liên kết tài khoản nhận tiền.'); 'Owner' chỉ dùng trong copy cho Owner." Rồi thay toàn bộ các dòng trên theo luật này. Dòng 354, phần Thành viên: "Bạn chưa được cấp quyền cho mục này. Liên hệ BTC."

### 19. [Thấp] Copy hết quyền khi Sự kiện bị hủy — dòng 406–407

AD-26 có `CHECKIN_EVENT_CANCELLED`, nhưng spine chỉ có "Sự kiện đã kết thúc." **Thêm hàng:** "| Sự kiện bị hủy (giữa ca) | Hết quyền | 'Bạn không còn quyền soát vé cho Sự kiện này.' kèm 'Sự kiện đã hủy.' |".

### 20. [Thấp] Đặt lại mật khẩu khi CTV đang quét: bị đăng xuất mà không có lời nào — dòng 357

Owner đặt lại mật khẩu cho Lan lúc 7 giờ sáng thì Lan bị đá về màn đăng nhập ngay ở cổng, không có lời giải thích. Đề xuất bỏ "không kèm thông báo riêng" và dùng copy chung, không lộ lý do: "Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC."

### 21. [Thấp] DESIGN.md dòng 682 chỉ đổi một từ; sidebar của Tài khoản Thành viên chưa có spec

DESIGN.md dòng 682 vẫn mô tả "Đầu sidebar: **BTC switcher**" là cố định. Dòng 90 của EXPERIENCE đổi đầu sidebar của Tài khoản Thành viên thành danh sách "Sự kiện được giao". Tabs cấp Sự kiện ở dòng 682 cũng thiếu tab "Thành viên" (EXPERIENCE dòng 83). **Thay câu đầu dòng 682:**

> Đầu sidebar: **BTC switcher** với Tài khoản Tickee (avatar + tên BTC + chevron, mở `DropdownMenu`). Với Tài khoản Thành viên: tên BTC (không có chevron) + bộ chọn "Sự kiện được giao" (cùng kiểu `DropdownMenu`). … Tabs cấp Sự kiện (Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Thành viên · Cài đặt) …

---

## D. Khả năng truy cập của các thành phần mới

### 22. [Trung bình] `member-account-form`: thuộc tính autocomplete và trường mật khẩu — dòng 217, 437

- **Rủi ro thật:** trình duyệt sẽ tự điền mật khẩu **của Owner** đã lưu vào ô mật khẩu của form, và đề nghị lưu `clbabc.lan` thành tài khoản của Owner. Ô mật khẩu cần `autocomplete="new-password"`. Ô phần tên cần `autocomplete="off"`.
- Mật khẩu là thứ Owner phải chép đi, nên ô hiện chữ mặc định, kèm nút "Ẩn mật khẩu" / "Hiện mật khẩu" (`aria-pressed`).
- Luật mật khẩu (FR-1: 8–128 ký tự, có chữ in hoa và ký tự đặc biệt) là chữ hướng dẫn luôn hiện, không chỉ là lỗi.
- Bấm "Tạo mật khẩu" thì điền ô và thông báo `aria-live="polite"`: "Đã tạo mật khẩu mới." Bộ sinh mật khẩu tránh các ký tự dễ nhầm (l, 1, I, O, 0), vì mật khẩu sẽ được đọc qua điện thoại.
- Bản xem trước tên đăng nhập dùng `aria-live="polite"` có debounce, hoặc chỉ cập nhật khi rời ô.
- Checkbox xác nhận: nút "Tạo" không bị tắt; chưa tick → lỗi gắn với checkbox "Cần xác nhận trước khi tạo tài khoản." Theo luật `button-primary` ở dòng 159, nút không bao giờ bị tắt mà không có lý do.
- **Màn đăng nhập (dòng 45):** ô định danh `type="text"`, `autocomplete="username"`, `autocapitalize="none"`, `autocorrect="off"`, `spellcheck="false"`. Bàn phím iOS tự viết hoa chữ đầu ("Clbabc.lan") và tự sửa chính tả; máy chủ có chuyển chữ thường, nhưng tự sửa chính tả thì làm hỏng tên.

**Thêm vào Accessibility Floor › Form:**

> Form tạo hoặc đặt lại mật khẩu cho người khác dùng `autocomplete="new-password"`, không bao giờ để trình duyệt tự điền mật khẩu của người đang đăng nhập. Ô xác nhận lại dùng `autocomplete="current-password"`. Ô đăng nhập dùng `autocomplete="username"` và tắt tự viết hoa, tự sửa.

### 23. [Trung bình] Bước kết quả (mật khẩu chỉ hiện một lần) và các nút sao chép — dòng 217, 347, 416

- Mỗi nút "Sao chép" cần tên truy cập riêng: "Sao chép tên đăng nhập", "Sao chép mật khẩu", "Sao chép cả tên đăng nhập và mật khẩu". Sau khi bấm, nhãn nút đổi thành "Đã sao chép" trong 2 giây, ngoài toast, vì toast có thể bị bỏ lỡ trên điện thoại.
- Clipboard bị chặn (trình duyệt cũ, quyền): ô giá trị tự chọn hết chữ, kèm "Chưa sao chép được — chọn và sao chép tay."
- Định dạng "Sao chép cả hai": "Tên đăng nhập: clbabc.lan\nMật khẩu: …\nĐăng nhập tại: {URL}". Có URL thì người nhận không phải hỏi lại.
- Mật khẩu hiện bằng font mono, có khoảng cách chữ.
- **Đóng bước kết quả:** chỉ bằng nút "Xong". Esc và bấm ra ngoài vẫn đóng được (WCAG), nhưng nếu chưa sao chép gì thì lần đóng đầu hiện cảnh báo tại chỗ, không mở `Dialog` mới: "Bạn chưa sao chép mật khẩu. Đóng rồi sẽ không xem lại được." Lần đóng thứ hai thì đóng thật.
- Khi mở bước kết quả, focus đặt vào tiêu đề "Đã tạo {tên đăng nhập}", rồi tới "Sao chép cả hai".
- Bước kết quả của "Đặt lại mật khẩu" (dòng 347) dùng cùng mẫu, kể cả "Sao chép cả hai".

### 24. [Trung bình] `DropdownMenu` thao tác dòng và các `Dialog` phá hủy — dòng 162, 216, 346, 348, 420

- Nút mở menu chỉ có icon, cần `aria-label="Thao tác cho {tên đăng nhập}"`. Đóng `Dialog` thì focus trả về nút này. Sau khi xóa (dòng đã mất), focus chuyển tới dòng kế tiếp, hoặc tới tiêu đề bảng nếu không còn dòng.
- "Xóa" trong menu là mục kiểu destructive, tách bằng separator, đặt cuối. Nó không phải `button-destructive` như dòng 216 đang viết.
- Xác nhận Xóa và Khóa dùng `AlertDialog` (`role="alertdialog"`). Focus ban đầu ở nút an toàn. Nhãn nút nói rõ hành động: "Xóa tài khoản" / "Giữ tài khoản", "Khóa tài khoản" / "Không khóa". Tránh nút "Hủy" vì dễ lẫn với "Hủy Sự kiện", theo tiền lệ "Giữ tài khoản" ở dòng 334.
- Dòng 162: thêm "Xóa tài khoản" và "Khóa tài khoản" vào cột "Dùng ở" của `button-destructive`. Ghi chú: Khóa có `Dialog` vì đăng xuất người khác ngay; như vậy không trái luật "không hỏi 'Bạn có chắc?' cho thao tác không phá hủy" ở dòng 420.
- **Thiếu hàng "Mở khóa".** Thêm sau dòng 346:

> | Mở khóa tài khoản | Thành viên (cấp BTC) | Xác nhận lại (dòng 369), không có `Dialog` riêng. Toast "Đã mở khóa {tên}. Người này đăng nhập lại được bằng mật khẩu hiện tại; quyền còn hạn dùng lại ngay." |

- Dòng 348, copy Xóa: nêu số Sự kiện đang gán, "Đang gán ở {n} Sự kiện". Bỏ "Không hoàn tác được." khỏi câu hỏi và đặt thành dòng riêng, đậm, gắn `aria-describedby` vào `AlertDialog`.

### 25. [Thấp] Bảng 200 tài khoản: không có tìm kiếm; bộ đếm chưa đọc được — dòng 216, 420

200 dòng mà không có phân trang hay tìm kiếm thì Owner rất khó tìm `clbabc.lan`. Dòng 420 cấm cuộn vô hạn. **Thêm vào dòng 216:** "Ô tìm theo tên hiển thị hoặc tên đăng nhập ở đầu bảng; bộ lọc trạng thái (Tất cả · Đã khóa · Tạm khóa đăng nhập). Bộ đếm đọc thành 'Đã dùng {n} trên 200 tài khoản'." Từ 180 tài khoản trở lên, bộ đếm dùng màu warning kèm chữ.

---

## Đã khớp (không cần sửa)

- Một ô "SĐT, email hoặc tên đăng nhập" + mật khẩu; lỗi chung cho sai, không tồn tại, bị khóa hay đã xóa (dòng 45, 267; FR-1, AD-19).
- Thành viên không thấy Google Sheets; Sheets chỉ Owner (dòng 84, 337; FR-32).
- Giới hạn 200 tài khoản (dòng 216, 344; AD-30).
- Ô chọn của Quản lý CTV chỉ gồm tài khoản chưa được gán, và người có quyền khác không hiện ở `checkin-progress` (dòng 213; AD-26).
- Tiền tố không đổi được (dòng 217); tên đăng nhập đã xóa không dùng lại được (dòng 348).
- Gom xác nhận lại trong 5 phút (dòng 369; FR-1, AD-26).
- Khóa giữ lại các lần gán; xóa giữ tên trong lịch sử check-in (dòng 346, 348; FR-2).
- Gỡ tạm khóa không đăng xuất phiên đang mở (dòng 349, 541; FR-2).
- Chuyển quyền Owner từ chối Tài khoản Thành viên (dòng 111; AD-26). Thiếu trạng thái, xem #8.
- Không còn lời mời, link soát vé chung, "Rời Sự kiện", 2FA hay "Admin" trong phạm vi review. "OTP" ở dòng 437 và Flow 1 thuộc phần Người mua, ngoài phạm vi.
- "Quên mật khẩu" cho Tài khoản Thành viên: spine dùng một dòng chung cho mọi người, vì màn đăng nhập không biết loại tài khoản trước khi đăng nhập. Cách này hợp lý hơn đề xuất "không thấy 'Quên mật khẩu'" ở §4.4.
