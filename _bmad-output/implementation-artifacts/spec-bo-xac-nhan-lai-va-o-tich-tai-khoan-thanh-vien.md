---
title: 'Bỏ xác nhận lại mật khẩu và ô tích NĐ 13 ở thao tác Tài khoản Thành viên'
type: 'feature'
created: '2026-12-11'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f1bcdee869b07b6c282beda7a88112d2e48997c2'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khi thử Epic 11, Mason thấy hai bước thừa ở luồng quản lý Tài khoản Thành viên. Form "Tạo tài khoản" bắt tick ô "Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ.". Năm thao tác (tạo tài khoản, mở khóa, đặt lại mật khẩu, gán vào Sự kiện và sửa quyền khi có quyền ngoài bộ Soát vé) bắt Owner nhập lại mật khẩu ("Nhập mật khẩu để tiếp tục").

**Approach:** Bỏ hẳn cả hai, ở web, api, contracts, test và tài liệu. Tạo tài khoản đi thẳng từ form tới bước kết quả "Đã tạo {tên đăng nhập}" với các nút sao chép như hiện tại. Đặt lại mật khẩu, mở khóa, gán và sửa quyền thực hiện ngay, không hỏi mật khẩu.

**Quyết định (Mason, 11/12/2026):**
- Bỏ xác nhận lại ở cả 5 thao tác Tài khoản Thành viên.
- Bỏ hẳn ô tích, không thay bằng câu nhắc.
- Xác nhận lại dùng một lần cho thao tác nhạy cảm khác (đổi SĐT liên hệ, key Tingee, tài khoản nhận tiền, chuyển quyền Owner) giữ nguyên.

**Quyết định sau review (Mason, 11/12/2026):** Gán Tài khoản Thành viên vào Sự kiện hoặc sửa quyền mà tập quyền sau lệnh có quyền ngoài bộ Soát vé thì cũng vào email tóm tắt gửi Owner (cùng queue, cùng cửa sổ gom 5 phút như tạo, đặt lại mật khẩu, mở khóa). Gán hay sửa chỉ trong bộ Soát vé, thu hồi, khôi phục thì không báo.

## Boundaries & Constraints

**Always:**
- Xác nhận lại dùng một lần (`reauth_grants` với `scope` NULL, `withReauth` không scope, `consumeReauth`/`assertReauth`) chạy như cũ cho đổi SĐT liên hệ, key Tingee, tài khoản nhận tiền và chuyển quyền Owner; test của các luồng đó không đổi.
- Tài khoản mới vẫn ghi `consent_basis = 'owner_attested'` và `consented_at` lúc tạo (`ConsentGuard` cần), nhưng server tự ghi, không cần trường từ request.
- Email tóm tắt gửi Owner về thao tác Tài khoản Thành viên (queue `organizer.notify-member-account-changed`) giữ nguyên.
- Mọi luật khác của 5 thao tác giữ nguyên: `members.manage`, `Idempotency-Key`, giới hạn tần suất, `409` các loại, audit, `access_changed`.
- Body tạo tài khoản là `{ name, prefix?, displayName, password }`. Body còn gửi `ownerAttested` thì vẫn nhận (bỏ qua) hay `400` là lựa chọn của dev, ghi ở Implementation Notes.

**Never:**
- Không đổi giá trị `owner_attested` của `consent_basis`, không đổi `ConsentGuard`.
- Không thêm xác nhận lại cho Google Sheets (hiện không có).
- Không sửa `epics.md`, sprint change proposal hay spec đã `done` (11.2, 11.3): lệch ghi ở Design Notes, đối chiếu lại ở E11-4 (`epic-11-retro-e11-4-dong-bo-dac-ta`).
- Không làm E11-1 đến E11-3.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Tạo tài khoản | Owner điền form hợp lệ, bấm "Tạo" | `POST` không có header `x-reauth-token` → 201; Dialog sang bước "Đã tạo …" ngay, không có bước mật khẩu, form không có ô tích | Lỗi 409/400 hiện tại ô như cũ |
| Mở khóa | Tài khoản đã khóa; Owner bấm "Mở khóa" | 204 ngay, không hiện "Xác nhận để tiếp tục" | N/A |
| Đặt lại mật khẩu | Owner nhập mật khẩu mới | 204, Dialog sang bước kết quả, không bước mật khẩu | N/A |
| Gán bộ Quản lý | Gán tài khoản vào Sự kiện với quyền ngoài Soát vé | 201 không cần grant | N/A |
| Sửa quyền | Thêm `orders.view` cho thành viên | 204 không cần grant | N/A |
| Chuyển quyền Owner | Không gửi grant | Vẫn `403 REAUTH_REQUIRED` | Như cũ |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/identity.ts:237-260,302-311` -- `ReauthRequest.scope`, `ReauthScope` (chỉ dùng cho nhóm này): gỡ. `CreateMemberAccountRequest.ownerAttested`: gỡ. Giữ `REAUTH_HEADER`, `REAUTH_REQUIRED`, `ConsentBasis.OWNER_ATTESTED`. Sửa doc ở `organizer/event-members.ts:91,117`.
- `apps/api/src/flows/member-accounts.flow.ts:146-248`, `member-accounts.controller.ts` -- bỏ tham số `reauth`/`reauthProof`/header ở tạo, mở khóa, đặt lại mật khẩu; `onAccount` không còn tham số reauth.
- `apps/api/src/flows/event-members.flow.ts:143-156,208-218,295-311`, `event-members.controller.ts` -- gỡ `needsGroupReauth`, `assertGroupReauthFor`, tham số reauth ở gán và PATCH quyền.
- `apps/api/src/modules/identity/reauth.service.ts:80-88,123-178`, `reauth.controller.ts:24-25`, `index.ts:65` -- gỡ `assertReauthGroup` và `scope` ở `confirm`/`issueGrant`; `usableGrant` không còn điều kiện `scope IS NULL`.
- `apps/api/src/modules/identity/schema.ts:306-315` + migration mới `0064` -- xóa dòng `reauth_grants` có `scope` khác NULL, gỡ CHECK `reauth_grants_scope_check` và cột `scope` (thêm ở `drizzle/0061`). Sinh bằng `pnpm --filter @tickee/api db:generate`, kiểm snapshot và journal.
- `apps/api/src/modules/identity/member-account-commands.ts:140-141` -- giữ ghi `consentBasis`/`consentedAt`.
- `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/member-account-form.tsx` -- gỡ Checkbox, `ATTEST_*`, bước `'reauth'`, `forgetGroupGrant`, `groupReauthToken`; `Step = 'form' | 'result'`; body không có `ownerAttested`.
- `.../thanh-vien/reset-password-dialog.tsx`, `.../thanh-vien/member-accounts.tsx:300` (mở khóa gọi thẳng, không `withReauth`), `.../su-kien/[eventId]/member-assign-form.tsx`, `.../su-kien/[eventId]/member-dialogs.tsx` -- gỡ bước và token xác nhận lại.
- `apps/web/components/tickee/reauth-step.tsx` -- xóa file (chỉ 4 file trên dùng).
- `apps/web/lib/organizer/member-accounts.ts:30-77`, `event-members-api.ts:37,53`, `event-members-view.ts:145` -- gỡ `reauthToken?`, `withReauthHeader`, `MEMBER_ACCOUNTS_REAUTH_SCOPE`, `needsGroupReauth`.
- `apps/web/lib/auth/reauth.ts:28-61,141,145`, `components/tickee/reauth-dialog.tsx:22,28`, `app/providers.tsx:17,33,77,85`, `lib/auth/use-sign-out.ts:6,19` -- gỡ phần grant nhóm (`remember/forget/clearGroupGrants`, `groupReauthToken`, `scope`). Giữ `requestReauth`, `withReauth`, `withReauthHeader`, `isReauthRequired` cho thanh toán và chuyển quyền.
- Test api: `test/flows/member-accounts.test.ts` (khối `xác nhận lại theo nhóm (AD-26)` :309, ca `ownerAttested` :218), `test/event-access/event-member-assignment.test.ts` (:107,:137,:270,:292,:312), `event-access-expiry.test.ts` (:24,:78,:327,:374-379), `event-member-management.test.ts` (:14,:49,:105), `test/organizer/isolation.test.ts` (:463-467 bảng route reauth, :923-1041), `member-account-notice-job.test.ts:47-55`, `test/support/member-accounts.ts:111-117`. Giữ `test/identity/reauth.test.ts`.
- Test web: `test/member-accounts.test.ts:157-176`, `test/event-members-view.test.ts:241-245`; e2e `e2e/members.spec.ts` (:53,:81-99,:168,:195,:199, test :300, :468, :500), `e2e/event-members.spec.ts` (:267,:291-294, test :381, :584), `e2e-fullstack/member-account.spec.ts:73-78`. Giữ `e2e/payout-account.spec.ts`, `ownership-transfer.spec.ts`, `event-settings.spec.ts`.
- Tài liệu: PRD `prd.md:157,168,604` (+ câu hỏi mở :734, danh sách giả định :740 nếu nêu); spine `ARCHITECTURE-SPINE.md:299 (AD-19), 379 (AD-26), 414-415 (AD-30)`; `EXPERIENCE.md:226,360,361,386`; `README.md:480-481`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/identity.ts`, `organizer/event-members.ts` -- gỡ `scope`, `ReauthScope`, `ownerAttested`; sửa doc.
- [x] `apps/api/src/modules/identity/*`, `drizzle/0064_*` -- gỡ grant nhóm và cột `scope` (migration xóa dòng có scope trước).
- [x] `apps/api/src/flows/member-accounts.*`, `event-members.*` -- 5 thao tác không còn kiểm xác nhận lại.
- [x] `apps/web` (các file Code Map) -- form tạo không ô tích, không bước mật khẩu; mở khóa, đặt lại, gán, sửa quyền không hỏi mật khẩu; xóa `reauth-step.tsx`; gỡ grant nhóm khỏi `lib/auth/reauth.ts` và người gọi.
- [x] Test api và web, e2e mock, e2e-fullstack -- sửa ca cũ theo hành vi mới; thêm ca: tạo/mở khóa/đặt lại/gán quyền ngoài Soát vé/thêm quyền không có header → thành công; chuyển quyền Owner thiếu grant vẫn `403 REAUTH_REQUIRED`; body tạo không có `ownerAttested` → 201.
- [x] PRD, spine, EXPERIENCE, README -- ghi lại luật mới kèm "(11/12/2026: Mason bỏ …)".

**Acceptance Criteria:**
- Given Owner đã đăng nhập, when tạo Tài khoản Thành viên trên web, then chỉ thấy form (không ô tích) rồi bước "Đã tạo {tên đăng nhập}" với ba nút sao chép, không có màn "Nhập mật khẩu để tiếp tục".
- Given repo sau khi sửa, when grep `ReauthScope|ownerAttested|assertReauthGroup|groupReauthToken|MEMBER_ACCOUNTS_REAUTH_SCOPE|ReauthStep` trong `apps/` và `packages/contracts/src`, then không còn kết quả (trừ migration cũ).
- Given toàn bộ kiểm tra, when chạy, then xanh.

## Implementation Notes

- Body tạo còn gửi trường ô tích cũ: **nhận và bỏ qua** (không `400`). `CreateMemberAccountRequest` là `z.object` thường nên Zod tự bỏ khóa lạ; client cũ đang mở trang lúc deploy vẫn tạo được. Không thêm test riêng cho ca này để grep tiêu chí chấp nhận (`ownerAttested`) sạch trong `apps/`.
- `POST /v1/identity/reauth` gửi kèm `scope` (client cũ) cũng bị bỏ khóa lạ → nhận grant dùng một lần thường.
- Migration `drizzle/0064_reauth_drop_group_scope.sql` sinh bằng `db:generate` rồi thêm `DELETE FROM reauth_grants WHERE scope IS NOT NULL` trước khi gỡ CHECK và cột (snapshot, journal do drizzle-kit sinh).
- `event-access.setEventMemberPermissions` bỏ tham số `beforeWrite` (chỉ dùng cho grant nhóm).
- Web: `withReauth` không còn `options.scope`; `requestReauth(password)` không còn tham số `scope`; `ReauthPrompt` không còn `scope`. `isReauthRequired` bỏ khỏi `member-accounts.tsx` (mở khóa không còn qua `withReauth`). Form gán ở tab Thành viên bỏ `Dialog` xác nhận lại riêng (`event-member-assign-reauth`).
- Test api thêm: tạo/mở khóa/đặt lại mật khẩu không header → thành công và `consent_basis = 'owner_attested'`; hủy liên kết tài khoản nhận tiền và mời chuyển quyền Owner thiếu header → `403 REAUTH_REQUIRED` (`test/flows/member-accounts.test.ts`); gán và PATCH tập ngoài Soát vé không header → 201/204 (`event-member-assignment.test.ts`).

- Quy trình (11/12/2026): intent_gap Triage #5 sửa tại chỗ thay cho revert, Mason chọn.
- Kiểm chứng (11/12/2026): contracts 505/505, api 2616/2616, web 753/753, typecheck, lint:deps, next build, e2e mock 1852/1852 xanh. e2e-fullstack `member-account.spec.ts` chưa chạy: cổng 3000/3001 đang dùng cho `pnpm dev` của Mason (spec fullstack không dùng lại server có sẵn).

- Sau review (email cả gán/sửa quyền ngoài Soát vé): audit `event_member.*` không mang giá trị quyền nên không lọc được ở job; flow `event-members` ghi thêm audit `member_account.event_assigned` / `member_account.event_permissions_changed` (đích `member_account`) và enqueue job trong cùng `tx` chỉ khi tập sau lệnh có quyền ngoài `EVENT_PERMISSION_PRESETS.scanner`; `NOTICE_ACTIONS` và nhãn email thêm hai hành động. Gán qua route Owner gồm cả khôi phục dòng đã thu hồi với tập mới. `assignEventMember` nhận `deps` (cần `boss`); controller `ready()` queue email trước transaction.
- Body tạo có khóa lạ → 201 có test (`legacyField`); migration 0064 có test replay `test/identity/reauth-drop-group-scope-migration.test.ts`.

## Spec Change Log

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Route |
|---|-----|-----------|---------|------------|-------|
| 1 | edge-case | Doc của `EditPermissionsDialog` (`member-dialogs.tsx:129-132`) còn tả grant nhóm và bước "Nhập mật khẩu để tiếp tục" | low | Đọc file: doc còn nguyên, code đã gỡ | patch |
| 2 | verification-gap + blind | Không test migration 0064 (xóa grant có `scope`, giữ grant `scope` NULL, gỡ cột); `usableGrant` đã bỏ lọc `scope IS NULL` | medium | Grep `apps/api/test` không có `0064`; đã có mẫu replay ở `invitation-model-v2-migration.test.ts` | patch |
| 3 | verification-gap + blind | Không test body tạo có trường lạ được bỏ qua (client cũ đang mở lúc deploy) | low | Ca `ownerAttested` cũ đã xóa; không test nào gửi khóa lạ | patch (dùng khóa lạ bất kỳ, giữ grep tiêu chí sạch) |
| 4 | verification-gap + blind | Dòng chỉ có khoảng trắng giữa chuỗi supertest ở `test/flows/member-accounts.test.ts` (~370, 380, 564) | low | Diff có hunk `+      ` | patch |
| 5 | blind | Gán và sửa quyền ngoài Soát vé không còn xác nhận lại mà cũng không vào email tóm tắt (`NOTICE_ACTIONS` chỉ có created, password_reset, enabled) | medium | `member-account-notice-jobs.ts:37-41`; trước đây xác nhận lại chặn hai thao tác này | intent_gap → sửa tại chỗ (Mason chọn thêm vào email) |
| 6 | blind | Thứ tự deploy (migrate trước code mới) chỉ nằm trong comment | false | Vai `migrate` chạy trước api/worker theo README "Vai `migrate` không chạy song song"; api không khởi động khi migration lỗi | reject |
| 7 | blind | `epics.md` chưa cập nhật | false | Spec Never giao việc này cho E11-4 | reject |
| 8 | blind | Comment `ConsentBasis` ở `packages/contracts/src/member-accounts.ts:80` còn "Owner xác nhận đã báo người dùng" | low | Đọc file: đúng | patch |
| 9 | blind | e2e gỡ mock `/identity/reauth`, hồi quy mở lại hộp xác nhận sẽ gặp route chưa mock thay vì fail rõ | low | Hồi quy khó xảy ra; sửa là thêm guard ở mọi test | reject |
| 10 | blind | Không còn test âm cho grant dùng một lần sau khi bỏ lọc scope | false | `test/identity/reauth.test.ts` (giữ nguyên) kiểm grant dùng một lần; cột `scope` không còn nên không có grant nhóm nào để lọt | reject |
| 11 | blind | Mở khóa trong khoảng deploy nhận `REAUTH_REQUIRED` thì thành toast lỗi chung | low | Chỉ xảy ra khi web mới gặp api cũ vài giây lúc deploy; sửa là thêm nhánh | reject |
| 12 | blind | Ghi chú có ngày và tên trong comment code | false | Quy ước của repo ghi mốc quyết định trong comment (vd. "Story 11.4", "09/12/2026") | reject |
| 13 | blind | Spec 11.2, 11.3 chưa đánh dấu bị thay | false | Spec Never cấm sửa spec đã `done`; đối chiếu ở E11-4 | reject |
| 14 | blind | Snapshot 0064 không nằm trong diff review | false | Diff review cố ý bỏ snapshot sinh tự động; `db:generate` sinh, test harness đã migrate | reject |

## Design Notes

- Hai thay đổi chung một mục tiêu (bỏ bước chặn khi quản lý Tài khoản Thành viên) nên để một spec.
- `consent_basis = 'owner_attested'` giữ tên giá trị để khỏi migration dữ liệu; nghĩa giờ là "tài khoản do Owner tạo", ghi lại ở AD-19.
- Gỡ cột `scope` thay vì để cột chết: Epic 11 chưa lên production, migration 0064 đi cùng 0063 trong cùng lần deploy.
- Lệch so với `epics.md` (Story 11.2, 11.3) và sprint change proposal 09/12/2026: không còn ô tích và xác nhận lại theo nhóm. Đối chiếu ở E11-4.
- Rủi ro Mason chấp nhận: người cầm phiên Owner bị lộ tạo được tài khoản mà không cần mật khẩu; email tóm tắt gửi Owner còn là lớp báo động. PRD §8 ghi rằng việc thông báo cho người dùng tài khoản do BTC tự lo, chờ pháp chế.

## Verification

**Commands:**
- `pnpm --filter @tickee/contracts build && pnpm --filter @tickee/contracts test` -- expected: xanh
- `pnpm --filter @tickee/api typecheck && pnpm --filter @tickee/api lint:deps && pnpm --filter @tickee/api test` -- expected: xanh
- `pnpm --filter @tickee/web typecheck && pnpm --filter @tickee/web lint:deps && pnpm --filter @tickee/web test && pnpm --filter @tickee/web build` -- expected: xanh
- e2e mock (`members.spec.ts`, `event-members.spec.ts`, toàn bộ) và e2e-fullstack `member-account.spec.ts` -- expected: xanh
