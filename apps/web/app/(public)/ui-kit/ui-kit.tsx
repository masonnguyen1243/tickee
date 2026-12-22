'use client';

import { formatVnd } from '@tickee/contracts';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { EventImagePicker } from '@/components/tickee/event-image-picker';
import { eventImageFileError, IMAGE_UPLOAD_ERROR } from '@/lib/event/image-upload';

import { BuyerGroup, PaymentGroup } from './kit-buyer';
import { CheckinGroup } from './kit-checkin';
import { DashboardGroup } from './kit-dashboard';
import { SAMPLE_IMAGE } from './kit-data';
import { KitCard, KitGroup, KitRegion } from './kit-frame';
import { LandingGroup } from './kit-landing';
import { SharedGroup } from './kit-shared';

/**
 * Ô ảnh bìa chỉ chạy ở trình duyệt: chọn file thì kiểm loại và dung lượng như thật rồi hiện preview, không upload.
 * Trạng thái đang upload xem ở wizard (spinner trong nút "Chọn ảnh").
 */
function ImagePickerDemo() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);
  return (
    <EventImagePicker
      previewUrl={previewUrl}
      uploading={false}
      hasImage={previewUrl !== null}
      error={error}
      canRetry={false}
      onSelect={(file) => {
        const invalid = eventImageFileError(file);
        setError(invalid);
        if (!invalid) setPreviewUrl(URL.createObjectURL(file));
      }}
      onRemove={() => {
        setError(null);
        setPreviewUrl(null);
      }}
      onRetry={() => undefined}
    />
  );
}

/**
 * `/ui-kit` (Story 12.15-a, 12.15-b): đủ 69 khóa `components` của DESIGN.md, mỗi khóa hiện một lần, đúng thứ tự
 * frontmatter, chia nhóm như DESIGN.md › Components; thêm ba mục ngoài khóa `checkbox`, `skeleton`, `checkin-progress`.
 * Mỗi mục mang `data-kit-key` và nhãn tên khóa. Mẫu là component thật của màn (khối nào nằm trong màn thì đã tách thành
 * component ở 12.15-b) với dữ liệu tĩnh (`kit-data.ts`), không gọi mạng. `data-layout="wide"`: layout `(public)` mở
 * rộng khung tới `content-max-landing`.
 */
export function UiKit() {
  return (
    <div data-layout="wide" className="flex min-w-0 flex-col gap-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Bộ giao diện</h1>
        <p className="text-body-sm text-muted-foreground">
          Component thật của Tickee với dữ liệu mẫu, theo khóa <code className="font-mono">components</code> của
          DESIGN.md.
        </p>
      </div>

      <SharedGroup />
      <BuyerGroup />
      <PaymentGroup />
      <CheckinGroup />
      <DashboardGroup />
      <LandingGroup />

      {/* Mẫu ngoài khóa `components`: thang chữ và ô ảnh bìa của wizard. */}
      <KitGroup title="Mẫu khác">
        <KitRegion title="Chữ và số tiền">
          <KitCard className="flex flex-col gap-1">
            <p className="text-display">Tiêu đề lớn</p>
            <p className="text-h2">Tiêu đề trang</p>
            <p className="text-title">Tiêu đề khối</p>
            <p className="text-body">Văn bản thường có đủ dấu tiếng Việt: ơ ư ă â ê ô đ.</p>
            <p className="text-label">Còn 12 vé</p>
            <p className="text-label font-bold text-brand-text">Còn 3 vé</p>
            <p className="text-body-sm text-muted-foreground">Địa chỉ, ghi chú, dòng phụ</p>
            <p className="text-total tabular-nums">{formatVnd(1234567)}</p>
            <p className="font-mono text-code tabular-nums">TK-2026-000123</p>
          </KitCard>
        </KitRegion>

        <KitRegion title="Ô ảnh bìa">
          <KitCard className="flex flex-col gap-section">
            <ImagePickerDemo />
            <EventImagePicker
              previewUrl={SAMPLE_IMAGE}
              uploading={false}
              hasImage
              error={IMAGE_UPLOAD_ERROR}
              canRetry
              onSelect={() => undefined}
              onRemove={() => undefined}
              onRetry={() => toast.info('Thử tải lại ảnh')}
            />
            <EventImagePicker
              previewUrl={null}
              uploading={false}
              hasImage={false}
              error={null}
              canRetry={false}
              onSelect={() => undefined}
              onRemove={() => undefined}
              onRetry={() => undefined}
              readOnly
            />
          </KitCard>
        </KitRegion>
      </KitGroup>
    </div>
  );
}
