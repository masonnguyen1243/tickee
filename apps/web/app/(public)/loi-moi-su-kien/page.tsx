import type { Metadata } from 'next';

import { EventInvitationAcceptance } from './event-invitation-acceptance';

export const metadata: Metadata = {
  title: 'Lời mời vào Sự kiện · Tickee',
  robots: { index: false, follow: false },
  // Token nằm sau `#` nên vốn không vào `Referer`; vẫn không gửi đường dẫn trang này cho site khác.
  referrer: 'no-referrer',
};

/** Trang nhận lời mời vào một Sự kiện (Story 10.2); link trong email Owner gửi là `/loi-moi-su-kien#token`. */
export default function EventInvitationPage() {
  return <EventInvitationAcceptance />;
}
