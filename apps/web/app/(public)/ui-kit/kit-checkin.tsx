'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ManualLookup } from '@/components/tickee/manual-lookup';
import { ScanResultOverlay } from '@/components/tickee/scan-result-overlay';
import { ScannerViewport } from '@/components/tickee/scanner-viewport';
import { Button } from '@/components/ui/button';
import { scanView, type ScanView } from '@/lib/checkin/scan-view';

import { ScannerScreen } from '../../(checkin)/scanner-screen';
import { EVENT_NAME, SCAN_RESULTS } from './kit-data';
import { KitGroup, KitInert, KitItem, KitSample } from './kit-frame';

const EVENT_ID = '019a3b2c-0003-7abc-8def-0123456789ab';
const noop = () => undefined;
const notHandled = () => false;

/**
 * Nền Màn quét (luôn tối) cho ba mẫu `scanner-viewport`: `data-theme="dark"` + nền `scanner-screen` như `ScannerScreen`.
 * Ba mẫu này phải bấm được ("Tra tay", kết quả quét) nên không nằm trong mẫu `ScannerScreen` (khung inert); bọc mỗi mẫu
 * bằng `ScannerScreen` thật thì trang có thêm landmark `main`. Cao theo nội dung; khung camera cao tối thiểu 304px để
 * khung ngắm (tối đa 280px, `min(17.5rem, 70vw, 48dvh)`) hiện đủ.
 */
function ScannerBackdrop({ children }: { children: ReactNode }) {
  return (
    <div
      data-theme="dark"
      data-kit-scanner=""
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-scanner-screen text-foreground [&_[data-slot=scanner-camera]]:min-h-76"
    >
      {children}
    </div>
  );
}

/** Tên Sự kiện của mẫu là `h3` (trang đã có `h1`). */
const SCANNER_TITLE = <h3 className="min-w-0 text-h3 wrap-break-word">{EVENT_NAME}</h3>;

type ScanSample = keyof typeof SCAN_RESULTS;

/** Nút mở một kết quả quét thật (`scanView` → `ScanResultOverlay`); overlay chỉ gắn khi bấm. */
function OpenScanButton({
  sample,
  label,
  onOpen,
}: {
  sample: ScanSample;
  label: string;
  onOpen: (view: ScanView, opener: HTMLElement) => void;
}) {
  return (
    <Button
      variant="secondary"
      className="w-full"
      onClick={(event) => onOpen(scanView(SCAN_RESULTS[sample]), event.currentTarget)}
    >
      Mở kết quả: {label}
    </Button>
  );
}

export function CheckinGroup() {
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sendingVideoRef = useRef<HTMLVideoElement | null>(null);
  const offlineVideoRef = useRef<HTMLVideoElement | null>(null);
  const [view, setView] = useState<ScanView | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  // Sheet Tra tay chỉ gắn từ lần mở đầu (nhãn ô tìm có chữ "email"), rồi giữ để Sheet đóng có hiệu ứng và trả focus.
  const [lookupMounted, setLookupMounted] = useState(false);
  // Sheet không có Trigger nên Radix không tự trả focus: kit trả về nút đã mở (nút "Tra tay" của mẫu khung quét chỉ khi
  // trình duyệt đã focus nó lúc bấm).
  const lookupOpener = useRef<HTMLElement | null>(null);
  const openLookup = (from?: HTMLElement) => {
    const active = document.activeElement;
    lookupOpener.current = from ?? (active instanceof HTMLElement && active !== document.body ? active : null);
    setLookupMounted(true);
    setLookupOpen(true);
  };
  useEffect(() => {
    if (!lookupOpen) lookupOpener.current?.focus();
  }, [lookupOpen]);

  const openView = (next: ScanView, from: HTMLElement) => {
    opener.current = from;
    setView(next);
  };
  const closeView = () => {
    setView(null);
    // Như Màn quét: overlay đóng thì focus về chỗ cũ (ở kit là nút đã mở).
    opener.current?.focus();
  };

  return (
    <KitGroup title="Soát vé">
      <KitItem
        k="scanner-screen"
        note="ScannerScreen thật (main của Màn quét, luôn nền mực ở mọi theme) chứa một khung quét tĩnh: khung inert, ép không cao hết màn. Bản trong kit không sơn nền body."
      >
        <KitInert className="mx-auto w-full max-w-content-max-buyer overflow-hidden rounded-2xl [&_[data-slot=scanner-camera]]:min-h-76 [&_[data-slot=scanner-screen]]:min-h-0">
          <ScannerScreen>
            <ScannerViewport
              eventName={EVENT_NAME}
              checkedInCount={87}
              validTicketCount={170}
              videoRef={screenVideoRef}
              onManualLookup={noop}
              title={SCANNER_TITLE}
            />
          </ScannerScreen>
        </KitInert>
      </KitItem>

      <KitItem k="scanner-viewport" wide note="Màn quét luôn tối. Không bật camera; khung video rỗng.">
        <div className="grid min-w-0 gap-stack lg:grid-cols-3">
          <KitSample label="Đang quét" stack>
            <ScannerBackdrop>
              <ScannerViewport
                eventName={EVENT_NAME}
                checkedInCount={87}
                validTicketCount={170}
                videoRef={videoRef}
                onManualLookup={() => openLookup()}
                title={SCANNER_TITLE}
              />
            </ScannerBackdrop>
          </KitSample>
          <KitSample label="Đang gửi" stack>
            <ScannerBackdrop>
              <ScannerViewport
                eventName={EVENT_NAME}
                checkedInCount={87}
                validTicketCount={170}
                videoRef={sendingVideoRef}
                sending
                onManualLookup={() => openLookup()}
                title={SCANNER_TITLE}
              />
            </ScannerBackdrop>
          </KitSample>
          <KitSample label="Mất kết nối" stack>
            <ScannerBackdrop>
              <ScannerViewport
                eventName={EVENT_NAME}
                checkedInCount={87}
                validTicketCount={170}
                videoRef={offlineVideoRef}
                offline
                onManualLookup={() => openLookup()}
                title={SCANNER_TITLE}
              />
            </ScannerBackdrop>
          </KitSample>
        </div>
      </KitItem>

      <KitItem k="scan-result-overlay" note="Lớp phủ toàn màn; xanh và trung tính tự đóng sau 1,5 giây, đỏ chạm để đóng.">
        <OpenScanButton sample="recent" label="Vừa check-in" onOpen={openView} />
      </KitItem>

      <KitItem k="scan-result-valid">
        <OpenScanButton sample="valid" label="Hợp lệ" onOpen={openView} />
      </KitItem>

      <KitItem k="scan-result-invalid">
        <OpenScanButton sample="invalid" label="Không hợp lệ" onOpen={openView} />
      </KitItem>

      <KitItem k="scan-result-used">
        <OpenScanButton sample="used" label="Đã dùng" onOpen={openView} />
      </KitItem>

      <KitItem k="manual-lookup" note="Sheet Tra tay (luôn tối); ô tìm để trống nên không tra.">
        <Button variant="secondary" className="w-full" onClick={(event) => openLookup(event.currentTarget)}>
          Mở Tra tay
        </Button>
      </KitItem>

      {view ? <ScanResultOverlay view={view} onClose={closeView} /> : null}
      {lookupMounted ? (
        <ManualLookup
          eventId={EVENT_ID}
          open={lookupOpen}
          onOpenChange={setLookupOpen}
          text=""
          onTextChange={noop}
          online
          onResult={noop}
          isHandledByScreen={notHandled}
          onHandledError={noop}
          onCheckInTap={noop}
          returnFocus
        />
      ) : null}
    </KitGroup>
  );
}
