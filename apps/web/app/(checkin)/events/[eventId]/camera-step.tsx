import { Camera, CameraOff, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { ManualLookupButton } from '@/components/tickee/scanner-viewport';
import { Button } from '@/components/ui/button';

import { CheckinHeader } from './checkin-header';

/*
 * Các màn trước camera của Màn quét (Story 5.3): "Bật camera", bị từ chối quyền camera, không mở được camera. Tách khỏi
 * `checkin-event-screen.tsx` (Story 11.1, E5-5), không đổi hành vi.
 */

/**
 * Màn trước camera: tên Sự kiện ở đỉnh, nội dung giữa, các nút ở vùng ngón cái. Cao trọn màn để nút đáy luôn nằm ở đáy.
 */
function CameraStep({ eventName, children, actions }: { eventName: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CheckinHeader eventName={eventName} />
      <div className="flex flex-1 flex-col justify-center gap-2 px-gutter-mobile py-section">{children}</div>
      <div className="flex flex-col gap-stack px-gutter-mobile pt-3.5 pb-4">{actions}</div>
    </div>
  );
}

function StepIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon aria-hidden="true" strokeWidth={1.5} className="size-icon-button text-muted-foreground" />;
}

/**
 * Màn "Bật camera", hiện ở mọi lần vào: chạm nút này vừa xin camera vừa mở khóa âm thanh (Safari iOS chỉ cho phát âm
 * thanh sau một cử chỉ của người dùng).
 */
export function EnableCamera({
  eventName,
  onEnable,
  onManualLookup,
}: {
  eventName: string;
  onEnable: () => void;
  onManualLookup: () => void;
}) {
  return (
    <CameraStep
      eventName={eventName}
      actions={
        <>
          <Button type="button" variant="primary-on-light" className="w-full" onClick={onEnable}>
            <Camera aria-hidden="true" />
            Bật camera
          </Button>
          <ManualLookupButton onClick={onManualLookup} />
        </>
      }
    >
      <StepIcon icon={Camera} />
      <h2 className="text-title">Bật camera để quét Mã QR vé</h2>
      <p className="text-body text-muted-foreground">
        Trình duyệt sẽ hỏi quyền dùng camera. Chọn &quot;Cho phép&quot; để bắt đầu quét.
      </p>
    </CameraStep>
  );
}

/** Bị từ chối quyền camera: hướng dẫn bật lại cho Safari iOS và Chrome Android, "Thử lại", "Tra tay". */
export function CameraDenied({
  eventName,
  onRetry,
  onManualLookup,
}: {
  eventName: string;
  onRetry: () => void;
  onManualLookup: () => void;
}) {
  return (
    <CameraStep
      eventName={eventName}
      actions={
        <>
          <Button type="button" variant="primary-on-light" className="w-full" onClick={onRetry}>
            Thử lại
          </Button>
          <ManualLookupButton onClick={onManualLookup} />
        </>
      }
    >
      <StepIcon icon={CameraOff} />
      <h2 className="text-title">Chưa được dùng camera</h2>
      <p className="text-body text-muted-foreground">Bật lại quyền camera cho trang này rồi chạm &quot;Thử lại&quot;.</p>
      <div data-slot="camera-help" className="flex flex-col gap-stack pt-2">
        <section className="rounded-lg bg-card p-card-padding shadow-card">
          <h3 className="text-label">Safari trên iPhone</h3>
          <p className="text-meta text-muted-foreground">
            Chạm biểu tượng &quot;aA&quot; trên thanh địa chỉ › Cài đặt trang web › Camera › Cho phép. Nếu không thấy,
            mở Cài đặt › Ứng dụng › Safari › Camera › Cho phép.
          </p>
        </section>
        <section className="rounded-lg bg-card p-card-padding shadow-card">
          <h3 className="text-label">Chrome trên Android</h3>
          <p className="text-meta text-muted-foreground">
            Chạm biểu tượng cài đặt trang cạnh thanh địa chỉ › Quyền › Camera › Cho phép, rồi tải lại trang.
          </p>
        </section>
      </div>
    </CameraStep>
  );
}

/**
 * Không mở được camera: không có camera hay `mediaDevices`, camera đang bị ứng dụng khác dùng, hoặc lỗi khác ngoài từ chối
 * quyền. "Thử lại" xin camera lại mà không phải tải lại trang.
 */
export function CameraUnavailable({
  eventName,
  onRetry,
  onManualLookup,
}: {
  eventName: string;
  onRetry: () => void;
  onManualLookup: () => void;
}) {
  return (
    <CameraStep
      eventName={eventName}
      actions={
        <>
          <Button type="button" variant="primary-on-light" className="w-full" onClick={onRetry}>
            Thử lại
          </Button>
          <ManualLookupButton onClick={onManualLookup} />
        </>
      }
    >
      <StepIcon icon={CameraOff} />
      <h2 className="text-title">Không mở được camera</h2>
      <p className="text-body text-muted-foreground">
        Camera đang được ứng dụng khác dùng, máy không có camera, hoặc trình duyệt không cho dùng camera. Đóng ứng dụng đang
        dùng camera rồi chạm &quot;Thử lại&quot;, hoặc mở Màn quét bằng Safari hay Chrome trên điện thoại.
      </p>
    </CameraStep>
  );
}
