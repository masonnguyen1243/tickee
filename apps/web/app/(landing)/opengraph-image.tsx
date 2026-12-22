import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { LOGO_CORAL, LOGO_MARK_PATH, LOGO_MARK_VIEWBOX, LOGO_STAGE } from '@/lib/logo-mark';

export const alt = 'Tickee — Bán vé sự kiện, tiền về thẳng tài khoản của bạn';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Token "Mực & Chanh" (globals.css): ink-foreground, ink-muted.
const FOREGROUND = '#F3F5EA';
const MUTED = '#A6AA97';

/**
 * Ảnh chia sẻ link trang chủ: logo Tickee (icon chanh) + câu lợi ích trên nền mực có quầng sáng chanh (DESIGN.md ›
 * Brand & Style).
 */
export default async function LandingOpenGraphImage() {
  // Be Vietnam Pro (OFL, `assets/fonts/OFL.txt`): đủ dấu tiếng Việt.
  const bold = await readFile(join(process.cwd(), 'assets/fonts/BeVietnamPro-Bold.ttf'));
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 40,
          background: `radial-gradient(circle at 50% 30%, ${LOGO_CORAL}55 0%, ${LOGO_STAGE}00 55%), ${LOGO_STAGE}`,
          color: FOREGROUND,
          fontFamily: 'Be Vietnam Pro',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 96, fontWeight: 700 }}>
          <svg width="120" height="120" viewBox={LOGO_MARK_VIEWBOX}>
            <path fill={LOGO_CORAL} fillRule="evenodd" d={LOGO_MARK_PATH} />
          </svg>
          tickee
        </div>
        <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, color: MUTED }}>
          Bán vé sự kiện, tiền về thẳng tài khoản của bạn
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Be Vietnam Pro', data: bold, weight: 700, style: 'normal' }] },
  );
}
