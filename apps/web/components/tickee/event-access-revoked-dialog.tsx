'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type EventAccessRevokedDialogProps = {
  open: boolean;
  /** Tên Sự kiện vừa mất quyền; `null` khi không xác định được (câu chung "Sự kiện này"). */
  eventName: string | null;
  /** Đang chuyển sang trang đích. */
  leaving: boolean;
  onConfirm: () => void;
};

/**
 * `Dialog` khi Thành viên Sự kiện bị thu hồi quyền giữa phiên (Story 10.4, UX-DR34): "Bạn không còn quyền ở Sự kiện
 * {tên}.". Không đóng được bằng Esc, lớp phủ hay nút đóng: mọi thao tác trên Sự kiện này đã bị api chặn, lối ra duy nhất
 * là "Đồng ý" (về trang đích: các Sự kiện còn lại).
 */
export function EventAccessRevokedDialog({ open, eventName, leaving, onConfirm }: EventAccessRevokedDialogProps) {
  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        data-slot="event-access-revoked-dialog"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-0">
          <DialogTitle className="break-words">
            {eventName ? `Bạn không còn quyền ở Sự kiện ${eventName}.` : 'Bạn không còn quyền ở Sự kiện này.'}
          </DialogTitle>
          <DialogDescription>
            Owner của Sự kiện đã thu hồi quyền của bạn. Bạn không xem hay thao tác được trên Sự kiện này nữa.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" className="w-full" loading={leaving} onClick={onConfirm}>
            Đồng ý
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
