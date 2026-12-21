'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type RemovedFromOrganizationDialogProps = {
  open: boolean;
  organizationName: string;
  /** Đang tải danh sách BTC còn lại để chuyển đi. */
  leaving: boolean;
  onConfirm: () => void;
};

/**
 * `Dialog` của Owner cũ khi BTC đã có Owner mới giữa phiên (Story 10.5-a, UX: "{BTC} đã có Owner mới. Bạn không còn quyền
 * ở BTC này."). Từ Story 10.1 không còn ai bị "xóa khỏi BTC": Owner chỉ mất BTC khi người được mời nhận quyền Owner.
 * Không đóng được bằng Esc, lớp phủ hay nút đóng: mọi thao tác trên BTC này đều đã bị api chặn, lối ra duy nhất là
 * "Đồng ý".
 */
export function RemovedFromOrganizationDialog({
  open,
  organizationName,
  leaving,
  onConfirm,
}: RemovedFromOrganizationDialogProps) {
  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        data-slot="removed-from-organization-dialog"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-0">
          <DialogTitle className="break-words">{organizationName} đã có Owner mới.</DialogTitle>
          <DialogDescription>Bạn không còn quyền ở BTC này.</DialogDescription>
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
