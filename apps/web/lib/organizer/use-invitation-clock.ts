'use client';

import { useEffect, useState } from 'react';

import { INVITATION_EMAIL_POLL_MS } from './invitation-email-view';

/**
 * Đồng hồ cho trạng thái gửi email của lời mời (Story 10.5-c): "Đang gửi email…" chuyển thành "Chưa gửi được email." khi
 * lời mời quá 2 phút, nên trang phải vẽ lại theo thời gian. Khi `active` (còn lời mời đang gửi) đọc lại đồng hồ mỗi
 * `INVITATION_EMAIL_POLL_MS`; không thì đứng yên.
 */
export function useInvitationClock(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(new Date());
    // Đọc lại ngay khi bật: đồng hồ có thể đã đứng yên từ lâu.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, INVITATION_EMAIL_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}
