'use client';

import { StatusBanner } from '@/components/tickee/status-banner';

import { PurchaseFormReview } from './purchase-form-editor';

/**
 * Form mua của Sự kiện không sửa được (đã hủy, Story 7.1; Sự kiện hoặc BTC bị khóa, Story 7.4-b), ở tab "Form mua" lẫn
 * wizard bước 3: banner nêu lý do và bản xem trước chỉ đọc `PurchaseFormReview` (cùng phần xem trước của bước 4) thay
 * cho trình sửa, nên không có nút nào phải tắt kèm lý do (không mở rộng `purchase-form-editor.tsx`, E4-10 F3).
 */
export function ReadOnlyPurchaseForm({ orgId, eventId, reason }: { orgId: string; eventId: string; reason: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="purchase-form-read-only">
      <StatusBanner tone="neutral" title={reason} />
      <PurchaseFormReview orgId={orgId} eventId={eventId} />
    </div>
  );
}
