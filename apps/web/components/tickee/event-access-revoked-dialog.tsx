'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type EventAccessRevokedDialogProps = {
  open: boolean;
  /** Tên Sự kiện vừa mất quyền; `null` khi không xác định được (câu chung "Sự kiện này"). */
  eventName: string | null;
  /** Mất quyền vì hết hạn (Story 11.4: Sự kiện đã quá ân hạn), không phải bị thu hồi. */
  expired?: boolean;
  /** Đang chuyển sang trang đích. */
  leaving: boolean;
  onConfirm: () => void;
};

/**
 * `Dialog` khi Thành viên Sự kiện bị thu hồi quyền giữa phiên (Story 10.4, UX-DR34): "Bạn không còn quyền ở Sự kiện
 * {tên}.". Không đóng được bằng Esc, lớp phủ hay nút đóng: mọi thao tác trên Sự kiện này đã bị api chặn, lối ra duy nhất
 * là "Đồng ý" (về trang đích: các Sự kiện còn lại). `expired` (Story 11.4): "Quyền của bạn ở Sự kiện {tên} đã hết hạn."
 */
export function EventAccessRevokedDialog({
  open,
  eventName,
  expired = false,
  leaving,
  onConfirm,
}: EventAccessRevokedDialogProps) {
  const subject = eventName ? `Sự kiện ${eventName}` : 'Sự kiện này';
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
            {expired ? `Quyền của bạn ở ${subject} đã hết hạn.` : `Bạn không còn quyền ở ${subject}.`}
          </DialogTitle>
          <DialogDescription>
            {expired
              ? 'Sự kiện đã kết thúc quá thời hạn xem và xử lý. Bạn không xem hay thao tác được trên Sự kiện này nữa.'
              : 'Owner của Sự kiện đã thu hồi quyền của bạn. Bạn không xem hay thao tác được trên Sự kiện này nữa.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="primary" className="w-full" loading={leaving} onClick={onConfirm}>
            Đồng ý
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
