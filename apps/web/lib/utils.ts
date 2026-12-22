import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge cần biết các cỡ chữ có tên của Tickee, nếu không `text-label` bị coi là màu và gộp sai với `text-*` màu.
// Danh sách = mọi `--text-*` trong `app/globals.css` (thang "Mực & Chanh" của DESIGN.md › typography). Không có cỡ chữ
// `input`: `--input` là màu viền ô nhập.
//
// Token spacing có tên (`--spacing-*` của `app/globals.css`, DESIGN.md frontmatter `spacing`) đăng ký vào `theme.spacing`
// để lớp của nơi gọi gộp được với lớp token (Story 12.14-a): `cn('p-gutter-mobile', 'p-5')` → `p-5`,
// `cn('h-control-height', 'h-11')` → `h-11`. Thiếu bước này, cả hai lớp cùng ở lại và lớp nào thắng là do thứ tự trong
// CSS: Tailwind xếp lớp cùng thuộc tính theo chữ cái, số và giá trị tùy ý đứng trước. Lớp số, `auto` và `[…]` luôn thua
// lớp token; từ khóa thắng hay thua tùy vị trí chữ cái so với tên token (`h-full` thắng `h-control-height` nhưng thua
// `h-nav-item-height`). Thêm token spacing mới vào `globals.css` thì thêm cả ở đây (`test/utils.test.ts` so hai danh sách).
export const SPACING_TOKENS = [
  'gutter-mobile',
  'gutter-desktop',
  'block-inset-mobile',
  'block-padding-desktop',
  'card-padding',
  'card-padding-sm',
  'stack',
  'grid-gap',
  'grid-gap-wide',
  'section',
  'section-landing',
  'control-height',
  'control-height-sm',
  'control-height-toolbar',
  'control-height-lg',
  'control-height-bar',
  'stepper-button',
  'icon-button',
  'nav-item-height',
  'topbar-height',
  'sidebar-width',
  'tab-bar-height',
  'purchase-bar',
  'buy-panel-width',
  'content-max-landing',
  'content-max-buyer',
  'qr-plate',
  'qr-plate-padding',
  'ticket-notch',
];

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: SPACING_TOKENS,
    },
    classGroups: {
      'font-size': [
        {
          text: [
            'display-xl',
            'display',
            'display-sm',
            'display-xs',
            'display-stat',
            'wordmark',
            'h1',
            'h2',
            'h3',
            'title',
            'body',
            'body-sm',
            'caption',
            'caption-strong',
            'eyebrow',
            'label',
            'button',
            'button-sm',
            'price',
            'total',
            'figure',
            'figure-lg',
            'stamp',
            'code',
            'code-sm',
            'scan-result',
            'scan-detail',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
