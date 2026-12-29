---
title: Tickee
status: final
created: 2026-12-15
updated: 2026-12-15
sources:
  - ../../prds/prd-tickee-2026-10-27/prd.md
  - ../ux-tickee-2026-10-27/DESIGN.md   # bộ "Rạp tối" — đã bị thay thế; chỉ đối chiếu tên component
  - mockups/direction-ink.html          # hướng đã chọn "Mực & Chanh"; tham chiếu phong cách
  - mockups/key-checkout.html           # key screen: Checkout (C1–C3) + Trang Đơn chờ thanh toán (P1)
  - mockups/key-order-success.html      # key screen: Trang Đơn Thành công shown / email / pending
  - mockups/key-checkin.html            # key screen: Màn quét, 4 kết quả, Tra tay
  - mockups/key-btc-overview.html       # key screen: Tổng quan BTC 7 / 30 / 90 ngày
  - mockups/key-btc-orders.html         # key screen: Đơn hàng BTC (chip lọc, phân trang, mobile, không kết quả, BTC mới, tối)
  - mockups/key-event-wizard.html       # key screen: Wizard tạo Sự kiện (Thông tin lỗi, Hạng vé, Form mua, mobile, stepper tối); nút chính vẽ mực, spine thắng
  - mockups/key-admin.html              # key screen: Quản trị Tingee (Báo cáo, Hủy Sự kiện 7.5, Khóa, chi tiết, rỗng, tối); nút chính vẽ mực, spine thắng
  - mockups/color-themes-1.html         # bảng D · Chanh Axit (#vD)
  - mockups/type-specimens-1.html       # cặp font 1 (#p1)
  - .working/reference-weeztix.md
  - imports/logo-icon.svg
name: Tickee
description: Bán vé sự kiện nhỏ qua Tingee — hướng "Mực & Chanh" (song sắc mực #111209 + chanh axit #C6F135, ảnh duotone, display Bricolage Grotesque). shadcn/ui + Tailwind 4 trong apps/web; token map vào biến CSS shadcn. Sáng là chính, tối đi kèm.
colors:
  # Khóa `-dark` = giá trị chế độ tối. Khóa không có cặp `-dark` dùng chung hai chế độ.
  brand: '#C6F135'
  brand-dark: '#D2FF3F'
  on-brand: '#111209'
  brand-text: '#4A6600'
  brand-text-dark: '#D2FF3F'
  page: '#F5F5F0'
  page-dark: '#0B0C08'
  surface: '#FFFFFF'
  surface-dark: '#15170F'
  sunken: '#EAEAE2'
  sunken-dark: '#070805'
  hover: '#EAEAE2'
  hover-dark: '#2B2E22'          # [ASSUMPTION]
  text: '#111209'
  text-dark: '#F3F5EA'
  muted: '#5C5E52'
  muted-dark: '#A6AA97'
  border: '#DCDDD2'
  border-dark: '#2B2E22'
  input-border: '#898C7D'        # [ASSUMPTION] mock không có input
  input-border-dark: '#6A6E60'   # [ASSUMPTION]
  focus: '#4A6600'
  focus-dark: '#D2FF3F'
  focus-on-ink: '#C6F135'
  focus-on-ink-dark: '#D2FF3F'
  focus-on-brand: '#111209'      # vòng focus trên khối chanh, dùng chung hai chế độ: 14.39 so với brand, 16.26 so với brand-dark
  ink: '#111209'
  ink-dark: '#15170F'            # tối: khối mực = surface tối + viền ink-border
  ink-foreground: '#F3F5EA'
  ink-muted: '#A6AA97'
  ink-border: '#2B2E22'
  ink-accent: '#C6F135'
  ink-accent-dark: '#D2FF3F'
  duotone-shadow: '#111209'
  duotone-mid: '#2A3410'
  duotone-highlight: '#C6F135'
  halftone-dot: '#1112098C'      # mực 55%
  success: '#126B33'
  success-dark: '#5BD68A'
  success-bg: '#DEEAE2'
  success-bg-dark: '#24412A'
  warning: '#915A00'
  warning-dark: '#F5C451'
  warning-bg: '#F0E8DB'
  warning-bg-dark: '#463D1E'
  danger: '#C21F3A'
  danger-dark: '#FF6B81'
  danger-bg: '#F6E0E3'
  danger-bg-dark: '#482928'
  on-danger: '#FFFFFF'
  on-danger-dark: '#111209'
  pastel-lime: '#ECFBC0'         # pastel: CHỈ tag nhỏ
  pastel-lime-dark: '#2A3410'
  pastel-pink: '#FFD9EC'
  pastel-pink-dark: '#3A1A2C'
  pastel-sky: '#D6E8FF'
  pastel-sky-dark: '#142640'
  pastel-peach: '#FFE6C2'
  pastel-peach-dark: '#3A2A12'
  pastel-lilac: '#E7DEFF'
  pastel-lilac-dark: '#241D40'
  # Soát vé (giống nhau mọi chế độ): "cho vào" SÁNG trơn, "dừng lại" TỐI có sọc. Độ sáng hai nhóm cách nhau 4.10 (mù đỏ 6.03, mù lục 3.30).
  scan-valid: '#5BD68A'          # [ASSUMPTION] hex; kết quả OK
  scan-invalid: '#A8122C'        # [ASSUMPTION] hex; INVALID và ALREADY (cùng tone danger của code, PRD FR-27/28 "báo đỏ")
  scan-foreground: '#111209'     # chữ trên scan-valid: 10.26
  on-scan-invalid: '#FFFFFF'     # chữ, icon, viền nút trên scan-invalid: 7.53 (trên sọc 11.41)
  scan-stripe: '#11120959'       # sọc 45° mực 35% phủ scan-invalid
  scan-aim-dim: '#00000047'      # đen 28% phủ camera ngoài khung ngắm, như code (rgb(0 0 0 / .28)); không dùng scrim 60%
  # Q1 (đề xuất đổi PRD, không dựng): hổ phách #F5C451 + đồng hồ trong tam giác riêng cho ALREADY.
  chart-bar: '#C6F135'
  chart-bar-dark: '#D2FF3F'
  chart-bar-edge: '#111209'
  chart-bar-muted: '#E3EFB8'
  chart-bar-muted-dark: '#3E4A15'  # [ASSUMPTION]
  chart-axis: '#111209'
  chart-axis-dark: '#F3F5EA'
  chart-grid: '#DCDDD2'
  chart-grid-dark: '#2B2E22'
  chart-band: '#1112090D'
  chart-band-dark: '#F3F5EA0D'   # [ASSUMPTION]
  chart-tooltip: '#111209'
  chart-tooltip-dark: '#2B2E22'  # [ASSUMPTION]
  qr-module: '#000000'
  qr-plate: '#FFFFFF'
  scrim: '#0B0C0899'             # [ASSUMPTION] 60%
typography:
  # Bricolage Grotesque (variable opsz 12–96, wdth 75–100) + Be Vietnam Pro; next/font/google, subset vietnamese.
  display-xl: { fontFamily: 'Bricolage Grotesque', fontSize: 96px, fontWeight: '800', lineHeight: 96px, letterSpacing: -0.04em }
  display: { fontFamily: 'Bricolage Grotesque', fontSize: 64px, fontWeight: '800', lineHeight: 68px, letterSpacing: -0.035em }   # 12.14-c QĐ3: chừa dấu chồng
  display-sm: { fontFamily: 'Bricolage Grotesque', fontSize: 44px, fontWeight: '800', lineHeight: 48px, letterSpacing: -0.045em }
  display-xs: { fontFamily: 'Bricolage Grotesque', fontSize: 34px, fontWeight: '800', lineHeight: 38px, letterSpacing: -0.045em }
  display-stat: { fontFamily: 'Bricolage Grotesque', fontSize: 112px, fontWeight: '800', lineHeight: 112px, letterSpacing: -0.06em }
  display-light: { fontFamily: 'Bricolage Grotesque', fontWeight: '300' }   # phần mảnh trộn trong tiêu đề, giữ cỡ của token đi cùng
  wordmark: { fontFamily: 'Bricolage Grotesque', fontSize: 24px, fontWeight: '800', lineHeight: 24px, letterSpacing: -0.04em }
  h1: { fontFamily: 'Bricolage Grotesque', fontSize: 40px, fontWeight: '700', lineHeight: 44px, letterSpacing: -0.03em }
  h2: { fontFamily: 'Bricolage Grotesque', fontSize: 28px, fontWeight: '700', lineHeight: 34px, letterSpacing: -0.02em }
  h3: { fontFamily: 'Bricolage Grotesque', fontSize: 20px, fontWeight: '600', lineHeight: 28px, letterSpacing: -0.01em }
  title: { fontFamily: 'Be Vietnam Pro', fontSize: 18px, fontWeight: '700', lineHeight: 24px, letterSpacing: -0.015em }
  body: { fontFamily: 'Be Vietnam Pro', fontSize: 16px, fontWeight: '400', lineHeight: 26px, letterSpacing: 0em }
  body-sm: { fontFamily: 'Be Vietnam Pro', fontSize: 14px, fontWeight: '400', lineHeight: 22px, letterSpacing: 0em }
  caption: { fontFamily: 'Be Vietnam Pro', fontSize: 12px, fontWeight: '500', lineHeight: 18px, letterSpacing: 0.01em }
  caption-strong: { fontFamily: 'Be Vietnam Pro', fontSize: 12px, fontWeight: '600', lineHeight: 16px, letterSpacing: 0em }
  eyebrow: { fontFamily: 'Be Vietnam Pro', fontSize: 12px, fontWeight: '700', lineHeight: 16px, letterSpacing: 0.09em }
  label: { fontFamily: 'Be Vietnam Pro', fontSize: 14px, fontWeight: '600', lineHeight: 20px, letterSpacing: 0em }
  button: { fontFamily: 'Be Vietnam Pro', fontSize: 15px, fontWeight: '600', lineHeight: 20px }
  button-sm: { fontFamily: 'Be Vietnam Pro', fontSize: 14px, fontWeight: '600', lineHeight: 20px }
  price: { fontFamily: 'Bricolage Grotesque', fontSize: 26px, fontWeight: '800', lineHeight: 28px, letterSpacing: -0.03em }
  total: { fontFamily: 'Bricolage Grotesque', fontSize: 28px, fontWeight: '800', lineHeight: 30px, letterSpacing: -0.03em }
  figure: { fontFamily: 'Bricolage Grotesque', fontSize: 36px, fontWeight: '800', lineHeight: 40px, letterSpacing: -0.04em }
  figure-lg: { fontFamily: 'Bricolage Grotesque', fontSize: 44px, fontWeight: '800', lineHeight: 48px, letterSpacing: -0.04em }
  stamp: { fontFamily: 'Bricolage Grotesque', fontSize: 22px, fontWeight: '800', lineHeight: 24px, letterSpacing: -0.02em }
  code: { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", fontSize: 15px, fontWeight: '600', lineHeight: 20px, letterSpacing: 0.08em }
  code-sm: { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", fontSize: 13px, fontWeight: '500', lineHeight: 18px, letterSpacing: 0.02em }
  scan-result: { fontFamily: 'Bricolage Grotesque', fontSize: 40px, fontWeight: '800', lineHeight: 44px, letterSpacing: -0.035em }   # [ASSUMPTION] 48 → 40: "Bạn vừa check-in" vừa một dòng ở 390 (§ Components › Soát vé)
  scan-detail: { fontFamily: 'Be Vietnam Pro', fontSize: 20px, fontWeight: '500', lineHeight: 28px }                                # [ASSUMPTION]
rounded:
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  xl: 24px
  '2xl': 28px
  full: 9999px
spacing:
  # Thang 4px của Tailwind kế thừa. Token có tên; trùng biến --spacing-* hiện có thì giữ tên.
  gutter-mobile: 16px          # [ASSUMPTION] mock 14–18px
  gutter-desktop: 32px
  block-inset-mobile: 10px
  block-padding-desktop: 56px
  card-padding: 20px
  card-padding-sm: 16px
  stack: 10px
  grid-gap: 14px
  grid-gap-wide: 16px
  section: 24px
  section-landing: 40px
  control-height: 48px
  control-height-sm: 40px      # = size="sm" của code (h-10); 38 → 40 cho gần vùng chạm khuyến nghị 44; cũng là cao chân phân trang
  control-height-toolbar: 44px # hàng công cụ danh sách Đơn (ô tìm, chọn Sự kiện, "Tìm", "Bỏ lọc", "Xuất CSV"), như code h-11
  control-height-lg: 56px
  control-height-bar: 52px
  stepper-button: 34px
  icon-button: 40px
  nav-item-height: 42px
  topbar-height: 60px
  sidebar-width: 248px
  tab-bar-height: 64px
  purchase-bar: 80px
  buy-panel-width: 420px
  content-max-landing: 1280px  # [ASSUMPTION]
  content-max-buyer: 480px
  qr-plate: 224px              # cạnh tối thiểu của tấm; code vẽ ảnh 200 + đệm 2 × 14 = 228px, đạt
  qr-plate-padding: 14px
  ticket-notch: 28px
components:
  # Quy tắc tối: tham chiếu colors.<tên> tự dùng colors.<tên>-dark nếu có cặp; khóa `*-dark` chỉ ghi khi khác quy tắc này.
  focus-ring: { color: '{colors.focus}', on-ink: '{colors.focus-on-ink}', on-brand: '{colors.focus-on-brand}', width: 3px, offset: 3px, preset: 'mọi phần tử (outline-color: var(--ring))' }   # lấy từ --ring của bề mặt (data-surface), § Colors; preset: màu đặt sẵn cả khi chưa focus (12.14-b)
  wordmark: { typography: '{typography.wordmark}', icon-size: 30px, on-light: '{colors.text}', icon-on-light: '{colors.ink-accent}', on-ink: '{colors.ink-accent}' }   # icon-on-light: người dùng chốt 21/12/2026
  ink-block: { background: '{colors.ink}', foreground: '{colors.ink-foreground}', muted: '{colors.ink-muted}', accent: '{colors.ink-accent}', border-dark: '1px solid {colors.ink-border}', radius: '{rounded.2xl}', surface: 'data-surface="ink"' }
  duotone-image: { highlight: '{colors.duotone-highlight}', shadow: '{colors.duotone-shadow}', fallback: '{colors.duotone-mid}', halftone: '{colors.halftone-dot}', radius: '{rounded.lg}' }
  button-primary: { background: '{colors.brand}', foreground: '{colors.on-brand}', radius: '{rounded.full}', height: '{spacing.control-height}', height-sm: '{spacing.control-height-sm}', typography: '{typography.button}' }   # Dashboard BTC, Quản trị Tingee: variant mặc định / primary-on-light của code → button-primary (§ Components › Nút)
  button-ink: { background: '{colors.ink}', foreground: '{colors.ink-accent}', background-dark: '{colors.text-dark}', foreground-dark: '{colors.page-dark}', radius: '{rounded.full}' }
  button-outline: { border: '1.5px solid {colors.text}', border-on-ink: '1.5px solid {colors.ink-foreground}', radius: '{rounded.full}' }
  button-secondary: { background: '{colors.surface}', border: '1px solid {colors.border}', foreground: '{colors.text}', hover: '{colors.hover}', radius: '{rounded.full}' }
  button-ghost: { background: 'transparent', foreground: '{colors.text}', hover: '{colors.hover}', foreground-on-ink: '{colors.ink-foreground}', hover-on-ink: '{colors.ink-border}', radius: '{rounded.full}' }   # variant ghost đang có của code (menu tài khoản, nút đổi giao diện)
  button-destructive: { background: '{colors.danger}', foreground: '{colors.on-danger}', radius: '{rounded.full}' }
  text-link: { foreground: '{colors.brand-text}', on-ink: '{colors.ink-accent}', typography: '{typography.label}' }
  input: { background: '{colors.surface}', border: '1px solid {colors.input-border}', error: '{colors.danger}', radius: '{rounded.sm}', height: '{spacing.control-height}', height-toolbar: '{spacing.control-height-toolbar}', typography: '{typography.body}', counter: '{typography.caption}', counter-color: '{colors.muted}' }   # counter: dòng gợi ý kèm bộ đếm dưới Textarea có giới hạn ký tự
  otp-input: { cell: '{components.input}', typography: '{typography.h3}' }
  radio-filter: { size: 20px, border: '1.5px solid {colors.input-border}', background: '{colors.surface}', checked-border: '2px solid {colors.text}', checked-dot: '{colors.text}', dot-size: 10px, disabled-border: '{colors.border}', disabled-background: '{colors.sunken}', preview-border: '1.5px solid {colors.input-border}', preview-background: '{colors.sunken}', label: '{typography.body}', min-height: 44px, gap: '8px 16px' }   # radio native trong fieldset ("Chờ xử lý / Tất cả", đối tượng khóa, xem trước Form mua)
  tag: { height: 26px, radius: '{rounded.full}', typography: '{typography.caption-strong}', foreground: '{colors.text}', palette: '{colors.pastel-lime} {colors.pastel-pink} {colors.pastel-sky} {colors.pastel-peach} {colors.pastel-lilac}' }
  status-badge: { height: 24px, radius: '{rounded.full}', typography: '{typography.caption-strong}', success: '{colors.success} / {colors.success-bg}', warning: '{colors.warning} / {colors.warning-bg}', danger: '{colors.danger} / {colors.danger-bg}', neutral: '{colors.muted} / {colors.sunken}', accent: '{colors.on-brand} / {colors.brand}' }
  status-banner: { radius: '{rounded.lg}', typography: '{typography.label}', detail: '{typography.body-sm}', tones: '{components.status-badge}' }
  offline-banner: { background: '{colors.warning-bg-dark}', foreground: '{colors.warning-dark}' }
  toast: { background: '{colors.ink}', foreground: '{colors.ink-foreground}', action: '{colors.ink-accent}', background-dark: '{colors.surface-dark}', radius: '{rounded.lg}' }
  dialog: { background: '{colors.surface}', scrim: '{colors.scrim}', radius: '{rounded.2xl}', title: '{typography.h3}' }
  sheet: { background: '{colors.surface}', scrim: '{colors.scrim}', radius-top: '{rounded.2xl}' }
  popover-menu: { background: '{colors.surface}', border: '1px solid {colors.border}', radius: '{rounded.lg}', item-radius: '{rounded.sm}', item-hover: '{colors.hover}' }
  tooltip: { background: '{colors.ink}', foreground: '{colors.ink-foreground}', radius: '{rounded.sm}', typography: '{typography.caption}' }
  tabs: { foreground: '{colors.muted}', active: '{colors.text}', indicator: '{colors.ink}', indicator-dark: '{colors.ink-accent-dark}', indicator-height: 4px, divider: '1px solid {colors.border}', typography: '{typography.body-sm}' }   # gạch chân; restyle TabsList dạng pill của code
  segmented-control: { track: '{colors.sunken}', active: '{colors.ink}', active-foreground: '{colors.ink-foreground}', active-dark: '{colors.brand-dark}', active-foreground-dark: '{colors.on-brand}', height: 36px, item-min-width: 44px, radius: '{rounded.full}', typography: '{typography.caption-strong}' }
  data-table: { header: '{typography.caption-strong}', cell: '{typography.body-sm}', code: '{typography.code-sm}', divider: '{colors.border}', row-hover: none, review-line: '{typography.caption}', review-line-color: '{colors.warning}', pagination: '{components.pagination}' }   # hàng không hover: chỉ nút Mã Đơn mở Sheet (code)
  filter-chip: { height: 40px, height-mobile: 44px, padding: '0 10px', gap: 8px, radius: '{rounded.full}', typography: '{typography.label}', background: '{colors.sunken}', foreground: '{colors.text}', hover: '{colors.border}', hover-dark: '{colors.hover-dark}', selected: '{colors.ink}', selected-foreground: '{colors.ink-foreground}', selected-dark: '{colors.brand-dark}', selected-foreground-dark: '{colors.on-brand}', check-icon: 16px, count: '{colors.surface}', count-foreground: '{colors.muted}', count-typography: '{typography.caption-strong}', count-selected: '{colors.ink-border}', count-selected-foreground: '{colors.ink-foreground}', count-selected-dark: '{colors.on-brand}', count-selected-foreground-dark: '{colors.brand-dark}' }   # chip trạng thái danh sách Đơn (N10)
  page-size-select: { background: '{colors.surface}', border: '1px solid {colors.input-border}', radius: '{rounded.sm}', height: '{spacing.control-height-sm}', width: 76px, typography: '{typography.body}', chevron: 16px, chevron-color: '{colors.muted}', label: '{typography.caption}', label-color: '{colors.muted}' }   # <select> native "Mỗi trang" (N10)
  pagination: { button: '{components.button-secondary}', size: '{spacing.control-height-sm}', gap: 8px, current: '{colors.ink}', current-foreground: '{colors.ink-foreground}', current-dark: '{colors.brand-dark}', current-foreground-dark: '{colors.on-brand}', disabled-opacity: 0.4, ellipsis: '{colors.muted}', range: '{typography.body-sm}', page-size: '{components.page-size-select}' }   # chân data-table phân trang theo số trang
  key-value-card: { background: '{colors.surface}', border: '1px solid {colors.border}', radius: '{rounded.xl}', padding: '{spacing.card-padding}', title: '{typography.title}', term: '{typography.body-sm}', term-color: '{colors.muted}', value: '{typography.body}', row-gap: '{spacing.stack}' }   # thẻ dl (Quản trị Tingee: Sự kiện, BTC)
  progress-bar: { track: '{colors.sunken}', fill: '{colors.ink}', fill-dark: '{colors.brand-dark}', height: 8px, radius: '{rounded.full}' }
  countdown-chip: { on-ink: '{colors.ink-accent}', on-light: '{colors.text}', radius: '{rounded.full}', typography: '{typography.label}' }
  empty-state: { tile: '{colors.sunken}', tile-size: 84px, tile-radius: '{rounded.2xl}', icon: '{colors.muted}', icon-size: 40px, title: '{typography.title}', body: '{typography.body-sm}' }
  site-header: { background: '{colors.page}', logo: '{components.wordmark}', action: '{components.button-secondary}' }
  event-hero: { container: '{components.ink-block}', image: '{components.duotone-image}', eyebrow: '{typography.eyebrow}', title: '{typography.display-sm}', title-desktop: '{typography.display}' }
  event-card: { background: '{colors.surface}', radius: '{rounded.xl}', date: '{colors.brand-text}', title: '{typography.h3}', price: '{typography.price}' }
  ticket-tier-row: { background: '{colors.surface}', border: '1px solid {colors.border}', selected-border: '2px solid {colors.text}', radius: '{rounded.xl}', padding: '{spacing.card-padding-sm}', name: '{typography.label}', price: '{typography.price}', low-stock: '{colors.brand-text}' }
  ticket-tier-row-unavailable: { background: 'transparent', border: '1px dashed {colors.border}', foreground: '{colors.muted}', label: '{colors.sunken}' }
  quantity-stepper: { track: '{colors.sunken}', button: '{colors.surface}', increment: '{colors.ink}', increment-foreground: '{colors.ink-accent}', increment-dark: '{colors.text-dark}', increment-foreground-dark: '{colors.page-dark}', size: '{spacing.stepper-button}', radius: '{rounded.full}' }
  purchase-bar: { background: '{colors.ink}', total: '{typography.total}', total-color: '{colors.ink-accent}', action: '{components.button-primary}', background-dark: '{colors.brand-dark}', foreground-dark: '{colors.on-brand}', total-color-dark: '{colors.on-brand}', action-dark: '{components.button-ink}', radius: '{rounded.2xl}', height: '{spacing.purchase-bar}', surface: 'data-surface="ink-brand"' }
  checkout-summary: { background: '{colors.surface}', border: '1px solid {colors.border}', radius: '{rounded.xl}', padding: '{spacing.card-padding}', event-name: '{typography.body-sm}', heading: '{typography.h2}', title: '{typography.title}', total: '{typography.total}' }   # thẻ sáng "Vé đã chọn" của Checkout; không phải khối mực
  payment-summary: { container: '{components.ink-block}', amount: '{typography.figure-lg}', amount-color: '{colors.ink-accent}', code: '{typography.code}', action: '{components.button-ink}' }   # action "Thanh toán" nằm NGOÀI khối, dưới recipient-trust-block
  recipient-trust-block: { background: '{colors.surface}', icon-tile: '{colors.ink}', icon: '{colors.ink-accent}', radius: '{rounded.xl}' }
  reassurance-line: { container: '{components.ink-block}', radius: '{rounded.xl}', typography: '{typography.body-sm}' }
  order-success-head: { container: '{components.ink-block}', logo: '{components.wordmark}', icon-tile: '{colors.ink-border}', icon: '{colors.ink-accent}', icon-tile-size: 48px, title: '{typography.h2}', meta: '{typography.body-sm}', ticket-overlap: 30px, radius: '{rounded.2xl}' }   # đầu màn Trang Đơn Thành công / đã kết thúc, như code
  ticket-card: { background: '{colors.surface}', stub: '{components.ink-block}', stub-fallback: '{components.duotone-image}', stub-image-max-opacity: 0.15, eyebrow: '{typography.eyebrow}', title: '{typography.display-xs}', qr-label: '{typography.label}', perforation: '2px dashed {colors.border}', notch: '{spacing.ticket-notch}', radius: '{rounded.2xl}' }
  qr-plate: { background: '{colors.qr-plate}', module: '{colors.qr-module}', size: '{spacing.qr-plate}', padding: '{spacing.qr-plate-padding}', radius: '{rounded.lg}' }
  ticket-stamp: { background: '{colors.ink}', foreground: '{colors.ink-accent}', typography: '{typography.stamp}', rotate: -8deg }
  scanner-screen: { background: '{colors.ink}', foreground: '{colors.ink-foreground}' }
  scanner-viewport: { frame-radius: '{rounded.xl}', frame-border: '3px solid {colors.ink-accent}', dim: '{colors.scan-aim-dim}', manual-trigger: '{components.button-outline}', status: '{colors.ink-foreground}', paused-overlay: '{colors.scrim}', sending-pill: '{colors.scrim}' }   # status: chữ trạng thái trên khung; paused-overlay: lớp che khi tạm dừng; sending-pill: pill "Đang gửi…" (12.14-b)
  scan-result-overlay: { headline: '{typography.scan-result}', headline-fluid: 'clamp(32px, 10vw, 40px)', headline-wrap: 'hyphens: none; overflow-wrap: normal', detail: '{typography.scan-detail}', icon-size: 128px, surface: 'data-theme="dark"' }   # portal ra body: tự mang phạm vi tối
  scan-result-valid: { background: '{colors.scan-valid}', foreground: '{colors.scan-foreground}', pattern: none }
  scan-result-invalid: { background: '{colors.scan-invalid}', foreground: '{colors.on-scan-invalid}', pattern: 'repeating-linear-gradient(45deg, transparent 0 12px, {colors.scan-stripe} 12px 24px)', focus: '{colors.focus-on-ink}', surface: 'data-surface="scan-stop"' }
  scan-result-used: { extends: '{components.scan-result-invalid}' }   # ALREADY: cùng tone danger với INVALID; khác ở tiêu đề và dòng dưới
  manual-lookup: { container: '{components.sheet}', input: '{components.input}', action: '{components.button-primary}', surface: 'data-theme="dark"' }   # SheetContent portal ra body: tự mang data-theme="dark"
  dashboard-topbar: { background: '{colors.ink}', height: '{spacing.topbar-height}', logo: '{colors.ink-accent}', account: '{components.button-ghost}', theme-toggle-size: '{spacing.icon-button}', theme-toggle-border: '1px solid {colors.ink-border}' }
  dashboard-sidebar: { background: '{colors.surface}', width: '{spacing.sidebar-width}', item-height: '{spacing.nav-item-height}', active: '{colors.brand}', active-foreground: '{colors.on-brand}', active-ring-md: '2px inset {colors.text}', count: '{colors.ink}', count-foreground: '{colors.ink-accent}', count-dark: '{colors.hover-dark}', count-border-dark: '1px solid {colors.input-border-dark}' }   # active-ring-md: viền trong của mục đang chọn ở md–lg (chỉ icon), chỉ sáng (12.14-b)
  organization-switcher: { border: '1px solid {colors.border}', radius: '{rounded.lg}', logo-radius: '{rounded.sm}' }
  page-heading: { eyebrow: '{typography.eyebrow}', eyebrow-color: '{colors.muted}', title: '{typography.h1}', title-mobile: '{typography.h2}' }   # title-mobile: dưới md
  bottom-tab-bar: { background: '{colors.ink}', foreground: '{colors.ink-muted}', active: '{colors.ink-accent}', height: '{spacing.tab-bar-height}' }
  stat-card: { background: '{colors.surface}', border: '1px solid {colors.border}', radius: '{rounded.xl}', padding: '{spacing.card-padding}', value: '{typography.figure}', label: '{typography.body-sm}' }
  stat-card-revenue: { container: '{components.ink-block}', radius: '{rounded.xl}', value: '{typography.figure-lg}', value-color: '{colors.ink-accent}' }
  revenue-chart: { title: '{typography.title}', hint: '{typography.caption}', bar: '{colors.chart-bar}', bar-edge: '{colors.chart-bar-edge}', bar-muted: '{colors.chart-bar-muted}', axis: '{colors.chart-axis}', grid: '{colors.chart-grid}', band: '{colors.chart-band}', tooltip: '{colors.chart-tooltip}', bar-radius: '{rounded.xs}', tooltip-radius: '{rounded.md}' }
  wizard-stepper: { size: 28px, number: '{typography.label}', label: '{typography.caption-strong}', compact: '{typography.label}', current: '{colors.ink}', current-foreground: '{colors.ink-accent}', current-dark: '{colors.brand-dark}', current-foreground-dark: '{colors.on-brand}', done: '{colors.success}', done-background: '{colors.success-bg}', done-icon: 16px, upcoming: '{colors.sunken}', upcoming-foreground: '{colors.muted}', connector: '1px solid {colors.border}' }   # compact: dòng "Bước k/N · Tên bước" dưới md
  needs-action-row: { background: '{colors.surface}', radius: '{rounded.xl}', code: '{typography.code-sm}', delta: '{colors.danger}' }
  landing-header: { logo: '{components.wordmark}', action: '{components.button-secondary}' }   # như site-header: nút tài khoản + nút sáng/tối, không CTA (Q10)
  landing-hero: { container: '{components.ink-block}', title: '{typography.display}', lead: '{colors.ink-muted}', accent: '{colors.ink-accent}', padding: '{spacing.block-padding-desktop}' }   # title: 64px từ md, dưới md thu về display-sm 44px; không dùng display-xl (spec 12.7, Quyết định 2)
  landing-stat: { container: '{components.ink-block}', value: '{typography.display-stat}', value-color: '{colors.ink-accent}', label: '{colors.ink-muted}' }
  landing-cta: { background: '{colors.brand}', foreground: '{colors.on-brand}', title: '{typography.display}', action: '{components.button-ink}', radius: '{rounded.2xl}', surface: 'data-surface="brand"' }
---

## Brand & Style

> **Ràng buộc triển khai (người dùng chốt).** Chỉ sửa **lớp giao diện trong `apps/web`**: token CSS, font, style component shadcn, bố cục JSX/className, component thuần hiển thị, màu logo. **Cấm đụng** logic nghiệp vụ, hook/state/data fetching, API `apps/api`, `packages/contracts`, database, route (thêm thuộc tính hiển thị `data-theme`, `data-surface` hay `className` trong `layout.tsx`/`page.tsx` thì được), luồng thanh toán Tingee, phân quyền, hành vi đã chốt. Test e2e chỉ được sửa selector/câu chữ, không đổi điều kiện kiểm. Bản gốc và định nghĩa (route, unit test, tệp `lib/`, chuyển động) ở [EXPERIENCE › Ràng buộc triển khai](EXPERIENCE.md#ràng-buộc-triển-khai).
>
> Phần tử của mock cần lối vào điều hướng, fetch hay trường dữ liệu mới thì **không dựng**: "Quét vé" ở sidebar (Q2), số dư Token ở topbar (Q3), tag loại Sự kiện (Q4), nút Chia sẻ ở `site-header` (N6). Mã Q/N/A trong tệp này trỏ tới [EXPERIENCE › Open items](EXPERIENCE.md#open-items).
>
> **Spine (DESIGN.md này và EXPERIENCE.md) thắng khi mâu thuẫn với mọi mock**, kể cả [Mực & Chanh](mockups/direction-ink.html), [bảng màu D](mockups/color-themes-1.html#vD), [mẫu chữ cặp 1](mockups/type-specimens-1.html#p1) và bảy mock màn chính ([Checkout + Trang Đơn chờ thanh toán](mockups/key-checkout.html), [Trang Đơn Thành công](mockups/key-order-success.html), [Soát vé](mockups/key-checkin.html), [Tổng quan BTC](mockups/key-btc-overview.html), [Đơn hàng BTC](mockups/key-btc-orders.html), [Wizard tạo Sự kiện](mockups/key-event-wizard.html), [Quản trị Tingee](mockups/key-admin.html)). Ví dụ: key-event-wizard và key-admin vẽ nút chính bằng mực (`button-ink`); spine quy định `button-primary` chanh (§ Components › Nút).
>
> **Code thắng về câu chữ, cấu trúc, dữ liệu, route và điều hướng; spine thắng về restyle** (màu, kiểu chữ, bo góc, viền, cỡ, biến thể nút, khoảng cách). Bảy mock màn chính vẽ đúng dữ liệu và cấu trúc của code; direction-ink chỉ còn là tham chiếu phong cách.

Tickee giúp Ban tổ chức (BTC) sự kiện nhỏ (CLB, giải phong trào, workshop, phòng trà) bán vé qua một đường link, tiền về thẳng qua Tingee. Giọng mới: **đêm diễn, indie, underground mà vẫn cao cấp**, như poster gig dán tường câu lạc bộ, đọc rõ cả ngoài nắng.

**"Mực & Chanh"** là song sắc tương phản cao:
- Khối mực `{colors.ink}` mang chữ sáng và điểm nhấn chanh axit `{colors.brand}`, xen với mảng nền sáng `{colors.page}`.
- Tiêu đề Bricolage Grotesque cỡ rất lớn, trộn nét 300 và 800.
- Ảnh Sự kiện hiện **màu gốc** (29/12/2026; trước đó bị ép duotone mực–chanh có halftone). Nền duotone chỉ còn ở khung khi Sự kiện chưa có ảnh.
- Lấy từ [Weeztix](.working/reference-weeztix.md): khối màu chủ đạo rực, display đậm cỡ lớn, bo tròn lớn và phẳng (pill, không bóng).
- Pastel **chỉ còn là tag nhỏ**, ghi đè quyết định "thẻ pastel kiểu bento" trước đó.

Spine này **thay thế hoàn toàn** [bộ "Rạp tối"](../ux-tickee-2026-10-27/DESIGN.md). Coral, nền ấm, bóng mềm và bo 12/18 của bộ cũ hết hiệu lực; bộ cũ chỉ còn dùng để đối chiếu tên component. Hai hướng đã loại: [Poster gig](.working/direction-poster.html), [Bento sạch](.working/direction-bento.html).

Nền tảng: shadcn/ui (Radix) + Tailwind 4 trong `apps/web`. Token map vào biến CSS shadcn (§ Colors), restyle component tại chỗ, không tách `packages/ui`. Sáng là chế độ chính, tối đi kèm; cơ chế `data-theme` giữ nguyên.

| Bề mặt | Giọng | Khối mực | Chanh |
|---|---|---|---|
| Người mua (trang Sự kiện, Checkout, Trang Đơn), Landing | Rực, cá tính | Trang Sự kiện: `event-hero`, `purchase-bar`. Checkout: **chỉ** `purchase-bar`. Trang Đơn chờ thanh toán: `payment-summary`, `reassurance-line`. Trang Đơn Thành công: `order-success-head`, cuống `ticket-card`. Landing xen sáng ↔ mực | nút chính, giá trên mực, eyebrow, `landing-cta` |
| Dashboard BTC | Tiết chế, dày dữ liệu | đúng hai chỗ: `dashboard-topbar`, `stat-card-revenue` | nút chính (`button-primary`), mục đang chọn, cột biểu đồ |
| Quản trị Tingee | Tiết chế; **không sidebar** (như code) | chỉ `dashboard-topbar` | nút chính (`button-primary`) |
| Soát vé | Đọc từ xa | toàn màn, **luôn mực** mọi chế độ | khung ngắm, nút chính |

Ngoài các chỗ trên, Dashboard BTC và Quản trị Tingee chỉ dùng đen, trắng, xám.

**Logo** ([imports/logo-icon.svg](imports/logo-icon.svg)). Hình vé có cuống bấm lỗ giữ nguyên; màu coral trong file import hết hiệu lực.
- Trên nền sáng: icon chanh `{colors.ink-accent}`, wordmark màu mực `{colors.text}` (người dùng chốt 21/12/2026; trước đó icon cũng mực). Icon chanh trên nền sáng tương phản thấp (~1,2:1), chấp nhận vì là logo.
- Trên khối mực hoặc ở chế độ tối: icon chanh `{colors.ink-accent}`, wordmark `{colors.ink-foreground}`.
- **Chữ wordmark không bao giờ chanh trên trắng hay nền sáng.** Chỉ icon được chanh ở mọi nền (người dùng chốt 21/12/2026).
- Wordmark "tickee" viết thường, `{typography.wordmark}`.
- Favicon `app/icon.svg`: `#111209`, đổi sang `#D2FF3F` khi `prefers-color-scheme: dark`.
- `apple-icon` và ảnh OG: nền mực, icon chanh `[ASSUMPTION]`.

## Colors

Hex lấy từ [bảng D](mockups/color-themes-1.html#vD) và chú thích đầu [direction-ink](mockups/direction-ink.html). Khóa `-dark` là giá trị ở chế độ tối.

- **Chanh `{colors.brand}`** nghĩa là "bấm vào đây". Dùng làm nền nút chính, mục đang chọn, cột biểu đồ, `landing-cta`, và chữ hay giá **trên mực**. Trên chanh luôn là chữ mực `{colors.on-brand}`. Trên nền sáng, chanh không bao giờ làm chữ hay icon, và không bao giờ là chỉ báo duy nhất. Nút chanh trên trắng được nhận diện bằng nhãn mực; cột biểu đồ chanh cần mép mực.
- **Ô-liu `{colors.brand-text}`** là chữ thương hiệu trên nền sáng: "Còn 6 vé", link, ngày trên `event-card`, vòng focus ở chế độ sáng. Ở chế độ tối giá trị này là chanh.
- **Mực `{colors.ink}`** là motif khối: hero, thanh mua, đầu màn Thành công, cuống vé, topbar, thẻ Doanh thu, toast, tooltip, tem, `button-ink`. Ở chế độ tối thành `{colors.ink-dark}` cộng viền `{colors.ink-border}`. Chữ trên mực: `{colors.ink-foreground}`; chữ phụ: `{colors.ink-muted}`.
- **Nền**: `{colors.page}` là trang, `{colors.surface}` là thẻ, `{colors.sunken}` là track, badge neutral và ô empty-state. Hover dùng `{colors.hover}`. Viền `{colors.border}` chỉ để trang trí; ô nhập dùng `{colors.input-border}` (≥ 3:1).
- **Trạng thái** (`success`, `warning`, `danger` và nền `-bg`): chỉ cho badge, banner, chữ trạng thái và nút phá hủy. Neutral là `{colors.muted}` trên `{colors.sunken}`.
- **Pastel** (`pastel-lime`, `pastel-pink`, `pastel-sky`, `pastel-peach`, `pastel-lilac`): **chỉ dùng cho `tag`**. Không mang nghĩa, không làm nền thẻ hay section.
- **Soát vé**: hai nhóm, giống nhau mọi chế độ. **Cho vào** (`OK`): nền sáng trơn `{colors.scan-valid}`, chữ `{colors.scan-foreground}`. **Dừng lại** (`INVALID` và `ALREADY`, cùng tone `danger` của code, PRD FR-27/28 "báo đỏ"): nền đỏ tối `{colors.scan-invalid}` phủ sọc `{colors.scan-stripe}`, chữ `{colors.on-scan-invalid}`. **Màu chỉ là kênh phụ**, sau độ sáng, sọc, hình icon và tiêu đề (§ Components › Soát vé). Camera ngoài khung ngắm phủ `{colors.scan-aim-dim}` (đen 28%, giữ giá trị của code), không phải `{colors.scrim}` 60% như [key-checkin](mockups/key-checkin.html) khung 1 vẽ.
- **Biểu đồ**: cột `{colors.chart-bar}` với mép `{colors.chart-bar-edge}` ở chế độ sáng; trục `{colors.chart-axis}`; lưới `{colors.chart-grid}`; dải hover `{colors.chart-band}`; tooltip `{colors.chart-tooltip}`.
- **QR**: `{colors.qr-module}` trên `{colors.qr-plate}` ở mọi chế độ. Không bao giờ đảo màu QR.

#### Ánh xạ biến shadcn

`globals.css`: `:root` là sáng, `[data-theme='dark']` là tối.

| Biến | Sáng | Tối |
|---|---|---|
| `--background` | `page` | `page-dark` |
| `--foreground` và mọi `--*-foreground` trung tính | `text` | `text-dark` |
| `--card`, `--popover` | `surface` | `surface-dark` |
| `--primary` / `--primary-foreground` | `brand` / `on-brand` | `brand-dark` / `on-brand` |
| `--secondary`, `--muted` | `sunken` | `sunken-dark` |
| `--muted-foreground` | `muted` | `muted-dark` |
| `--accent` (nền hover của shadcn) | `hover` | `hover-dark` |
| `--destructive` / `--destructive-foreground` | `danger` / `on-danger` | `danger-dark` / `on-danger-dark` |
| `--border` / `--input` | `border` / `input-border` | `border-dark` / `input-border-dark` |
| `--ring` | `focus` | `focus-dark` |

#### Biến riêng Tickee

Giữ tên biến đang có, chỉ đổi giá trị:

| Biến | Giá trị mới (sáng → tối) |
|---|---|
| `--stage`, `--bar` | `ink` → `ink-dark` |
| `--stage-foreground`, `--stage-muted`, `--stage-line` | `ink-foreground`, `ink-muted`, `ink-border` |
| `--stage-fallback` | `duotone-mid` |
| `--brand-border` | `ink-accent` |
| `--brand-text` | `brand-text` → `brand-text-dark` |
| `--{success,warning,danger}-{text,subtle}` | `{tone}`, `{tone}-bg` → bản `-dark` |
| `--neutral-text`, `--neutral-subtle` | `muted`, `sunken` |
| `--scan-success`, `--scan-danger`, `--scan-foreground` | `scan-valid`, `scan-invalid`, `scan-foreground` |
| `--btn-on-light-bg` / `-fg` | giá trị của `button-ink` |

Biến mới: `--ink-accent`, `--focus-on-ink`, `--focus-on-brand`, `--scan-danger-foreground` (`on-scan-invalid`), `--scan-stripe`, `--scan-aim-dim`, `--pastel-*`, `--chart-*`, `--hover`, `--scrim`. `THEME_CONFIG.themeColors` (`lib/theme.ts`) đổi thành `page` / `page-dark`.

#### Biến có phạm vi theo bề mặt

Trong `globals.css`, mọi khối mực hay chanh mang thuộc tính `data-surface`; control shadcn bên trong tự lấy chữ, chữ phụ, viền và vòng focus đúng nền, builder không chọn màu từng chỗ. Thuộc tính chỉ phục vụ trình bày: CSS chọn theo nó, JS không đọc theme.

```css
/* Khối mực: event-hero, cuống ticket-card, order-success-head, payment-summary, reassurance-line, dashboard-topbar,
   stat-card-revenue, toast (sáng), tooltip, bottom-tab-bar, landing-hero, landing-stat, thẻ mực của landing-steps, khung product-demo */
[data-surface="ink"], [data-surface="ink-brand"] {
  --foreground: var(--stage-foreground);       /* ink-foreground: 17.10 trên ink, 16.41 trên ink-dark */
  --muted-foreground: var(--stage-muted);      /* ink-muted: 7.91 / 7.59 (muted mặc định chỉ 2.85: cấm) */
  --border: var(--stage-line);                 /* ink-border, trang trí */
  --brand-text: var(--ink-accent);             /* chanh: 14.39 / 15.60 (ô-liu 2.86: cấm) */
  --ring: var(--focus-on-ink);                 /* 14.39 / 15.60 */
  --accent: var(--stage-line);                 /* nền hover của button-ghost trên mực (ink-border); chữ ink-foreground 12.57 */
  --accent-foreground: var(--stage-foreground);
}
/* Khối chanh: landing-cta; purchase-bar ở chế độ tối */
[data-surface="brand"], [data-theme='dark'] [data-surface="ink-brand"] {
  --foreground: var(--primary-foreground);     /* on-brand: 14.39 trên brand, 16.26 trên brand-dark */
  --muted-foreground: var(--primary-foreground); /* trên chanh không có chữ nhạt; phân cấp bằng cỡ và độ đậm */
  --border: var(--primary-foreground);
  --brand-text: var(--primary-foreground);
  --ring: var(--focus-on-brand);               /* 14.39 / 16.26; 17.10 so với button-ink tối */
}
/* Lớp phủ "dừng lại" của Soát vé (portal ra body, nằm ngoài data-theme của (checkin)) */
[data-surface="scan-stop"] { --ring: var(--focus-on-ink); }   /* chanh 5.75 trên scan-invalid, 8.71 trên sọc */
```

`purchase-bar` mang `data-surface="ink-brand"`: mực ở chế độ sáng, chanh ở chế độ tối, chỉ bằng selector `[data-theme='dark']`. Nền tối của thanh lấy `--primary` (`brand-dark`) trong cùng selector; **không** đổi giá trị tối của `--bar`, vì `bottom-tab-bar` và `organization-switcher` cũng dùng biến này. Màn quét giữ cách riêng (`data-theme="dark"` cục bộ).

#### Portal của Màn quét

`data-theme="dark"` cục bộ chỉ nằm trên layout `(checkin)`; nội dung portal ra `body` nằm ngoài nó và sẽ lấy token sáng của `:root`. Vì vậy portal tự mang phạm vi:
- `manual-lookup`: `SheetContent` mang `data-theme="dark"` (lớp phủ `{colors.scrim}` giống nhau mọi chế độ nên không cần thuộc tính này).
- `scan-result-overlay`: gốc lớp phủ mang `data-theme="dark"`; tone "dừng lại" thêm `data-surface="scan-stop"` như đã có.

Chỉ là thuộc tính và CSS trên phần tử đang có; không đổi portal, state hay cách mở.

#### Tương phản đã kiểm

WCAG 2.x; chữ ≥ 4.5:1, UI ≥ 3:1. Các cặp bị cấm gom ở bảng cuối.

**Nền, chữ và trạng thái**

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| `text` trên `page` / `surface`; `text-dark` trên `page-dark` / `surface-dark` | 17.23 / 18.85; 17.81 / 16.41 | AAA |
| `muted` trên `surface` / `sunken`; `muted-dark` trên `surface-dark` / `sunken-dark` | 6.61 / 5.46; 7.59 / 8.43 | AA |
| `on-brand` trên `brand` / `brand-dark` | 14.39 / 16.26 | AAA |
| `brand-text` trên `page` / `surface` / `sunken`; `brand-text-dark` trên `surface-dark` | 6.02 / 6.58 / 5.44; 15.60 | AA |
| tone trên `-bg`: success / warning / danger (sáng; tối) | 5.34 / 4.71 / 4.70; 6.13 / 6.63 / 4.73 | AA |
| `on-danger` trên `danger`; `on-danger-dark` trên `danger-dark` | 5.91; 6.89 | AA |
| `text` trên pastel (thấp nhất); `text-dark` trên pastel tối (thấp nhất) | 14.62; 11.93 | AAA |
| `input-border` trên `surface` / `page`; `input-border-dark` trên `surface-dark` | 3.44 / 3.14; 3.45 | ≥ 3:1 |
| `border` trên `surface`; `chart-bar` trên `surface` | 1.37; 1.31 | chỉ trang trí; cột cần mép |
| `qr-module` trên `qr-plate` | 21 | — |

**Khối mực và cuống vé**

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| `ink-foreground` / `ink-muted` / `ink-accent` trên `ink` | 17.10 / 7.91 / 14.39 | AAA |
| `ink-muted` / `focus-on-ink-dark` trên `ink-dark` | 7.59 / 15.60 | AA |
| Hover `button-ghost` trên mực: `ink-foreground` trên `ink-border` | 12.57 | AAA |
| Cuống vé: lớp fallback không ảnh của `duotone-image` `.15` trên `ink` (#15170A): `ink-muted` / `ink-foreground` / `ink-accent` | 7.61 / 16.45 / 13.84 | AA |
| Như trên, chế độ tối (`.15` trên `ink-dark` = #181B0F; `ink-accent-dark`) | 7.33 / 15.85 / 15.07 | AA |
| Trường hợp xấu nhất cho mọi lớp duotone `.15` dưới chữ trong khối mực (vùng chanh sáng nhất của ảnh thật trên `ink` = #2C3310; tối #303815) | 5.52 / 11.94 / 10.04 (tối 5.21 / 11.25 / 10.69) | AA |
| Mép vỏ `ticket-card` so với `order-success-head` khi vé đầu đè 30px: sáng `border` / `ink`; tối viền tách `page-dark` 3px / `ink-dark` | 13.75; 1.09 | trang trí, ngoài SC 1.4.11; tối dùng rãnh cắt |

**Vòng focus**

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| `focus` trên `page` (UI) | 6.02 | ≥ 3:1 |
| `focus-on-brand` so với `brand` / `brand-dark` / `button-ink` tối | 14.39 / 16.26 / 17.10 | ≥ 3:1 |
| `button-primary` ở Dashboard / Quản trị: vòng `focus` so với `page` / `surface` / nút `brand`; tối: vòng `focus-dark` so với `page-dark` / `surface-dark` | 6.02 / 6.58 / 5.02; 16.93 / 15.60 | ≥ 3:1 |
| Như trên, tối: vòng `focus-dark` so với nút `brand-dark` | 1.00 | đạt nhờ offset 3px: vòng nằm trên nền trang, tách nút bằng dải nền 3px; không cần `focus-on-brand` |
| Nút tắt trên ảnh bìa `event-card` (Dashboard): vòng so với ảnh, không dải lót. Số đo trên ảnh duotone của 12.12 (sáng trên vùng `duotone-mid` / vùng mực; tối trên vùng chanh); từ 29/12/2026 thẻ hiện ảnh gốc, màu ảnh bất kỳ nên dải lót giữ nguyên | 2.00 / 2.86; 1.13 | không đạt; thêm dải lót `surface` 3px lấp khe lệch (12.14-b, vòng hai màu WCAG C40) |
| Như trên, có dải lót: vòng `focus` / `focus-dark` so với dải `surface` / `surface-dark` | 6.58 / 15.60 | ≥ 3:1 ở mọi vùng ảnh (ít nhất cạnh trong của vòng) |
| Ô tìm `Command` (Combobox): vòng trong lệch −3px, `focus` so với `surface`; tối `focus-dark` so với `surface-dark` | 6.58; 15.60 | ≥ 3:1 |
| `bottom-tab-bar`: cạnh trên của vòng `focus-on-ink` tràn ra nền trang (`page` / `surface`); ba cạnh còn lại trên mực | 1.2–1.31; 14.39 | giữ (12.14-b): ba cạnh đạt, vòng vẫn nhận ra |
| Cạnh vòng của mục chưa chọn đè lên mục đang chọn kề bên (chỉ khi hai mục cách nhau dưới 6px): `segmented-control` (nút sát nhau) `focus` so với `ink`, tối `focus-dark` so với `brand-dark`; `dashboard-sidebar` (cách 2px, mọi bề rộng) `focus` so với `brand`, tối `focus-dark` so với `brand-dark`; các cạnh khác trên `sunken` / `page` / `surface` | 2.86 (1.00); 5.02 (1.00); 5.44–17.32 | giữ (12.14-b): một cạnh dưới 3:1 ở `segmented-control` (sáng, tối) và sidebar tối; sidebar sáng đạt. Không chạm: `filter-chip` (cách 8px), tab `product-demo` (focus chỉ ở tab đang chọn) |
| Tab đang chọn (`tabs`): vạch 4px vẽ dưới vòng focus (12.14-b, Quyết định 3) | — | vòng đủ bốn cạnh; vạch còn hiện ở dải 1px giữa tab và vòng |

**Component**

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| Mép `button-primary`: `brand` so với `surface`; `brand-dark` so với `surface-dark` | 1.31; 15.60 | sáng nhận diện bằng nhãn mực (14.39); tối đạt |
| Mép `button-ink` tối (`text-dark`) so với khối chanh tối `brand-dark` (nút `landing-cta`, nút `purchase-bar` tối); nhãn `page-dark` trên `text-dark` | 1.05; 17.81 | giữ như spine (12.14-b, Quyết định 2): nhận diện bằng nhãn, như mép `button-primary` sáng |
| Mục đang chọn `dashboard-sidebar` ở `md`–`lg` (chỉ icon), sáng: nền `brand` so với `surface`; icon `on-brand` so với icon `muted` | 1.31; 2.8 | thêm viền trong 2px `text` (18.85 so với `surface`), 12.14-b Quyết định 1; từ `lg` còn chữ đậm, tối `brand-dark` 15.60 |
| `status-badge` trên ảnh bìa (`event-card`; ảnh gốc từ 29/12/2026): chữ tone trên nền `-bg` đặc (thấp nhất `danger`; tối) | 4.70; 4.73 | giữ (12.14-b): pill không tương tác, SC 1.4.11 không đòi mép |
| `text-link` cỡ `sm` đứng riêng, cao theo chữ (`h-auto`, dưới 24px) | — | quy tắc (12.14-b): chỉ đạt SC 2.5.8 khi hình tròn 24px đặt giữa vùng bấm không chồng lên vùng bấm khác (ngoại lệ khoảng cách); đã kiểm "Bỏ lọc" khi không khớp |
| Nút "Check-in" của `manual-lookup` | cao 44 | ≥ 24 (SC 2.5.8); đo lại ở 12.14-b |
| glyph "+" `page-dark` trên `text-dark` (stepper tối) | 17.81 | AAA |
| pill đếm sidebar tối: chữ `ink-accent-dark` trên `hover-dark`; viền `input-border-dark` so với `surface-dark` | 11.95; 3.45 | AAA; ≥ 3:1 |
| `segmented-control` mục chọn: `ink-foreground` trên `ink`; `ink` so với track `sunken` (tối: `on-brand` trên `brand-dark`; `brand-dark` so với `sunken-dark`) | 17.10; 15.58 (16.26; 17.32) | AAA |
| `filter-chip` tắt: `text` trên `sunken`; hover `text` trên `border` (tối: `text-dark` trên `sunken-dark`; trên `hover-dark`) | 15.58; 13.75 (18.22; 12.57) | AAA |
| `filter-chip` hover so với tắt: `border` / `sunken` (tối `hover-dark` / `sunken-dark`) | 1.13 (1.45) | trang trí; `hover` = `sunken` (1.00) nên không dùng |
| `filter-chip` bật, nút trang đang xem: như `segmented-control` (`ink-foreground` trên `ink`; tối `on-brand` trên `brand-dark`) | 17.10 (16.26) | AAA |
| Pill số trên chip: tắt `muted` trên `surface` (tối 7.59); bật `ink-foreground` trên `ink-border` (tối `brand-dark` trên `on-brand`) | 6.61; 12.57 (16.26) | AA |
| Dòng phụ Cần xử lý (`review-line`) của `data-table`: `warning` trên `surface` (tối `warning-dark` trên `surface-dark`) | 5.73 (11.11) | AA |
| `radio-filter`: viền `input-border` trên `surface` (tối 3.45); chọn `text` trên `surface` (tối `text-dark` 16.41) | 3.44; 18.85 | ≥ 3:1 |
| `wizard-stepper`: xong `success` trên `success-bg` (tối 6.13); sắp tới `muted` trên `sunken` (tối 8.43); hiện tại `ink-accent` trên `ink` (tối `on-brand` trên `brand-dark` 16.26) | 5.34; 5.46; 14.39 | AA |

**Soát vé**

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| `scan-foreground` trên `scan-valid`; `on-scan-invalid` trên `scan-invalid` / trên sọc (#731220) | 10.26; 7.53 / 11.41 | AAA |
| `scan-valid` so với `scan-invalid` (độ sáng "cho vào" ↔ "dừng lại"); mô phỏng mù đỏ / mù lục / mù lam (Machado 1.0) | 4.10; 6.03 / 3.30 / 3.66 | ≥ 3:1 |
| sọc so với nền `scan-invalid` (hoa văn) | 1.52 | thấy được, không phải chỉ báo duy nhất |
| `focus-on-ink` so với `scan-invalid` / sọc (nút "Chạm để quét tiếp") | 5.75 / 8.71 | ≥ 3:1 |
| Dòng trạng thái ở đáy camera ("Camera tạm dừng · tự thử lại", pill "Đang gửi…"): `ink-foreground` trên `scrim` phủ khung ngắm trắng (xấu nhất) | 4.70 | AA (12.14-b; màu thô cũ: trắng trên đen 50% 3.98) |

**Cấm**

| Cặp | Tỉ lệ | Ghi chú |
|---|---|---|
| `#FFFFFF` trên `brand`; `brand` trên `page` / `surface` | 1.31; 1.20 / 1.31 | — |
| `focus` trên `ink` | 2.86 | dùng `focus-on-ink` (14.39) |
| `muted` / `brand-text` trên `ink` (biến `:root` lọt vào khối mực) | 2.85 / 2.86 | dùng `[data-surface="ink"]` |
| `focus-dark` so với `brand-dark` (vòng mặc định trên `purchase-bar` tối) | 1.00 | dùng `focus-on-brand` |
| `focus-on-brand` so với `page-dark` / `surface-dark` (nếu dùng cho nút chanh ngoài khối chanh) | 1.04 / 1.04 | `focus-on-brand` chỉ cho vòng nằm trên khối chanh |
| `ink-accent-dark` trên `brand-dark` (tổng tiền, số bước hiện tại khi tự thay `-dark`) | 1.00 | dùng `on-brand` (16.26) |
| glyph "+" `ink-accent-dark` trên `text-dark` (stepper tối) | 1.05 | — |
| pill đếm sidebar tối: nền `ink-dark` so với `surface-dark` | 1.00 | — |
| Trường hợp xấu nhất với ảnh `.55` (#758D21) dưới chữ trong khối mực: `ink-muted` / `ink-foreground` / `ink-accent` | 1.59 / 3.43 / 2.88 | — |
| `segmented-control` mục chọn cũ `surface` so với `sunken` (tối `surface-dark` so với `sunken-dark`) | 1.21 (1.11) | — |
| Bộ cũ: `scan-valid` so với #FF6B81 (đỏ cũ) / #F5C451 (hổ phách) | 1.49 / 1.13 | không phân biệt được bằng độ sáng |

## Typography

Hai họ font Google Fonts (OFL), đều **có subset `vietnamese`** ([cặp 1](mockups/type-specimens-1.html#p1)):
- **Bricolage Grotesque** (variable `opsz`, `wdth`; `font-optical-sizing: auto`) cho display, h1–h3, giá, số liệu, tem, wordmark.
- **Be Vietnam Pro** 400/500/600/700 cho thân chữ, nhãn, nút, bảng, form.
- Mã Đơn dùng monospace hệ thống (thẻ Vé không hiện mã Vé: code không truyền).

```ts
const display = Bricolage_Grotesque({ subsets: ['vietnamese', 'latin'], axes: ['opsz', 'wdth'], variable: '--font-display', display: 'swap' });
const sans = Be_Vietnam_Pro({ subsets: ['vietnamese', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' });
```

Thêm `--font-display` vào `@theme`. Các `--text-*` trong `globals.css` thay bằng thang frontmatter: tám bậc lấy nguyên từ mẫu chữ (`display-xl`, `display`, `h1`, `h2`, `h3`, `body`, `body-sm`, `caption`); các vai trò khác lấy từ direction-ink.

**Vai trò** (vai trò theo component ghi ở § Components):
- Display: `display` hero landing (64px từ `md`; câu của code dài gấp đôi câu mock, ở 96px thành khoảng 6 dòng; spec 12.7, Quyết định 2), hero Sự kiện desktop và heading landing; `display-sm` hero mobile, và mọi display dưới `md` `[ASSUMPTION]`; `display-xs` cuống vé; `display-stat` số landing. `display-xl` còn trong thang, chưa có chỗ dùng.
- Tiêu đề: `h1` trang Dashboard và Quản trị (dưới `md` thu về `{typography.h2}`, xem `{components.page-heading}`); `{typography.h2}` "Chọn vé", tiêu đề panel, thẻ `<h1>` của Checkout ("Tóm tắt Đơn") và của `order-success-head`; `h3` Giới thiệu, Dialog, `event-card`; `title` card Dashboard.
- Chữ: `body` thân chữ và input (16px để iOS không tự zoom); `body-sm` bảng, meta, sidebar; `caption` chú thích; `caption-strong` tag, badge, header bảng; `eyebrow` VIẾT HOA cho ngày giờ; `label` nhãn form, tên Hạng vé.

**Quy tắc**
- **Trộn đậm–mảnh**: trong display và h1, một cụm đặt ở `{typography.display-light}` cùng cỡ với phần còn lại, ví dụ "Đêm nhạc Mộc *— Sài Gòn 20.12*". Tối đa một lần mỗi tiêu đề. Trên mực có thể tô chanh một từ khóa.
- **`tabular-nums`** cho mọi số tiền, số vé, giờ, đếm ngược và mã; KPI thêm `lining-nums`.
- **Dấu tiếng Việt**: display có chữ dùng line-height trên 1.0: `display` 64/68, `display-sm` 44/48, `display-xs` 34/38 (spec 12.14-c, Quyết định 3). Ở 1.0, dấu chồng trên chữ hoa của dòng dưới (Ẩ, Ở) chạm chân chữ dòng trên (g, y, dấu nặng). `display-xl` và `display-stat` giữ 1.0 (chỉ chứa số, hoặc chưa dùng cho chữ có dấu). Không `overflow: hidden` khung tiêu đề, để Ở, Ẩ, Ữ không bị cắt. Khung buộc phải cắt (tên Sự kiện `h3` trong `line-clamp`, `truncate`) chừa đỉnh dấu bằng đệm trên cộng margin âm bằng nhau (`pt-1 -mt-1`): chữ và chiều cao thẻ không đổi.
- Viết hoa chỉ ở `eyebrow` và nhãn nhỏ trên cuống vé. Không viết hoa Bricolage cỡ lớn. Không dùng Bricolage cho thân chữ.

## Layout & Spacing

Thang 4px của Tailwind giữ nguyên; token có tên ở frontmatter. Biến `--spacing-*` đã có giữ tên, đổi giá trị: `control-height` 50 → 48, `card-padding` 14 → 20, `sidebar-width` 256 → 248, `purchase-bar` 70 → 80, `content-max-landing` 1120 → 1280.

- **Người mua**: mobile-first, một cột, lề `{spacing.gutter-mobile}`.
  - `event-hero` và `purchase-bar` cách mép màn `{spacing.block-inset-mobile}`: gần tràn viền nhưng vẫn lộ bo góc.
  - Thẻ Hạng vé cách nhau `{spacing.stack}`; giữa các khối là `{spacing.section}`.
  - Checkout, Trang Đơn: cột căn giữa, tối đa `{spacing.content-max-buyer}` ở mọi cỡ màn ([key-checkout](mockups/key-checkout.html) C3).
- **Trang Sự kiện từ `lg`**: lưới `1fr {spacing.buy-panel-width}`, khoảng cách 24px.
  - Cột trái: hero chia đôi ảnh/chữ, dưới là thẻ "Giới thiệu" và "Lưu ý".
  - Cột phải: panel "Chọn vé" dính khi cuộn, chứa `purchase-bar` trong luồng ([mock 2c](mockups/direction-ink.html)).
- **Dashboard và Quản trị**:
  - Topbar `{spacing.topbar-height}` trải hết chiều ngang. Code cao 61px (`min-h-15` cộng viền dưới 1px có ở cả hai chế độ: sáng trong suốt, tối `{colors.ink-border}`), giữ như code: mép dính của sidebar và `scroll-padding-top` dùng cùng con số (spec 12.14-c).
  - Khi Radix khóa cuộn (menu tài khoản, Dialog, Sheet) trên máy có thanh cuộn cổ điển, topbar vẫn phủ hết bề rộng, không hở dải màu trang ở mép phải (spec 12.14-c).
  - Dashboard BTC từ `lg`: sidebar `{spacing.sidebar-width}`, vùng nội dung padding trên 24px, ngang `{spacing.gutter-desktop}`.
  - **Quản trị Tingee không có sidebar** (layout `(admin)` của code): một cột tối đa 1152px (`max-w-6xl`), lề `{spacing.gutter-mobile}` → 32px từ `md`. Topbar mực vẫn tràn ngang, nội dung topbar thẳng cột 1152 ([key-admin](mockups/key-admin.html) khung 1, 5). Chỉ đổi JSX/className của `layout.tsx`; không thêm sidebar hay mục điều hướng.
  - Chiều cao control theo code, không ép 48: hàng công cụ danh sách Đơn 44 (`{spacing.control-height-toolbar}`); chân phân trang, `page-size-select`, `filter-chip` từ `md` 40 (`{spacing.control-height-sm}`). Chip với chip, nút trang với nút trang cách nhau **≥ 8px** (code đang `gap-1` = 4px) để vòng focus (lệch 3 + dày 3 = 6px) không đè lên phần tử bên cạnh ([key-btc-orders](mockups/key-btc-orders.html) khung 2a, 2b).
  - KPI: số cột và thứ tự ô theo code, khoảng `{spacing.grid-gap}`. **Tổng quan BTC** ([key-btc-overview](mockups/key-btc-overview.html) khung 1, 3, 4) là hai lưới: hàng 1 bốn cột đều từ `lg` (hai cột dưới `lg`), "Doanh thu" chiếm hai cột (≈ `2fr 1fr 1fr`) cạnh "Đơn đã thanh toán", "Vé đã bán"; hàng 2 ba cột từ `sm` (một cột dưới `sm`): "Tỉ lệ check-in", "Đơn chờ thanh toán", "Cần xử lý" (chỉ khi có quyền). **Tổng quan Sự kiện**: hai cột từ `md`, ba cột từ `lg` như code.
  - Dưới `md`: `bottom-tab-bar`, bảng chuyển thành danh sách thẻ. `md–lg`: bố cục kế thừa bộ cũ, ngoại lệ của quy tắc "bộ cũ chỉ còn để đối chiếu tên component" (§ Brand & Style).
- **Landing**:
  - Khung tối đa `{spacing.content-max-landing}`, lề `{spacing.gutter-desktop}`.
  - Nhịp sáng → mực → sáng → mực → chanh, cách nhau `{spacing.section-landing}`.
  - Lưới 4 cột, khoảng `{spacing.grid-gap-wide}`; còn 1–2 cột trên mobile.
- **Soát vé**: toàn màn; nút "Tra tay" và trạng thái ở nửa dưới, trong tầm ngón cái.
- Cơ chế chừa đáy `--purchase-bar-clearance` / `scroll-padding-bottom` giữ nguyên, tính theo `{spacing.purchase-bar}`.

## Elevation & Depth

**Phẳng, không bóng** ở cả hai chế độ.
- Phân lớp bằng màu nền (page → surface → sunken; khối mực/chanh cạnh mảng sáng) cộng hairline 1px `{colors.border}`.
- Ở chế độ tối, khối mực có viền `{colors.ink-border}`.
- `--elevation-card` = `0 0 0 1px var(--border)` ở cả hai chế độ: mọi chỗ đang dùng `shadow-card` thành hairline, không phải sửa className. Bỏ bóng ấm của bộ cũ.
- Dialog và Sheet nằm trên `{colors.scrim}`, không bóng.
- Thứ tự lớp: nội dung → `purchase-bar` → Sheet/Dialog → toast → `scan-result-overlay` (che toàn màn).
- Xoay kiểu sticker (tem −8°, thẻ mini trên hero landing 3°, chip −4°) chỉ dùng ở bề mặt Người mua và Landing.

**Vòng focus** `{components.focus-ring}`: `outline` 3px, offset 3px, chỉ khi `:focus-visible`, màu lấy từ `--ring` của bề mặt (§ Colors › Biến có phạm vi):
- Nền sáng: `{colors.focus}`.
- **Khối mực** (`data-surface="ink"`: hero, `purchase-bar` sáng, topbar, toast, Soát vé): `{colors.focus-on-ink}`. Mock 2c vẽ ô-liu trên mực (2.86:1); spine sửa lại.
- **Khối chanh** (`data-surface="brand"`: `landing-cta`, `purchase-bar` tối): `{colors.focus-on-brand}`. Vòng mặc định `focus-dark` trên `purchase-bar` tối là 1.00:1, nên không thấy focus trên "Mua" và "Gửi Đơn".
- Lớp phủ "dừng lại" của Soát vé: `{colors.focus-on-ink}`.
- Nút chanh `button-primary` trên nền thường (Dashboard, Quản trị, Dialog): vòng của nền, `{colors.focus}` / `{colors.focus-dark}`; không `focus-on-brand` (§ Components › Nút).

Quy tắc này thay rule focus hiện có của code (`outline` 2px, offset 2px). Màu vòng đặt sẵn cho mọi phần tử (`outline-color: var(--ring)`, 12.14-b), nên phần tử có chuyển màu (`transition-colors`) không vẽ vòng bằng màu chữ trong 150ms đầu.

Ngoại lệ của vòng chung (12.14-b; tỉ lệ ở § Colors › Tương phản đã kiểm › Vòng focus):
- **Nút tắt trên ảnh bìa** (`event-card` ở Dashboard: "Sao chép link bán vé", "Xem trang công khai"): ảnh bìa là ảnh gốc (29/12/2026), có thể có cả vùng rất tối lẫn rất sáng, nên vòng chung có chỗ dưới 3:1. Khi `:focus-visible`, thêm **dải lót** `{colors.surface}` 3px (`box-shadow: 0 0 0 3px`) lấp khe lệch giữa nút và vòng (vòng hai màu, WCAG C40); vòng giữ 3px, lệch 3px. Hết focus thì hairline quay lại. `forced-colors` ép `box-shadow: none` nên mất dải lót: vòng sát nút (lệch 0), nằm cạnh nền `Canvas` của nút.
- **Ô tìm của `Command`** (trong `Combobox`): gốc `Command` bo góc và cắt phần tràn, nên vòng ngoài bị cắt. Vòng 3px `--ring` vẽ ở khung bọc ô tìm, lệch −3px, **nằm trong mép** như toast. Nút mở `Combobox` đổi viền sang `--ring` khi focus như `input`.
- **Tab đang chọn**: vạch 4px vẽ ở lớp dưới của tab, nên vòng focus nằm trên vạch, đủ bốn cạnh (Quyết định 3 của 12.14-b).

**Chế độ `forced-colors`** (12.14-b; chỉ khi `forced-colors: active`, chế độ thường không đổi): trình duyệt ép nền, chữ, viền về màu hệ thống, nhưng giữ màu hệ thống tác giả đặt.
- Mục đang chọn (`segmented-control`, tab `product-demo`, bước hiện tại của `wizard-stepper` từ `md`, mục chọn `dashboard-sidebar`, pill của tab đang chọn và mục đang chọn trong Sheet "Thêm" của `bottom-tab-bar`, mục `Combobox` đang chọn bằng bàn phím, trang đang xem của `pagination`, `filter-chip` bật và chip lọc bật ở Tài khoản nhận tiền, Tài khoản Thành viên): nền `Highlight`, chữ và icon `HighlightText`.
- Vạch tab đang chọn (`tabs`): `CanvasText` (nền `::after` bị ép về `Canvas` nên mất vạch).
- Vạch tiến độ của tab `product-demo`: `HighlightText`, vì nằm trên nền `Highlight` của tab đang chọn.
- Khối mực, khối chanh (`data-surface` `ink`, `brand`, `ink-brand`): mép `CanvasText` 1px nằm trong khối (outline lệch −1px), trừ khi chính khối đang focus; các cột `landing-stat` không có mép riêng.
- `filter-chip`, chip lọc Tài khoản nhận tiền: viền `CanvasText` 1px (chỉ trong chế độ này, vì nền chip bị ép trùng nền trang).

## Shapes

| Token | Dùng cho |
|---|---|
| `{rounded.full}` | mọi nút (kể cả nút trang của `pagination`), tag, badge, mục sidebar, stepper, segmented, `filter-chip` và pill số, progress, tem |
| `{rounded.2xl}` | khối lớn: hero, `purchase-bar`, `ticket-card`, `payment-summary`, khối landing, Dialog, cạnh trên Sheet, ô empty-state |
| `{rounded.xl}` | thẻ: Hạng vé, KPI, card, `event-card`, `key-value-card` và thẻ của Quản trị (code đang `rounded-lg`, restyle thành `{rounded.xl}`) |
| `{rounded.lg}` | ảnh trong khối, tấm QR, popover/menu, `organization-switcher`, banner, toast |
| `{rounded.md}` | tooltip biểu đồ |
| `{rounded.sm}` | input, Textarea, `page-size-select`, mục menu, tooltip, ô logo BTC `[ASSUMPTION]` |
| `{rounded.xs}` | đỉnh cột biểu đồ, checkbox `[ASSUMPTION]` |

- Khối lồng nhau bo nhỏ dần (khối 28 → ảnh trong khối 20).
- Thứ gì bấm được thì là pill. Ô nhập không pill.
- Gán vào Tailwind: `--radius-xs` … `--radius-2xl`; `--radius` = 12px. Nút shadcn đổi sang `rounded-full`.

Hình riêng của Tickee:
- **Cuống vé**: hai lỗ tròn `{spacing.ticket-notch}` màu nền trang, khoét vào mép trái/phải đúng chỗ đường răng cưa. Răng cưa là nét đứt 2px, thụt vào 22px.
- **Hạng vé không bán được**: viền **nét đứt**, trông như "chỗ trống".

## Components

shadcn giữ nguyên API và hành vi, chỉ restyle. Hành vi, trạng thái và câu chữ nằm ở EXPERIENCE.md. Tên file cũ giữ nguyên (`stage-block.tsx` hiển thị `ink-block`).

**`/ui-kit`** (Story 12.15-a, 12.15-b): đủ 69 khóa `components`, mỗi khóa hiện một lần (`data-kit-key` = tên khóa), component thật với dữ liệu tĩnh, nhóm như các mục dưới đây (sáu nhóm, có Landing); kit hiện thêm ba mục ngoài khóa `checkbox`, `skeleton`, `checkin-progress`. Khối vốn nằm trong màn (ô Hạng vé, `<main>` của Màn quét, bốn khối Landing, `tag`, phần hiển thị của `checkin-progress`) đã tách thành component mà màn thật dùng lại (12.15-b).

**Quy tắc chế độ tối của `components`**: tham chiếu `colors.<tên>` tự dùng `colors.<tên>-dark` nếu token có cặp. Khóa `*-dark` chỉ ghi khi khác quy tắc (khối mực tối có viền, `purchase-bar` đảo chanh, `button-ink` đảo sáng, progress, tab, `segmented-control`, `filter-chip`, `pagination` và `wizard-stepper` dùng chanh). **Ở chế độ tối, chữ hay glyph chanh nằm trên nền chanh hoặc nền sáng phải có khóa `*-dark` riêng**; đừng để quy tắc tự thay ra chanh trên chanh (1.00:1): `purchase-bar.total-color-dark`, `wizard-stepper.current-foreground-dark`, `quantity-stepper.increment-foreground-dark`, `dashboard-sidebar.count-dark`, `filter-chip.selected-foreground-dark`, `filter-chip.count-selected-dark`, `pagination.current-foreground-dark`.

### Dùng chung

`radio-filter`, `filter-chip`, `page-size-select`, `pagination` chỉ dùng ở Dashboard BTC và Quản trị Tingee nên nằm ở § Dashboard BTC & Quản trị Tingee.

- **ink-block**: mực, chữ sáng, chanh nhấn. Mỗi khối tô chanh tối đa một số liệu hoặc một từ khóa, cộng eyebrow. Luôn mang `data-surface="ink"` để chữ phụ là `{colors.ink-muted}` và vòng focus là `{colors.focus-on-ink}`, không phải biến của `:root` (§ Colors › Biến có phạm vi).
- **duotone-image** (với ảnh thật, chỉ dùng CSS; `event-image-picker` giữ nguyên; `event-card` ở Dashboard BTC và ảnh thật ở `event-hero` **không** dùng, hiện ảnh gốc `object-cover` từ 29/12/2026; lớp này chỉ còn vẽ nền khi không có ảnh):
  - Khung nền `{colors.duotone-highlight}`.
  - `<img>`: `grayscale(1) contrast(1.1)` + `mix-blend-mode: multiply`.
  - `::before`: `{colors.duotone-shadow}` + `mix-blend-mode: lighten`, nâng đen lên mực.
  - `::after`: halftone `radial-gradient({colors.halftone-dot} 1px, transparent 1.6px)` 5×5px, `multiply`.
  - Không có ảnh: `linear-gradient(160deg, {colors.duotone-mid}, {colors.ink} 70%)` + halftone `[ASSUMPTION]`.
- **input** (Input, Textarea, Select, Combobox):
  - Nhãn `{typography.label}` đặt phía trên.
  - Focus: vòng focus. Lỗi: viền `{colors.danger}` + dòng `{typography.caption}` có icon. Disabled: nền `{colors.sunken}`.
  - Cao `{spacing.control-height}`; trong hàng công cụ danh sách Đơn (ô tìm, ô chọn Sự kiện) `{spacing.control-height-toolbar}` (44) như code.
  - **Textarea có giới hạn ký tự** (ô "Lý do" khi Khóa, Mở khóa, Hủy Sự kiện ở Quản trị; [key-admin](mockups/key-admin.html) khung 2a, 2b): cao theo `rows` của code (4 dòng ≈ 128px), padding 11×14. Ngay dưới ô là dòng gợi ý kèm bộ đếm, chuỗi của code "Bắt buộc, từ 5 đến 500 ký tự · n/500", `{typography.caption}` `{colors.muted}` `tabular-nums`. Bộ đếm **không đổi màu** khi thiếu hay vượt; lỗi là dòng riêng (viền + caption có icon) như code.
  - `otp-input`: 6 ô vuông `{spacing.control-height}`; code giữ một ô kiểu input (spec 12.3), câu hỏi ở EXPERIENCE.md › Open items Q13.
  - Checkbox 20px: khi chọn, nền mực tích chanh (tối: ngược lại) `[ASSUMPTION]`.
- **tag**: chữ mực trên pastel; trong `landing-marquee` cao 34px. Màu xoay vòng lime → pink → sky → peach → lilac trong một dải `[ASSUMPTION]`.
- **status-badge**: chấm 6px `currentColor` trước chữ, luôn có chữ. Tone: success / warning / danger / neutral, accent (chanh; chỉ dùng cho "Đang diễn ra" `[ASSUMPTION]`). **Gán tone giữ như code**, spine chỉ đổi màu của từng tone:
  - Đơn (`ORDER_STATUS_BADGE`, `lib/reporting/overview.ts`): success "Đã thanh toán"; warning "Chờ thanh toán"; danger "Cần xử lý"; neutral "Hết hạn", "Đã hủy", "Đã hoàn tay" ([key-btc-overview](mockups/key-btc-overview.html) khung 1, "Đơn gần đây").
  - Vé (`TICKET_STATUS_BADGE`, `ticket-card.tsx`): success "Hợp lệ"; neutral "Đã check-in"; danger "Đã hủy".
  - Quản trị Tingee (`lib/admin/moderation.ts`, `event-report-detail.tsx`): warning "Chờ xử lý"; neutral "Đã xử lý"; danger "Bị khóa" ([key-admin](mockups/key-admin.html) khung 1, 3).
  - Nhãn khác của mock 4a ("Đang mở bán", "Hết vé", "Chưa mở bán") chỉ minh họa; tone theo code (EXPERIENCE N5).
- **status-banner**: icon 20px, mỗi tone một hình (success tích tròn · warning tam giác · danger bát giác · neutral i tròn); màu theo `status-badge`.
  - Tone `accent` (của `status-badge` và `status-banner`) **chưa dựng**: code có 4 tone (`StatusTone`: success, warning, danger, neutral), `/ui-kit` hiện 4 tone đó; thêm `accent` khi có chỗ dùng "Đang diễn ra" (Story 12.15-a, Quyết định 3).
  - **offline-banner**: màu warning bản tối, vì màn Soát vé luôn tối.
- **toast** (sonner): khối mực nhỏ, nút hành động chanh, icon lỗi `{colors.danger-dark}`.
- **dialog / sheet**: Sheet bo hai góc trên, có tay nắm 36×4. Dialog: surface, `{rounded.2xl}`, padding `{spacing.card-padding}`, rộng tối đa 448 (`max-w-md` của code), trên `{colors.scrim}` không bóng; tiêu đề `{typography.h3}`, mô tả `{typography.body}` muted; nút "Đóng" (X) tròn `{spacing.icon-button}` ở góc phải trên. **Footer xếp dọc như code** (`DialogFooter` và `AlertDialogFooter` đều là cột): nút xác nhận ở trên, rộng hết; nút hủy `button-secondary` rộng hết ở dưới. Nút phá hủy dùng `button-destructive`; xác nhận thường dùng `button-primary` (§ Nút).
  - **`ConfirmDialog`** (`components/tickee/confirm-dialog.tsx`) là `Dialog`, **không phải** `AlertDialog`, và được dùng cho mọi hộp xác nhận của Quản trị ("Khóa Sự kiện hoặc BTC?", Mở khóa, "Hủy Sự kiện?" của Story 7.5, "Mở lại", Requeue) cùng nhiều hộp của Dashboard. Spine chỉ restyle như trên; hành vi (focus đầu, Esc, không đóng khi đang chạy) giữ như code, mô tả ở EXPERIENCE › `dialog` ([key-admin](mockups/key-admin.html) khung 2a, 2b).
- **popover-menu** (DropdownMenu, Popover, Command): padding 6, mục menu cao 40px. Mục destructive chữ danger, đặt cuối sau separator.
- **tooltip**: mực, chữ caption.
- **tabs**: tab đang chọn chữ 700, vạch 4px bo trên, đè lên đường chia 1px; vạch nằm dưới vòng focus của tab (12.14-b). Vạch mực ở chế độ sáng, chanh ở chế độ tối `[ASSUMPTION]`. `TabsList` của code (`components/ui/tabs.tsx`) đang là dải pill (`bg-muted`, mục chọn `bg-card`); **restyle sang gạch chân** chỉ bằng className: bỏ nền dải, thêm đường chia 1px `{colors.border}` dưới dải; mục khác chữ `{colors.muted}` 500, cao ≥ 40px; giữ Radix (phím mũi tên, `aria-selected`) ([key-admin](mockups/key-admin.html) khung 1, 5).
- **segmented-control**: track sunken, cao 36px, mỗi mục rộng tối thiểu 44px. **Mục đang chọn nền `{colors.ink}` chữ `{colors.ink-foreground}`**; tối: nền `{colors.brand-dark}` chữ `{colors.on-brand}`. Không dùng nền `surface` cho mục chọn (1.21:1). `product-demo` dùng cùng quy tắc; tablist của nó nằm trên nền sáng, không trong khối mực. Dưới `sm`, tab của `product-demo` là lưới 2×2: track bo `{rounded.2xl}`, mỗi mục vẫn là pill; từ `sm` là một hàng pill (spec 12.7, Quyết định 1).
- **data-table** ([key-btc-orders](mockups/key-btc-orders.html) khung 1, 3b, 5; [key-admin](mockups/key-admin.html) khung 1, 3):
  - Header không nền; hàng ngăn bằng hairline. **Hàng không hover** (`row-hover: none`): code đặt `hover:bg-transparent`, hàng không bấm được; chỉ nút Mã Đơn (bảng Đơn) hay `text-link` "Xem chi tiết" (bảng báo cáo) là chỗ bấm. Dưới `md`, mỗi thẻ Đơn là một nút mở Sheet như code.
  - Số căn phải, tabular. Mã Đơn `{typography.code-sm}`.
  - Dòng phụ Cần xử lý (`review-line`) dưới badge Đơn (`reviewItemLine` của code: "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ", "Thanh toán trùng"…): `{typography.caption}` màu `{colors.warning}`. Tiến độ trong ô: thanh mini 48×6.
  - Trong Dashboard: cột Hạng vé là tên đậm + giá caption; cột Đã bán có thanh mini; badge Hạng vé theo tone của code.
  - Chân bảng là `pagination` (§ Dashboard BTC & Quản trị Tingee).
- **progress-bar**: phần đầy mực ở chế độ sáng, chanh ở chế độ tối.
- **countdown-chip**: viền 1.5px; trên mực viền/chữ chanh, trên nền sáng viền/chữ mực; tabular. Không đổi sang đỏ khi sắp hết giờ `[ASSUMPTION]`.
- **empty-state**: ô minh họa 84px nền `{colors.sunken}` bo `{rounded.2xl}`, chứa icon lucide 40px `{colors.muted}` nét 1.5; tiêu đề, mô tả (rộng tối đa 340px), tối đa một nút. Code (`empty-state.tsx`) đang vẽ icon trơn 40px không ô: thêm ô là restyle thuần hiển thị ([key-admin](mockups/key-admin.html) khung 4; [key-btc-orders](mockups/key-btc-orders.html) khung 4a, 4b). Biến thể nút theo code: Tổng quan BTC và Đơn hàng BTC trống là `button-secondary` "Xem Sự kiện" ([key-btc-overview](mockups/key-btc-overview.html) khung 2); chỗ code dùng nút chính thì `button-primary` sm.
- **skeleton**: khối `{colors.sunken}`, cùng bo góc với phần tử thật.

#### Nút

Mọi nút là pill.
- `button-primary`: chanh, chữ mực. Mỗi vùng màn một nút chính.
- `button-ink`: mực, chữ chanh; hành động mạnh thứ hai trên nền sáng (ví dụ "Mua lại" ở Trang Đơn hết hạn). Ở chế độ tối nền đổi sang sáng. Không làm nút chính ở Dashboard BTC hay Quản trị Tingee.
- `button-outline`: viền 1.5px; trên mực viền `{colors.ink-foreground}`.
- `button-secondary`: surface, viền 1px. Không dùng trên mực (nền surface thành mảng trắng lạc khối; trên Màn quét dùng `button-outline`).
- `button-ghost` (variant `ghost` đang có của code): nền trong, chữ `{colors.text}`, hover `{colors.hover}`. Trong `data-surface="ink"`: chữ `{colors.ink-foreground}`, hover `{colors.ink-border}`, qua biến `--accent` của khối mực.
- `button-destructive`.
- **text-link**: `{colors.brand-text}` 600, gạch dưới lệch 3px; trên mực dùng chanh.

**Ánh xạ variant của code ở Dashboard BTC và Quản trị Tingee** (người dùng chốt 15/12). Trong `app/(dashboard)/**` và `app/(admin)/**`, mọi `Button` đang dùng variant mặc định của code (`primary-on-light`) hoặc ghi rõ `primary-on-light`, kể cả `ConfirmDialog confirmVariant="primary-on-light"`, **thành `button-primary`** (chanh, chữ mực): đổi `variant` trong JSX sang `primary`, là thay đổi lớp giao diện được phép. Variant khác giữ ánh xạ.

| Variant của code | Component | Ví dụ đã kiểm trong code |
|---|---|---|
| mặc định, `primary-on-light` | `button-primary` | "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi", "Lưu"/"Thêm" trong Dialog Hạng vé và câu hỏi, "Mở lại", "Requeue", "Mở khóa" (nút xác nhận trong Dialog), "Liên kết tài khoản ngân hàng" |
| `secondary` | `button-secondary` | "Lưu nháp", "Sửa", "Xóa", "Lưu" giới hạn Vé/Đơn |
| `ghost` | `button-ghost` | "Quay lại" của wizard, "Bỏ lọc" |
| `link` | `text-link` | — |
| `destructive` | `button-destructive` | — |

`button-ink` chỉ còn cho hành động mạnh thứ hai theo spine (Người mua: "Thanh toán", "Mua lại"; `landing-cta`; nút `purchase-bar` tối); biến `--btn-on-light-*` vẫn mang giá trị `button-ink` cho các chỗ ngoài hai bề mặt này còn dùng `primary-on-light`.

- **Focus của nút chanh ngoài khối chanh** (Dashboard, Quản trị, Dialog): vòng là `--ring` mặc định của nền (`{colors.focus}`, tối `{colors.focus-dark}`); ở chế độ tối vòng cùng màu nút nhưng lệch 3px nên đứng trên dải nền, đọc như một viền tách. **Không** dùng `{colors.focus-on-brand}` ở đây (1.04 trên nền tối); vòng đó chỉ cho phần tử nằm **trong** khối chanh (`data-surface="brand"`). Tỉ lệ ở § Colors › Tương phản đã kiểm.
- Cỡ: sm `{spacing.control-height-sm}` (40, như `size="sm"` = `h-10` của code, gần vùng chạm khuyến nghị 44; mock vẽ 38: dựng 40) + `{typography.button-sm}`; lg `{spacing.control-height-lg}` (landing).
- Trạng thái: hover sẫm hơn khoảng 8% `[ASSUMPTION]`, nhấn `scale(.98)`, disabled `opacity .4`. Đang xử lý: giữ kích thước, thay nhãn bằng spinner.

### Người mua

- **site-header**: logo theo nền. Bên phải: nút icon `{spacing.icon-button}` tròn viền 1px (đổi giao diện) + `button-secondary` sm, đúng các nút code đang có. Nút Chia sẻ ở header của mock: không dựng (cần hành động mới; N6). **Từ 29/12/2026 luồng mua vé (trang Sự kiện, Checkout, Trang Đơn, `/xem-ve`; layout `(buyer)`) không có header: không wordmark, không "Đăng nhập", không nút đổi giao diện; `site-header` chỉ còn ở layout `(public)` (đăng nhập, đăng ký, đồng ý, chính sách, Báo cáo Sự kiện), `/btc`, Landing, Dashboard, Quản trị.**
- **event-hero** (một khối mỗi trang; [mock 2a–2c](mockups/direction-ink.html)):
  - `ink-block` padding `{spacing.block-inset-mobile}`.
  - Ảnh (màu gốc, bo `{rounded.lg}`; không có ảnh thì nền `duotone-image`) cao 210px trên mobile; trên desktop chiếm nửa trái, cao tối thiểu 440px. Tag loại Sự kiện của mock: không dựng (cần trường dữ liệu mới; Q4).
  - Eyebrow chanh; tiêu đề có phần mảnh xuống dòng.
  - Meta `{typography.body-sm}`, icon trong tròn chanh 22px; địa chỉ gạch dưới chanh 2px.
  - Hàng BTC ngăn bằng đường `{colors.ink-border}`: avatar chanh, tên, `button-outline` "Chia sẻ".
- **ticket-tier-row**: trái là tên, giá, tình trạng chỗ (`{typography.caption}` muted); phải là stepper. Trên desktop thẻ nằm trong panel trắng nên nền thẻ là `{colors.page}`. Trạng thái:
  - **Đang chọn** (số lượng > 0): viền 2px màu chữ.
  - **Sắp hết**: "Còn 6 vé" màu ô-liu, 700.
  - **Hết vé** (`ticket-tier-row-unavailable`): nền trong suốt, viền đứt; tên và giá muted, giá gạch ngang 2px. Pill "Hết vé" (sunken) thay stepper.
  - **Chưa mở bán**: như Hết vé nhưng giá **không** gạch. Nhãn hai dòng "Chưa mở bán / mở 18:00 · 16.12". "Đã đóng bán" cùng kiểu.
- **quantity-stepper**:
  - Track pill padding 4. Nút tròn surface; số 16px 600, tabular.
  - Nút "+" khi còn tăng được: nền mực, glyph chanh. Tối: nền `{colors.text-dark}`, glyph `{colors.page-dark}`, không để glyph chanh trên nền sáng (1.05).
  - Nút hết bấm được: mất nền đậm, glyph muted `[ASSUMPTION]`.
- **purchase-bar** ([mock 2a/2b](mockups/direction-ink.html); ở Checkout: [key-checkout](mockups/key-checkout.html) C1 sáng, C2 tối, C3 desktop):
  - Dưới `lg`: nổi dính đáy, cách hai mép `{spacing.block-inset-mobile}`.
  - Mang `data-surface="ink-brand"` (§ Colors › Biến có phạm vi).
  - Sáng: khối mực. Trái: "2 × Vé thường" (caption, `{colors.ink-muted}`) và tổng chanh. Phải: `button-primary` cao `{spacing.control-height-bar}`. Vòng focus `{colors.focus-on-ink}`.
  - **Tối: đảo thành khối chanh**, chữ và tổng `{colors.on-brand}`, nút `button-ink`, vòng focus `{colors.focus-on-brand}`. Không có chữ hay vòng chanh trên thanh chanh.
  - Từ `lg`: nằm tĩnh trong panel "Chọn vé" (Trang Sự kiện) hoặc trong luồng ngay dưới dòng Chính sách dữ liệu (Checkout).
- **Checkout** ([key-checkout](mockups/key-checkout.html) C1–C3). Cấu trúc như code (`app/(buyer)/e/[slug]/checkout/page.tsx`), một cột:
  - Đầu trang: tên Sự kiện là một dòng `{typography.body-sm}` muted **trên** thẻ `<h1>` "Tóm tắt Đơn" (`{typography.h2}`). Không có khối mực tóm tắt Sự kiện, không ảnh.
  - `checkout-summary`: thẻ sáng `surface`, hairline, `{rounded.xl}`. Bên trong: tiêu đề "Vé đã chọn" (`{typography.title}`) + `text-link` "Sửa lựa chọn"; mỗi Hạng vé một dòng ngăn hairline; chân thẻ "Tổng · N vé" (caption muted) và tổng `{typography.total}` tabular.
  - Form Người mua: `input`, nút chọn, lỗi tại trường như § Dùng chung.
  - **Khối mực duy nhất của Checkout là `purchase-bar`.** Không có `payment-summary`, `recipient-trust-block`, `reassurance-line` ở Checkout: ba khối này chỉ ở Trang Đơn chờ thanh toán.

### Thanh toán & Vé

([key-checkout](mockups/key-checkout.html) P1: Trang Đơn chờ thanh toán; [key-order-success](mockups/key-order-success.html): Trang Đơn Thành công.)

- **payment-summary** (Trang Đơn chờ thanh toán, `order-payment`):
  - `ink-block` căn giữa chứa "Số tiền cần trả" (`{colors.ink-muted}`), số tiền chanh `{typography.figure-lg}`, `countdown-chip` "Giữ chỗ còn mm:ss", "Mã Đơn" + mã `{typography.code}`. Không hiện QR thanh toán.
  - **"Thanh toán" là `button-ink`** (code: variant `primary-on-light`, nay nhận giá trị `button-ink`), rộng hết cột, **nằm ngoài khối mực**.
  - Thứ tự trên xuống như code: tên Sự kiện → `payment-summary` → `recipient-trust-block` → link "Chính sách hoàn vé" → dòng trạng thái → "Thanh toán" → cuối màn "Tickee không giữ tiền của bạn".
- **recipient-trust-block** (chỉ ở Trang Đơn chờ thanh toán): thẻ surface, ô icon mực 40px chứa khiên chanh, chữ nhấn `{typography.title}`.
- **reassurance-line** (chỉ ở Trang Đơn chờ thanh toán; thay dòng chờ khi chờ lâu): `ink-block` nhỏ padding 14, icon khiên chanh, câu của code "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại.". `recipient-trust-block` ngăn nó với `payment-summary`, nên hai khối mực không liền nhau.
- **order-success-head** (đầu màn Trang Đơn Thành công `shown`, `email`, `pending`, và màn "Sự kiện đã kết thúc"; [key-order-success](mockups/key-order-success.html) khung 2, 3): **giữ khối mực của code** (`order-success.tsx`), chỉ đổi token.
  - `ink-block` căn giữa, padding 20: wordmark trên mực; icon 24px chanh trong tròn 48px nền `{colors.ink-border}` (tích; `email` là thư; màn đã kết thúc không có icon như code).
  - Tên Sự kiện `{typography.body-sm}` `{colors.ink-muted}`; thẻ `<h1>` dùng `{typography.h2}` `{colors.ink-foreground}`; dòng email `{typography.body-sm}` `{colors.ink-muted}`.
  - Ở `shown`, khối chừa đáy để **thẻ Vé đầu đè 30px** lên mép dưới (như code).
  - Không dùng thanh chanh ở màn này; khung 1 và 4 của mock còn vẽ thanh chanh: không dựng.
- **ticket-card** ([key-order-success](mockups/key-order-success.html) khung 1 sáng, khung 4 tối, trừ thanh chanh đầu màn). **Chỉ vẽ dữ liệu `TicketCard` đang nhận**: tên Sự kiện, Hạng vé, "Vé k/N", giờ, Người mua (Thành công), địa điểm và badge trạng thái (chỉ `/xem-ve`, khi code truyền), Mã QR vé. **Không** lớp ảnh Sự kiện, **không** lưới meta 2 cột, **không** dòng mã Vé: Đơn và Vé không có các trường đó.
  - **Cuống**: `ink-block` padding 18×20. Nền là mực trơn, hoặc lớp fallback không ảnh của `duotone-image` (gradient `{colors.duotone-mid}` → `{colors.ink}` + halftone) ở `opacity ≤ .15` (`ticket-card.stub-image-max-opacity`), `aria-hidden`, không nhận chuột; tương phản như mực trơn (§ Colors › Tương phản đã kiểm). Trên xuống: eyebrow chanh = giá trị "Thời gian" (chuỗi helper, viết hoa bằng CSS); tiêu đề = tên Sự kiện `{typography.display-xs}`, có phần mảnh khi tên có " — "; dòng "{Hạng vé} · Vé k/N" (`{typography.label}`, "· Vé k/N" `{colors.ink-muted}`, tabular); meta một cột "Người mua" (nhãn caption viết hoa `{colors.ink-muted}`, giá trị `{colors.ink-foreground}` 600), thêm "Địa điểm" khi code truyền.
  - **Răng cưa và lỗ bấm**: như § Shapes.
  - **Vùng QR** (nền surface): nhãn "Mã QR vé · đưa cho CTV ở cổng" (`{typography.label}` muted) **trên** `qr-plate`. Không có dòng mã hay hàng Người mua dưới QR. Đơn nhiều Vé thì các Vé xếp dọc như code, không chấm phân trang hay vuốt.
  - **Vé đầu đè 30px lên `order-success-head`**: hai mảng mực chạm nhau trong dải 30px; ở chế độ sáng vỏ thẻ giữ hairline `{colors.border}` của trang làm mép vé `[ASSUMPTION]`. Đây là ngoại lệ duy nhất của quy tắc "khối mực cách nhau bằng mảng sáng".
  - Chế độ tối: vỏ có viền 1px, cuống `{colors.ink-dark}` viền `{colors.ink-border}`, tấm QR vẫn trắng. Vé đầu đè lên `order-success-head` có thêm **viền tách 3px màu `{colors.page-dark}`** quanh vỏ (`box-shadow: 0 0 0 3px`), chỉ CSS. Viền đọc như một rãnh cắt tối hơn, không phải đường biên đạt 3:1; mép vé là trang trí, không mang thông tin, nên không thuộc SC 1.4.11.
  - **Đã check-in** (`/xem-ve`): cuống `saturate(.2)`, QR `opacity .18`. `ticket-stamp` (pill mực, chữ chanh, xoay −8°) đặt giữa tấm QR; badge "Đã check-in" tone theo code (neutral) trên thẻ, giờ chỉ khi dữ liệu có (N9); không có nút "Tải ảnh Story".
- **qr-plate**: QR đen trên tấm trắng mọi chế độ, cạnh tấm tối thiểu `{spacing.qr-plate}` (224px). Code vẽ ảnh 200px + đệm 2 × `{spacing.qr-plate-padding}` = 228px: đạt, giữ.

### Soát vé

([key-checkin](mockups/key-checkin.html): khung 1 đang quét, 2 `OK`, 3 `ALREADY`, 4 `INVALID`, 5 `RECENT`, 6 Tra tay.)

- **scanner-screen**: **luôn nền `{colors.ink}`**. Layout `(checkin)` đặt `data-theme="dark"` cục bộ, để component con lấy token tối (trùng giá trị với token mực), rồi phủ nền mực `[ASSUMPTION]`. Nội dung portal (`manual-lookup`, `scan-result-overlay`) nằm ngoài layout nên **tự mang** `data-theme="dark"` (§ Colors › Portal của Màn quét). Tên Sự kiện `{typography.h3}`. Header chỉ có "Đã check-in k/N" (nhãn caption `{colors.ink-muted}`, số `{typography.total}` tabular); `checkin-progress` theo Hạng vé không ở màn này mà ở tab Check-in của Sự kiện.
- **scanner-viewport**: khung ngắm vuông viền chanh 3px; camera ngoài khung phủ `{colors.scan-aim-dim}` (đen 28%). "Tra tay" là `button-outline` trên mực (viền và chữ `{colors.ink-foreground}`); code đang dùng `secondary`, nền surface thành mảng trắng lạc trên mực nên đổi biến thể. `offline-banner` dính trên cùng.
- **scan-result-overlay**: phủ toàn màn, icon 128px (`size-32`), mỗi nhóm một hình. Âm thanh, tự đóng và chạm để đóng theo EXPERIENCE.md. **Kênh liếc chính là độ sáng + sọc + hình icon + tiêu đề; màu là kênh phụ**, để CTV (cộng tác viên soát vé) mù màu đỏ-lục vẫn tách được "cho vào" và "dừng lại". Chỉ đổi lớp trình bày theo `data-tone` đang có (`success` · `neutral` · `danger`); `ScanTone` và ánh xạ trong `lib/checkin/scan-view.ts` giữ nguyên.
  - **Tiêu đề** `{typography.scan-result}` 40/44, cỡ lỏng `clamp(32px, 10vw, 40px)`, `hyphens: none`, `overflow-wrap: normal` (thay `wrap-break-word` trên tiêu đề). Đo với Bricolage 800: ở 48px "Bạn vừa check-in" rộng 363px > 334px khả dụng ở màn rộng 390px (trừ padding 28 × 2) nên gãy "check-/in", và "Vé không hợp lệ" chạm đúng 334px; ở 40px "Bạn vừa check-in" còn 306px, xuống dòng ở dấu cách trước "Vé này". `10vw` giữ tỉ lệ đó tới 320px. Không đổi chuỗi (`lib/checkin/scan-view.ts` không sửa).
  - `scan-result-valid` (`data-tone="success"`, `OK`): nền sáng trơn `{colors.scan-valid}`, chữ và icon `{colors.scan-foreground}`, tích tròn.
  - `scan-result-invalid` (`data-tone="danger"`, `INVALID`): nền đỏ tối `{colors.scan-invalid}` phủ sọc 45° `{colors.scan-stripe}` bước 24px toàn màn, chữ, icon và viền nút "Chạm để quét tiếp" `{colors.on-scan-invalid}`, X trong bát giác. Mang `data-surface="scan-stop"`.
  - `scan-result-used` (`ALREADY`): **cùng hình với `scan-result-invalid`** (đỏ tối, sọc, X bát giác) vì code gộp cả hai vào tone `danger` (PRD FR-27/28 "báo đỏ"); khác ở tiêu đề "Đã check-in" và dòng giờ, người quét lần trước. Hổ phách và đồng hồ trong tam giác là Q1: đề xuất đổi PRD, không dựng.
  - `RECENT` ("Bạn vừa check-in Vé này", tone `neutral`): nền `{colors.ink-foreground}`, chữ và icon i tròn 128px `{colors.ink}`, như khung 5 của mock; vẫn `[ASSUMPTION]`, chưa có token riêng (EXPERIENCE A2, N2).
- **manual-lookup**: Sheet tối (`SheetContent` mang `data-theme="dark"`), ô tìm tự focus, kết quả gồm tên `{typography.title}` và meta caption. **"Check-in" là `button-primary`** (nền `{colors.brand-dark}`, chữ `{colors.on-brand}`); code đang dùng `primary-on-light`; nếu giữ nguyên, nút sẽ thành `button-ink` bản tối (nền sáng), nên đổi biến thể.

### Dashboard BTC & Quản trị Tingee

([key-btc-overview](mockups/key-btc-overview.html): khung 1 desktop 30 ngày, 2 BTC chưa có Đơn, 3 mobile 7 ngày + `bottom-tab-bar`, 4 hàng KPI tối 90 ngày. [key-btc-orders](mockups/key-btc-orders.html): Đơn hàng BTC, khung 1 lọc theo Sự kiện + trang 2/13, 2a/2b focus chip và nút trang, 3a/3b mobile, 4a không khớp bộ lọc, 4b BTC mới, 5 tối. [key-event-wizard](mockups/key-event-wizard.html): khung 1 bước "Thông tin" lỗi tại ô, 2 "Hạng vé", 3 "Form mua", 4 mobile "Bước 2/4", 5 stepper tối. [key-admin](mockups/key-admin.html): khung 1 tab Báo cáo, 2a "Hủy Sự kiện?" (Story 7.5), 2b "Khóa Sự kiện hoặc BTC?", 3 chi tiết báo cáo, 4 rỗng, 5 tối.)

- **dashboard-topbar**: padding ngang 24. Nội dung đúng `SiteHeader compact` của code.
  - Trái: wordmark (icon chanh, chữ `{colors.ink-foreground}`). **Không breadcrumb** (giữ như code; mock khung 1 còn vẽ breadcrumb, không dựng).
  - Phải: menu tài khoản là `button-ghost` sm trên mực: icon người (lucide `CircleUserRound`) + email (không có thì số điện thoại), cắt `truncate`; **không avatar chanh**. Khách (chưa đăng nhập, ví dụ `/me` lỗi): link "Đăng nhập" kiểu `button-outline` sm trên mực (nền trong, viền 1.5px và chữ `{colors.ink-foreground}`, hover `{colors.ink-border}`), không `button-secondary` như header sáng (12.14-b). Menu tài khoản mở từ topbar portal ra ngoài khối nên theo theme của app. Nút đổi giao diện là nút icon tròn `{spacing.icon-button}`, viền 1px `{colors.ink-border}`, **sát mép phải** như code. Số dư Token của mock: không dựng (cần fetch mới; Q3).
  - Quản trị Tingee: topbar như trên (code dùng cùng `SiteHeader`, nằm trong cột `max-w-6xl`; restyle cho thanh mực tràn ngang, nội dung thẳng cột 1152); nhãn "Quản trị Tingee" giữ ở eyebrow của page-heading như code, không thêm vào topbar. **Không sidebar**, không `bottom-tab-bar` ([key-admin](mockups/key-admin.html) khung 1, 5).
- **dashboard-sidebar**: viền phải 1px, padding 18×14.
  - Mục nav pill, `{typography.body-sm}` 500, icon lucide muted, hover `{colors.hover}`.
  - **Mục đang chọn: pill chanh, chữ và icon mực, 700.** Chanh trên trắng chỉ 1.31:1, nên còn nhận diện bằng chữ đậm và `aria-current`.
  - Ở `md`–`lg` sidebar chỉ còn icon, không có chữ đậm: ở chế độ sáng mục đang chọn thêm **viền mực trong 2px** (`{colors.text}`, 18.85 so với `{colors.surface}`), giữ nền chanh (12.14-b, Quyết định 1). Từ `lg` và ở chế độ tối không đổi.
  - Đếm "Cần xử lý" (`nav-badge`): pill mực chữ chanh. Tối: nền `{colors.hover-dark}`, viền 1px `{colors.input-border-dark}`, chữ chanh; không dùng `ink-dark`, trùng nền sidebar.
  - Nút "Quét vé" dưới nav của mock: không dựng (cần lối vào điều hướng mới; Q2). Quét vé vẫn chỉ ở `bottom-tab-bar` như `NAV_SECTIONS`.
- **organization-switcher**: padding 10×12; ô logo BTC 34px nền sunken; tên `{typography.label}`, vai trò caption muted. Owner chỉ có một BTC và không có Sự kiện được giao thì không hiện (không có gì để đổi; 29/12/2026).
- **bottom-tab-bar** (dưới `md`): mực; mục đang chọn có pill chanh làm nền phía sau icon mực `[ASSUMPTION]`.
- **page-heading**: eyebrow `{typography.eyebrow}` muted như code ("Quản trị Tingee", "Ban tổ chức"…). Ở Dashboard BTC, từ 29/12/2026 chỗ eyebrow là **breadcrumb** cùng kiểu chữ: "{Tên BTC} › {Trang}", chi tiết Sự kiện "{Tên BTC} › Sự kiện › {Tên Sự kiện}" (thêm "› Thiết lập" ở trang Thiết lập); mục bấm được gạch chân khi hover, mục cuối là trang hiện tại màu `text`, dấu ngăn là icon `aria-hidden`; `nav` tên "Đường dẫn".
  - Tiêu đề `{typography.h1}` có phần mảnh; **dưới `md` thu về `{typography.h2}`** (`page-heading.title-mobile`), giữ `wrap-break-word` của code. Lý do: thẻ `<h1>` là tên Sự kiện ở wizard và chi tiết báo cáo; ở màn rộng 390px (rộng chữ 358px) tên dài như "Giải Pickleball CLB ABC — Mùa đông 2026" ở 40px chiếm 3–4 dòng, ở 28px còn 2–3 dòng (ước lượng, `[ASSUMPTION]`).
  - Hàng meta (badge + `body-sm` muted) và nút bên phải chỉ khi trang đang có; nút phụ `button-secondary` sm, nút chính `button-primary` sm.
  - Tổng quan BTC: `segmented-control` khoảng thời gian nằm bên phải tiêu đề.
- **stat-card**: cao tối thiểu 150.
  - Nhãn muted. Giá trị tabular, đơn vị ("/ 240") ở `display-light` 24px muted.
  - Chân thẻ: caption, `progress-bar` hoặc `text-link`.
- **stat-card-revenue**: `ink-block`, số chanh. Chỉ một thẻ mỗi màn, ô đầu, rộng nhất. Chế độ tối: surface tối có viền, số vẫn chanh.
- **revenue-chart**:
  - Card: tiêu đề `{typography.title}` ("Doanh thu theo ngày"), **không phụ đề khoảng ngày**. Dưới tiêu đề là câu nhắc của code "Rê chuột hoặc chạm vào cột để xem từng ngày." (`{typography.caption}` muted, `aria-hidden`). `segmented-control` khoảng thời gian (7/30/90 ngày) nằm cạnh page-heading và áp cho cả trang, không nằm trong card. Vùng vẽ cao 230px; trục y caption muted căn phải.
  - Đường đáy 1.5px màu `{colors.chart-axis}`; lưới hairline.
  - Cột chanh bo hai góc trên, mép trên 2px mực (`inset 0 2px 0`). Cột đang trỏ có viền mực 2px bao quanh, nhãn ngày đậm.
  - Tooltip mực padding 10×14, giá trị `{typography.h3}` chanh.
  - Chế độ tối: cột không cần mép.
  - Chỉ một chuỗi; so sánh dùng `chart-bar-muted` có mép.
- **"Đơn gần đây"** (Tổng quan BTC, Tổng quan Sự kiện): card có `text-link` "Xem tất cả Đơn" ở đầu card, **không mũi tên**. Mỗi hàng giữ trường của code (Tổng quan BTC: Người mua, mã Đơn · Sự kiện · số Vé · giờ caption muted), số tiền tabular + `status-badge` Đơn tone như code (Chờ thanh toán warning, Cần xử lý danger, Hết hạn neutral; § Dùng chung).
- **wizard-stepper** (`components/tickee/wizard-stepper.tsx`; [key-event-wizard](mockups/key-event-wizard.html) khung 1–3, 4 dưới `md`, 5 tối):
  - Từ `md`: vòng tròn 28px chứa số `{typography.label}` `tabular-nums` (như `text-label` của code) + tên bước `{typography.caption-strong}`; tên bước hiện tại `{colors.text}`, các bước khác `{colors.muted}`.
  - **Bước hiện tại**: nền `{colors.ink}`, số `{colors.ink-accent}`. **Tối: nền `{colors.brand-dark}`, số `{colors.on-brand}`**. Code đang tô vòng bằng `bg-btn-on-light`, ở tối thành nền sáng `text-dark` chứ không phải chanh, nên vòng hiện tại **cần lớp riêng** (ví dụ selector `[data-slot="wizard-stepper"] [data-state="current"]` trong `globals.css`), chỉ CSS; không đổi `data-state`, `aria-current`.
  - **Bước xong**: vòng nền tô nhạt `{colors.success-bg}` + icon tích 16px `{colors.success}` (tối `success-bg-dark` / `success-dark`), như `bg-success-subtle text-success-text` của code; chữ "(đã xong)" `sr-only` giữ.
  - **Bước sắp tới**: nền `{colors.sunken}`, số `{colors.muted}`.
  - Nối các bước bằng hairline 1px `{colors.border}` rộng 24 (40 từ `lg`), như code.
  - **Dưới `md`**: code thay hàng vòng tròn bằng **một dòng "Bước k/N · Tên bước"** (`aria-current="step"`), `{typography.label}` `{colors.text}`, không vòng tròn ([key-event-wizard](mockups/key-event-wizard.html) khung 4).
- **radio-filter** (radio native trong `fieldset`, như code; [key-admin](mockups/key-admin.html) khung 1, 2b; [key-event-wizard](mockups/key-event-wizard.html) khung 3, 5). Dùng cho mọi radio của Dashboard và Quản trị: bộ lọc "Chờ xử lý / Tất cả" của tab Báo cáo, chọn đối tượng trong "Khóa Sự kiện hoặc BTC?", và radio của bản xem trước Form mua. Không đổi thành chip hay `segmented-control` (cấu trúc là của code).
  - Hàng: nhãn `{typography.body}`, vùng chạm cao ≥ 44px (`min-h-11` của code), khoảng 8px dọc · 16px ngang; `legend` giữ như code (bộ lọc: `sr-only`).
  - Vòng 20px, chỉ CSS trên `input` (`appearance: none` + viền + chấm bằng `radial-gradient`): chưa chọn viền 1.5px `{colors.input-border}` nền `{colors.surface}`; chọn viền 2px `{colors.text}` + chấm 10px `{colors.text}`; tối tự thay `-dark`.
  - **Tắt** (đối tượng "Đang bị khóa"): viền `{colors.border}`, nền `{colors.sunken}`, nhãn giữ màu chữ, dòng lý do `{typography.body-sm}` muted bên dưới như code.
  - **Xem trước** (radio `disabled` của Form mua ở wizard): viền `{colors.input-border}` nền `{colors.sunken}`, nhãn `{colors.text}`, **không** `opacity .4`: bản xem trước phải đọc được như Người mua sẽ thấy.
- **Wizard tạo, thiết lập Sự kiện** ([key-event-wizard](mockups/key-event-wizard.html)). Cấu trúc như code (`event-wizard.tsx`, `ticket-types-editor.tsx`, `purchase-form-editor.tsx`):
  - Hàng hành động: "Quay lại" `button-ghost` bên trái (từ bước 2); bên phải "Lưu nháp" `button-secondary` + "Tiếp" **`button-primary`**. "Thêm Hạng vé", "Thêm câu hỏi" là `button-primary` sm; "Sửa", "Xóa", "Lên", "Xuống" `button-secondary` sm (tắt: `opacity .4`).
  - Ô ảnh bìa (`event-image-picker`) hiện **ảnh gốc**; wizard **không có bản xem trước ảnh** nên không có `duotone-image` ở đây.
  - Hàng Hạng vé: tên (`{typography.body}` 600), "giá · số suất", dòng giờ bán "Bán từ … đến …" (`{typography.body-sm}` muted tabular). Hạng vé chưa tới giờ mở bán **không có badge "Chưa mở bán"** trong code: chỉ dòng giờ bán nói điều đó; dựng như vậy.
  - Thẻ "Xem trước" ở trình sửa Form mua (29/12/2026, Mason yêu cầu): khác màu và nổi lên so với hai thẻ bên cạnh. Khung `{colors.ink}` (tối: `hover-dark`, sáng hơn thẻ một bậc) bo `{rounded.2xl}` đệm 12, chữ `ink-foreground` / `ink-muted`, có bóng đổ `0 24px 48px -16px` (ngoại lệ có chủ đích của "phẳng, không bóng"); bên trong là "màn hình" nền `{colors.surface}` bo `{rounded.xl}` đệm 20 chứa form.
  - Bản xem trước Form mua: chỉ để xem (không nhận chuột, không chọn chữ, ngoài thứ tự Tab); ô nền `sunken` viền `input-border`, radio theo `radio-filter` › Xem trước. Năm trường mặc định như Checkout: Họ tên, Số điện thoại, Email, Giới tính (Nam, Nữ), Tuổi (ô hẹp) (N14 đã xử lý 29/12/2026).
- **needs-action-row**: badge warning, mã `code-sm`, Người mua, số tiền tabular; số tiền lệch màu danger.
- **checkin-progress** (tab Check-in của Sự kiện, như code; **không** ở Màn quét, nơi chỉ có "Đã check-in k/N"): mỗi Hạng vé một hàng: tên, "87 / 170" tabular, `progress-bar`.
- **filter-chip** (chip trạng thái của danh sách Đơn: Đơn hàng BTC và tab Đơn; `order-filter-chip` của code; [key-btc-orders](mockups/key-btc-orders.html) khung 1, 2a, 3a, 5).
  - Pill cao 40px từ `md`, 44px dưới `md` (như code), padding 0 10px, khoảng giữa chip **8px** (code `gap-1` → 8px), `{typography.label}`.
  - Tắt: nền `{colors.sunken}`, chữ `{colors.text}`. Hover: nền `{colors.border}` (tối `{colors.hover-dark}`); không dùng `{colors.hover}` vì trùng `sunken`.
  - Bật (`aria-pressed="true"`): nền `{colors.ink}` chữ `{colors.ink-foreground}` 700 + icon tích 16px trước nhãn (như code); tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`. Giống mục chọn `segmented-control`.
  - Pill số: cao 20, rộng tối thiểu 20, padding 0 6px, `{typography.caption-strong}` tabular; nền `{colors.surface}` chữ `{colors.muted}`; khi đếm bằng 0, số dùng nét 400. Trên chip bật: nền `{colors.ink-border}` chữ `{colors.ink-foreground}` (tối nền `{colors.on-brand}` chữ `{colors.brand-dark}`).
  - Dưới `md` một hàng cuộn ngang như code.
- **page-size-select** ("Mỗi trang"; `<select>` native của code, không đổi sang popover): như `input` nhưng cao 40, rộng 76: nền `{colors.surface}`, viền 1px `{colors.input-border}`, `{rounded.sm}`, `{typography.body}` 16px tabular, chevron 16px `{colors.muted}` bên phải (`appearance: none`). Nhãn "Mỗi trang" `{typography.caption}` `{colors.muted}` đứng trước.
- **pagination** (chân `data-table`, `components/tickee/pagination.tsx`; [key-btc-orders](mockups/key-btc-orders.html) khung 1, 2b, 3b):
  - Hàng chân ngăn bảng bằng hairline, padding 12×20. Trái: "Hiển thị 21–40 trong 128 Đơn" `{typography.body-sm}` muted tabular. Phải: `page-size-select`, rồi nút trước · số trang · sau.
  - Nút trang là `button-secondary` tròn 40×40, `{typography.label}` tabular, khoảng giữa nút **8px** (code `gap-1` → 8px). Trang đang xem (`aria-current="page"`) **giống mục chọn `segmented-control`**: nền `{colors.ink}` chữ `{colors.ink-foreground}` 700 (tối `{colors.brand-dark}` / `{colors.on-brand}`), không viền riêng.
  - Nút trước ở trang đầu và nút sau ở trang cuối: `opacity .4`, **vẫn giữ chỗ**. "…" `{colors.muted}`, rộng 24, `aria-hidden`.
  - Dưới `sm`: chữ "Trang k/N" (`{typography.label}` tabular) thay dãy số, như code.
- **Đơn hàng BTC** ([key-btc-orders](mockups/key-btc-orders.html)); tab Đơn của Sự kiện dùng cùng bộ phận.
  - Hàng công cụ cùng card với bảng: `filter-chip` (hàng 1), rồi ô tìm `input` 44 có icon kính lúp + nút "Xóa ô tìm" khi có chữ, "Tìm" `button-secondary` 44, ô chọn "Tất cả Sự kiện" (`<select>` native như `input`, 44, rộng 256 từ `md`), "Bỏ lọc" `button-ghost` 44 chỉ khi đang lọc.
  - Bảng theo `data-table` (không hover hàng, dòng phụ Cần xử lý màu warning), chân là `pagination` + `page-size-select`.
  - Không thêm cột, nút hay bộ lọc nào ngoài code.
- **Quản trị Tingee** ([key-admin](mockups/key-admin.html)). Layout một cột, không sidebar (§ Layout & Spacing).
  - `/admin`: page-heading, `tabs` gạch chân (Tạm ngừng bán · Dead-letter · Báo cáo), mỗi tab là card chứa `data-table`; tab Báo cáo có `radio-filter` "Chờ xử lý / Tất cả" trên bảng; rỗng là `empty-state` trong card, không nút.
  - `/admin/bao-cao/{eventId}`: "Quay lại" `text-link` có mũi tên; thẻ "Xử lý báo cáo" (`status-badge` + dòng đếm `{typography.body-sm}` muted tabular, "Đánh dấu đã xử lý" `button-secondary`, "Khóa" và "Hủy Sự kiện" `button-destructive`); hai `key-value-card` "Sự kiện", "BTC"; card bảng "Báo cáo" và "Nhật ký khóa".
  - Nút đang dùng `primary-on-light` là `button-primary`: "Mở lại", "Requeue" trong bảng (sm); nút xác nhận "Mở lại", "Requeue", "Mở khóa", "Đánh dấu đã xử lý" trong hộp (rộng hết).
- **key-value-card** (thẻ `dl` của chi tiết báo cáo, code `Card` + `Row` trong `event-report-detail.tsx`; [key-admin](mockups/key-admin.html) khung 3):
  - Thẻ `{colors.surface}` hairline `{colors.border}`, `{rounded.xl}`, padding `{spacing.card-padding}`; tiêu đề `{typography.title}`.
  - Mỗi cặp là cột: `dt` `{typography.body-sm}` `{colors.muted}`, cách 4px trên `dd` `{typography.body}` (`wrap-break-word`); các cặp cách nhau `{spacing.stack}`. Trong `dd` có thể có `status-badge` danger "Bị khóa", giờ tabular và `text-link` (đường dẫn công khai, mở tab mới như code).
  - Nút của thẻ ("Mở khóa Sự kiện", "Mở khóa BTC") `button-secondary` dưới danh sách.

### Landing

([mock 1](mockups/direction-ink.html))

- **landing-header**: phẳng trên nền trang, cao 84px. Liên kết `body-sm` 500. Bên phải giữ đúng nội dung code hiện có (`SiteHeader compact`: nút tài khoản + nút sáng/tối), không thêm CTA (EXPERIENCE Q10 còn mở). Header nổi mờ nền của bộ cũ bị thay.
- **landing-hero**: lưới `1.25fr 1fr`, cao tối thiểu 600.
  - Eyebrow chanh. Tiêu đề trộn mảnh–đậm, một từ tô chanh. Đoạn dẫn 18/1.6 `{colors.ink-muted}`, rộng tối đa 560.
  - Nút: `button-primary` lg + `button-outline` lg.
  - Cột phải minh họa sản phẩm (`aria-hidden`): thẻ mini xoay 3°, chip chanh xoay −4°.
- **landing-marquee**: nhãn "Phù hợp với" + dải `tag`. Chuyển động giữ như code hiện tại (chạy vòng, rê chuột thì dừng, giảm chuyển động thì tĩnh), chờ Q9; spine chỉ restyle tag.
- **Ví dụ trang bán vé**: lưới 4 `event-card`, chỉ để minh họa.
  - Ảnh duotone cao 200, thân padding 16×18.
  - Ngày `{typography.eyebrow}` ô-liu, tên `{typography.h3}`, địa điểm caption muted.
  - Chân thẻ: giá + "Còn 70 vé".
- **landing-steps**: 4 thẻ cao tối thiểu 220. Số thứ tự Bricolage 300 64px muted; tiêu đề `h3` ở đáy thẻ. Đúng một thẻ là `ink-block`, số của thẻ đó tô chanh.
- **product-demo** (nếu giữ theo kiến trúc thông tin (IA) cũ): tab `segmented-control` (dưới `sm` lưới 2×2, track bo `{rounded.2xl}`, mục vẫn pill; từ `sm` một hàng pill), khung `ink-block`.
- **landing-stat**: một `ink-block` padding 40×48, 4 cột (gộp 4 thẻ rời của code; restyle, người dùng chốt 15/12). Số chanh, đơn vị `display-light` 28px sáng, mô tả `body-sm` `{colors.ink-muted}`.
- **landing-cta**: khối chanh padding 48×56 (thay `StageBlock` mực cuối Landing của code), `data-surface="brand"`, tiêu đề mực có phần mảnh, `button-ink` cao 60px. Khối rộng hết khung như hero và số liệu; từ `md` tiêu đề bên trái, nút bên phải; dưới `md` xếp chồng, căn trái như code (spec 12.7, Quyết định 4). Tối đa một khối chanh lớn mỗi trang.
- **Footer**: caption muted.

### Chuyển động

Tiết chế: chỉ dùng cho chuyển trạng thái nhanh.
- Hover và nhấn: 120–150ms `ease-out`. Code: easing mặc định của mọi lớp `transition-*` là `ease-out` (`--default-transition-timing-function` ở `globals.css`), thời lượng mặc định 150ms.
- Sheet và Dialog: 200–250ms.
- Toast: 200ms.
- Đổi tab: ≤ 150ms.
- Đổi chế độ màu: không transition; mọi màu đổi cùng lúc với nền (spec 12.14-c, Quyết định 1).
- Popover, dropdown, tooltip: 150ms `ease` của tw-animate, giữ như code (ngoài thang trên).

Thời lượng là `[ASSUMPTION]`. Không thêm parallax, animation lặp hay chuyển động trang trí mới. **Chuyển động đang có trong code là hành vi, giữ nguyên**: animation Landing (marquee chạy vòng, hiện dần khi cuộn, glow, bob, sweep, caret, rise), `product-demo` tự chuyển tab, `ticket-rise` 560ms; gỡ hay rút là Q9 / A8 của EXPERIENCE, chờ người dùng quyết. Vạch `sweep` vẫn quét nhưng phẳng, không bóng phát sáng (spec 12.14-c, Quyết định 2). Kết quả quét hiện ngay. Giữ rule `prefers-reduced-motion: reduce` tắt mọi animation và transition.

## Do's and Don'ts

| Nên | Không nên |
|---|---|
| Chữ mực trên mọi nền chanh | Chữ trắng trên chanh (1.31:1) |
| Chữ thương hiệu trên nền sáng dùng ô-liu `{colors.brand-text}` | Chanh làm chữ hay icon trên nền sáng, hoặc là chỉ báo duy nhất |
| Logo mực trên nền sáng; logo chanh trên mực hoặc ở chế độ tối | Logo chanh trên trắng; đổi hình logo |
| Vòng focus `{colors.focus-on-ink}` trên khối mực, `{colors.focus-on-brand}` trên khối chanh, lấy qua `data-surface` | Vòng ô-liu trên mực (2.86:1); vòng chanh trên chanh (1.00:1) |
| Chữ, tổng, số bước, glyph trên khối chanh ở chế độ tối dùng `{colors.on-brand}` | Để khóa tự thay `-dark` ra chanh trên chanh |
| Chữ phụ trong khối mực là `{colors.ink-muted}` | `{colors.muted}` trong khối mực (2.85:1) |
| Lớp duotone dưới chữ trong cuống vé `opacity ≤ .15` (fallback không ảnh, vì Vé không có ảnh) | Chữ trên ảnh duotone `.55`; thêm ảnh Sự kiện, lưới meta hay mã Vé vào thẻ (không có dữ liệu) |
| Pastel chỉ cho `tag` nhỏ | Pastel làm nền thẻ, section hay bento; pastel mang nghĩa trạng thái |
| Một `event-hero` mỗi trang; khối mực luôn cách nhau bằng mảng sáng. Ngoại lệ duy nhất: vé đầu đè 30px lên `order-success-head` như code | Hai khối mực liền nhau; nhiều hero mực trong một màn; khối mực tóm tắt Sự kiện ở Checkout |
| Dashboard: mực chỉ ở topbar và thẻ Doanh thu; chanh chỉ ở nút chính, mục đang chọn, cột biểu đồ | Khối mực hay chanh trang trí trong Dashboard / Quản trị |
| Nút chính Dashboard / Quản trị là `button-primary` chanh (variant mặc định / `primary-on-light` của code đổi sang `primary`) | Nút chính mực `button-ink` như key-event-wizard, key-admin vẽ; vòng `focus-on-brand` cho nút chanh trên nền thường |
| Chip, nút trang cách nhau ≥ 8px; chip hover nền `{colors.border}` | `gap-1` làm vòng focus đè lên phần tử bên cạnh; hover chip bằng `{colors.hover}` (trùng `sunken`) |
| Quản trị Tingee một cột, chỉ topbar mực | Thêm sidebar hay mục điều hướng cho Quản trị |
| Tối đa một khối chanh lớn mỗi trang | Nền chanh cho section dài hay thân chữ |
| Ảnh thật của Sự kiện hiện màu gốc, `object-cover`; `duotone-image` chỉ làm nền khi chưa có ảnh (29/12/2026) | Ép duotone lên ảnh BTC tải lên; đặt chữ lên ảnh |
| Phân lớp bằng nền + hairline | Bóng, gradient trang trí, glow |
| Pill cho thứ bấm được; khối 28 / thẻ 24 / ảnh trong khối 20 | Bo góc ngoài thang `rounded` |
| `tabular-nums` cho tiền, số vé, giờ, mã | Số không `tabular-nums` (độ rộng không đều) trong bảng hay KPI |
| Trộn 300/800 tối đa một lần mỗi tiêu đề | Bricolage cho thân chữ hoặc viết hoa cỡ lớn |
| Cột biểu đồ chanh có mép mực ở chế độ sáng | Cột chanh trơn trên trắng |
| QR đen trên tấm trắng ở mọi chế độ | Đảo màu QR; QR trên mực hay chanh |
| Soát vé luôn nền mực; "cho vào" sáng trơn, "dừng lại" đỏ tối có sọc, icon 128px hình riêng | Màn quét theo theme sáng; báo kết quả chỉ bằng màu; hổ phách cho "Đã check-in" (Q1, không dựng) |
| Xoay sticker chỉ ở bề mặt Người mua và Landing | Xoay phần tử trong Dashboard |
| Chỉ sửa lớp giao diện `apps/web` ([định nghĩa](EXPERIENCE.md#ràng-buộc-triển-khai)) | Đổi logic, API, contracts, DB, route, thanh toán, phân quyền, điều kiện e2e hay unit test; thêm lối vào điều hướng, fetch, trường dữ liệu; gỡ chuyển động đang có khi chưa chốt |

### Open items

Các điểm này được điền khi viết spine, chưa có quyết định hay mock; cần người dùng xác nhận.

1. `input-border` #898C7D / `input-border-dark` #6A6E60; input bo 12px.
2. `hover-dark` #2B2E22.
3. Hex Soát vé (`scan-valid` #5BD68A, `scan-invalid` #A8122C, sọc mực 35%) và cỡ `scan-result` 40 (lỏng `clamp(32px, 10vw, 40px)`; 48 gãy "check-/in" ở màn rộng 390px) / `scan-detail` 20; `scan-aim-dim` đen 28% theo code. Cách đặt `data-theme="dark"` cục bộ.
4. Token biểu đồ tối (`chart-bar-muted-dark`, `chart-band-dark`, `chart-tooltip-dark`); vạch tab chanh ở chế độ tối.
5. `scrim` 60%; radius checkbox, mục menu, tooltip.
6. `gutter-mobile` 16px; `content-max-landing` 1280px; display dưới `md` thu về `display-sm`; `h1` của page-heading dưới `md` thu về `h2` (số dòng là ước lượng).
7. Ảnh fallback cho duotone; quy tắc xoay vòng pastel.
8. Thời lượng chuyển động mới (hover, sheet, toast). Animation Landing và `ticket-rise` 560ms giữ như code; gỡ hay rút chờ Q9 / A8.
9. Chưa có mock: checkbox, stepper disabled, hover nút chanh, badge accent, `apple-icon` / ảnh OG.
