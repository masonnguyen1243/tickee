import type { MetadataRoute } from 'next';

/** Manifest tối thiểu để "Thêm vào màn hình chính" có tên và icon Tickee (logo 14/12/2026). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tickee',
    short_name: 'Tickee',
    start_url: '/',
    display: 'browser',
    background_color: '#1C1416',
    theme_color: '#1C1416',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png' },
    ],
  };
}
