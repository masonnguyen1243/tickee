import { ImageResponse } from 'next/og';

import { LOGO_CORAL, LOGO_MARK_PATH, LOGO_MARK_VIEWBOX, LOGO_STAGE } from '@/lib/logo-mark';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/**
 * Icon "Thêm vào màn hình chính" (iOS, manifest): biểu tượng vé chanh trên nền mực (DESIGN.md › Brand & Style); iOS tự
 * bo góc.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: LOGO_STAGE,
        }}
      >
        <svg width="124" height="124" viewBox={LOGO_MARK_VIEWBOX}>
          <path fill={LOGO_CORAL} fillRule="evenodd" d={LOGO_MARK_PATH} />
        </svg>
      </div>
    ),
    size,
  );
}
