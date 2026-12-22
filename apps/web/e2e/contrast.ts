import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

/*
 * Đo tương phản cho test a11y (Story 12.14-b): công thức WCAG 2.x (độ chói tương đối, tỉ lệ (L1 + 0.05) / (L2 + 0.05)),
 * cách đọc màu tính toán của trình duyệt về sRGB 0–255, màu nền đã trộn của phần tử và tổ tiên, màu hệ thống
 * (`forced-colors`) và màu điểm ảnh thật trên ảnh chụp. Số liệu so trong test làm tròn 2 chữ số (`ratio`).
 */

/** Màu sRGB, kênh 0–255; `a` 0–1. */
export type Rgba = { r: number; g: number; b: number; a: number };
export type Rgb = Pick<Rgba, 'r' | 'g' | 'b'>;

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

/** `#RRGGBB` hoặc `#RRGGBBAA` (như frontmatter DESIGN.md). */
export function hex(value: string): Rgba {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
  if (!match) throw new Error(`Không phải mã hex: ${value}`);
  const n = parseInt(match[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: match[2] ? parseInt(match[2], 16) / 255 : 1 };
}

/** Màu `rgb()` / `rgba()` đầu chuỗi (vd. một lớp `box-shadow` tính toán: `rgb(17, 18, 9) 0px 0px 0px 2px inset`). */
export function rgbOf(value: string): Rgba {
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/.exec(value.trim());
  if (!match) throw new Error(`Không đọc được màu: ${value}`);
  const [, r, g, b, a] = match;
  return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) };
}

/** `rgb(r, g, b)` như `toHaveCSS` so (không alpha). */
export const css = ({ r, g, b }: Rgb) => `rgb(${r}, ${g}, ${b})`;

/** Độ chói tương đối WCAG 2.x. */
export function luminance({ r, g, b }: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Tỉ lệ tương phản WCAG 2.x (1–21), không làm tròn. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Tỉ lệ tương phản làm tròn 2 chữ số (`Math.round`), như số ghi ở DESIGN.md. */
export const ratio = (a: Rgb, b: Rgb) => Math.round(contrastRatio(a, b) * 100) / 100;

/** Trộn màu `top` (có alpha) lên nền đặc `bottom` (source-over). */
export function over(top: Rgba, bottom: Rgb): Rgb {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b) };
}

/** Hai màu lệch mỗi kênh không quá `tolerance` (sai số mã hóa ảnh, khử răng cưa). */
export const near = (actual: Rgb, expected: Rgb, tolerance = 3) =>
  Math.max(Math.abs(actual.r - expected.r), Math.abs(actual.g - expected.g), Math.abs(actual.b - expected.b)) <=
  tolerance;

type ColorRead = { property: string; pseudo?: string };

/**
 * Giá trị màu tính toán của các thuộc tính, về sRGB 0–255. `rgb()` / `rgba()` đọc thẳng (giữ đúng kênh của màu bán
 * trong suốt); cú pháp khác (`oklab()` của `color-mix`, `color(srgb …)`) đổi qua canvas 1×1 trong trang.
 */
export async function cssColors(locator: Locator, reads: ColorRead[]): Promise<Rgba[]> {
  return locator.evaluate((el, list) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    return list.map(({ property, pseudo }) => {
      const value = getComputedStyle(el, pseudo ?? null).getPropertyValue(property).trim();
      const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(value);
      if (rgb) {
        const [, r, g, b, a] = rgb;
        return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) };
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { r: r!, g: g!, b: b!, a: Math.round((a! / 255) * 100) / 100 };
    });
  }, reads);
}

/** Một màu tính toán (xem `cssColors`). */
export async function cssColor(locator: Locator, property: string, pseudo?: string): Promise<Rgba> {
  return (await cssColors(locator, [{ property, pseudo }]))[0]!;
}

/**
 * Nền đã trộn dưới phần tử: `background-color` của phần tử và mọi tổ tiên, trộn từ gốc xuống, trên nền trắng của trang.
 * Chỉ tính nền của cây tổ tiên (không tính ảnh, `opacity`, hay phần tử định vị đè lên).
 */
export async function backdrop(locator: Locator): Promise<Rgb> {
  const layers = await locator.evaluate((el) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const out: { r: number; g: number; b: number; a: number }[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const value = getComputedStyle(node).backgroundColor.trim();
      const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(value);
      if (rgb) {
        const [, r, g, b, a] = rgb;
        out.push({ r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) });
        continue;
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      out.push({ r: r!, g: g!, b: b!, a: a! / 255 });
    }
    return out;
  });
  return layers.reverse().reduce<Rgb>((below, layer) => (layer.a === 0 ? below : over(layer, below)), WHITE);
}

/** Thuộc tính so khi kiểm chế độ thường không đổi quanh `forced-colors` (màu, nền, viền, bóng, vòng, cỡ). */
export const PAINT_PROPS = [
  'color',
  'background-color',
  'border-top-color',
  'border-top-width',
  'border-top-style',
  'box-shadow',
  'outline-style',
  'outline-width',
  'outline-offset',
  'width',
  'height',
] as const;

/**
 * Giá trị tính toán (chuỗi) của các thuộc tính, của phần tử hay pseudo-element, đọc sau khi mọi chuyển màu CSS
 * (`transition`) đang chạy trên phần tử và pseudo-element của nó xong (đổi `forced-colors` cũng kích hoạt
 * `transition-colors`). `getAnimations()` tự tính lại kiểu đang chờ nên thấy cả chuyển màu vừa bắt đầu; không chờ
 * `requestAnimationFrame` (đồng hồ giả của Playwright dừng cả nó). Animation khác (vạch tiến độ) không chờ.
 */
export async function computed<P extends string = (typeof PAINT_PROPS)[number]>(
  locator: Locator,
  props: readonly P[] = PAINT_PROPS as unknown as readonly P[],
  pseudo?: string,
): Promise<Record<P, string>> {
  return locator.evaluate(
    async (el, { list, pseudoElement }) => {
      const running = el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition);
      await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
      const style = getComputedStyle(el, pseudoElement ?? null);
      return Object.fromEntries(list.map((name) => [name, style.getPropertyValue(name)]));
    },
    { list: [...props] as string[], pseudoElement: pseudo },
  ) as Promise<Record<P, string>>;
}

/** Màu hệ thống (`Highlight`, `HighlightText`, `CanvasText`, `Canvas`…) trình duyệt đang dùng, đọc qua phần tử tạm. */
export async function systemColor(page: Page, keyword: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.color = name;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, keyword);
}

/**
 * Màu điểm ảnh thật ở tâm ô 1×1 CSS px có góc trên trái (x, y), chụp theo pixel thiết bị (không trộn khi thu nhỏ).
 */
export async function pixel(page: Page, x: number, y: number): Promise<Rgb> {
  const image = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'device', animations: 'disabled' });
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
  return { r: data[i]!, g: data[i + 1]!, b: data[i + 2]! };
}

/** Vùng chụp, tọa độ CSS px trong khung nhìn. */
export type Clip = { x: number; y: number; width: number; height: number };

/**
 * Điểm ảnh thô (RGB, pixel thiết bị) của vùng `clip`, chụp khi phần tử tạm mang thêm khai báo `style` (chuỗi CSS inline;
 * rỗng: như đang hiện), rồi trả lại style cũ. So hai lần chụp cùng vùng để biết khai báo đó có đổi hình hay không, vd.
 * dấu chồng của tiêu đề có bị khung `overflow: hidden` cắt mất không (Story 12.14-c).
 */
export async function regionWith(locator: Locator, style: string, clip: Clip): Promise<Buffer> {
  const previous = await locator.evaluate((el, css) => {
    const target = el as HTMLElement;
    const old = target.style.cssText;
    target.style.cssText = `${old};${css}`;
    return old;
  }, style);
  const image = await locator.page().screenshot({ clip, scale: 'device', animations: 'disabled' });
  await locator.evaluate((el, css) => {
    (el as HTMLElement).style.cssText = css;
  }, previous);
  return sharp(image).removeAlpha().raw().toBuffer();
}

/** Hộp chữ (hộp `Range` của nội dung) của phần tử so với khung `frame` gần nhất, và cao khung; làm tròn px. */
export type TextLayout = { textTop: number; textLeft: number; textHeight: number; frameHeight: number };

const textLayout = (locator: Locator, frame: string) =>
  locator.evaluate((el, selector) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const box = el.closest(selector)!.getBoundingClientRect();
    return {
      textTop: Math.round(text.top - box.top),
      textLeft: Math.round(text.left - box.left),
      textHeight: Math.round(text.height),
      frameHeight: Math.round(box.height),
    };
  }, frame);

/**
 * Dấu chồng của tiêu đề trong khung cắt (`line-clamp`, `truncate`, Story 12.14-c). Chụp vùng tiêu đề nới lên 10px:
 * `kept` khi ảnh như đang hiện giống hệt ảnh bỏ cắt (`overflow: visible`); `detectsCut` khi cắt thử 8px trên cùng (4px đệm
 * và 4px đầu dòng, chỗ của dấu) thì ảnh khác đi, tức là phép đo thấy được dấu bị cắt, ở mọi trình duyệt; `clippedUnpadded`
 * khi bỏ phần đệm `unpadded` (style inline) thì ảnh khác ảnh bỏ cắt, tức là không có đệm thì dấu bị cắt. `padded` /
 * `unpaddedLayout`: hộp chữ và cao khung `frame` (selector của tổ tiên) khi có và không có đệm.
 *
 * `clippedUnpadded` tùy cách vẽ font nên chỉ so ở Chromium. WebKit bản Linux (CI) không áp cỡ quang học tự động
 * (`font-optical-sizing: auto`) cho Bricolage Grotesque: ở cỡ 20px dấu vừa chạm đỉnh dòng, trong khi WebKit bản macOS nhô
 * lên 2,5px (đo 22/12/2026).
 */
export async function accentClipping(
  locator: Locator,
  frame: string,
  unpadded: string,
): Promise<{
  kept: boolean;
  detectsCut: boolean;
  clippedUnpadded: boolean;
  padded: TextLayout;
  unpaddedLayout: TextLayout;
}> {
  await locator.scrollIntoViewIfNeeded();
  const r = (await locator.boundingBox())!;
  const clip = { x: r.x, y: r.y - 10, width: r.width, height: r.height + 10 };
  const shown = await regionWith(locator, '', clip);
  const unclipped = await regionWith(locator, 'overflow: visible !important', clip);
  const cut = await regionWith(locator, 'overflow: visible !important; clip-path: inset(8px 0 0 0)', clip);
  const bare = await regionWith(locator, unpadded, clip);
  const padded = await textLayout(locator, frame);
  const previous = await locator.evaluate((el, css) => {
    const target = el as HTMLElement;
    const old = target.style.cssText;
    target.style.cssText = `${old};${css}`;
    return old;
  }, unpadded);
  const unpaddedLayout = await textLayout(locator, frame);
  await locator.evaluate((el, css) => {
    (el as HTMLElement).style.cssText = css;
  }, previous);
  return {
    kept: shown.equals(unclipped),
    detectsCut: !cut.equals(unclipped),
    clippedUnpadded: !bare.equals(unclipped),
    padded,
    unpaddedLayout,
  };
}
