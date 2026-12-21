'use client';

import { formatVnd, type DashboardRange } from '@tickee/contracts';
import { Inbox, MoreHorizontal, Settings } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/tickee/confirm-dialog';
import { CountdownChip } from '@/components/tickee/countdown-chip';
import { EmptyState } from '@/components/tickee/empty-state';
import { FieldError } from '@/components/tickee/field-error';
import { OfflineBanner } from '@/components/tickee/offline-banner';
import { ProgressBar } from '@/components/tickee/progress-bar';
import { StageBlock } from '@/components/tickee/stage-block';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import type { StatusTone } from '@/components/tickee/tone';
import { Wordmark } from '@/components/tickee/wordmark';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { ReasonField } from '../../(admin)/admin/bao-cao/[eventId]/moderation-dialogs';
import { OrdersList, OrdersTable } from '../../(dashboard)/btc/[orgId]/su-kien/[eventId]/orders-table';
import { RangePicker } from '../../(dashboard)/btc/[orgId]/tong-quan/organization-dashboard';
import { PastelTag, TAG_PASTELS } from '../../(landing)/pastel-tag';
import { ORDERS_NOW, SAMPLE_IMAGE, SAMPLE_ORDERS, SAMPLE_TAGS } from './kit-data';
import { KitCard, KitGroup, KitItem, KitRegion, KitSample, KitScroll } from './kit-frame';

const TONES: { tone: StatusTone; badge: string; title: string; description: string }[] = [
  { tone: 'success', badge: 'Đã thanh toán', title: 'Đang mở bán', description: 'Người mua có thể đặt vé ngay.' },
  { tone: 'warning', badge: 'Chờ thanh toán', title: 'Tạm ngừng bán', description: 'Ban tổ chức tạm dừng nhận Đơn.' },
  { tone: 'danger', badge: 'Cần xử lý', title: 'Sự kiện đã hủy', description: 'Liên hệ ban tổ chức để được hỗ trợ.' },
  { tone: 'neutral', badge: 'Hết hạn', title: 'Sự kiện đã kết thúc', description: 'Cảm ơn bạn đã quan tâm.' },
];

const noop = () => undefined;

const KIT_COMBOBOX_OPTIONS = [
  { value: 'lan', label: 'Nguyễn Thị Lan', detail: 'lan.nguyen' },
  { value: 'minh', label: 'Trần Văn Minh', detail: 'minh.tran' },
];

/** Ô chọn mẫu (`Combobox`): giữ giá trị đã chọn trong trang, không gọi mạng. */
function ComboboxDemo() {
  const [value, setValue] = useState<string | null>(null);
  return (
    <Combobox
      id="kit-combobox"
      options={KIT_COMBOBOX_OPTIONS}
      value={value}
      onValueChange={setValue}
      placeholder="Chọn tài khoản"
      searchPlaceholder="Tìm tài khoản"
      emptyText="Không có tài khoản nào khớp."
    />
  );
}

/** Hộp xác nhận phá hủy mẫu (`AlertDialog` không có Trigger riêng: mở bằng state, như nơi gọi thật). */
function AlertDialogDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        className="w-full"
        data-testid="kit-alert-dialog-trigger"
        onClick={() => setOpen(true)}
      >
        Mở hộp xác nhận
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa tài khoản này?</AlertDialogTitle>
            <AlertDialogDescription>Người này không đăng nhập được nữa.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>Xóa</AlertDialogAction>
            <AlertDialogCancel>Giữ tài khoản</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** `ConfirmDialog` (Dialog của mọi hộp xác nhận ở Quản trị): xác nhận thường, nút `button-primary`. */
function ConfirmDialogDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        Mở ConfirmDialog
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Mở khóa Sự kiện?"
        description="Người mua đặt được vé trở lại ngay sau khi mở khóa."
        confirmLabel="Mở khóa"
        confirmVariant="primary-on-light"
        onConfirm={() => setOpen(false)}
        pending={false}
        failureTitle="Chưa mở khóa được"
      />
    </>
  );
}

/** Ô "Lý do" có bộ đếm của Quản trị (`ReasonField`): chỉ giữ chữ trong trang. */
function ReasonFieldDemo() {
  const hintId = useId();
  const [reason, setReason] = useState('Sự kiện trùng lịch');
  return <ReasonField reason={reason} onChange={setReason} disabled={false} hintId={hintId} />;
}

/** `status-banner` có nút đóng (`onDismiss`): đóng rồi hiện lại bằng nút của kit. */
function DismissibleBannerDemo() {
  const [shown, setShown] = useState(true);
  return shown ? (
    <StatusBanner
      tone="success"
      title="Đã gửi lời mời"
      description="Thành viên nhận lời mời qua tin nhắn."
      onDismiss={() => setShown(false)}
    />
  ) : (
    <Button variant="secondary" size="sm" onClick={() => setShown(true)}>
      Hiện lại banner
    </Button>
  );
}

/** Mục "Đang chạy" của một mục nút: chỉ có khi bật "Hiện trạng thái đang chạy" (mặc định tắt, trang không có spinner). */
function Running({ running, children }: { running: boolean; children: ReactNode }) {
  return running ? <KitSample label="Đang chạy">{children}</KitSample> : null;
}

export function SharedGroup() {
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [range, setRange] = useState<DashboardRange>(30);

  return (
    <KitGroup title="Dùng chung">
      <KitItem k="focus-ring" note="Tab tới từng nút: vòng 3px cách 3px, màu theo --ring của bề mặt.">
        <div className="grid gap-3 sm:grid-cols-3">
          <KitSample label="Nền sáng">
            <Button variant="secondary" size="sm">
              Nút trên nền sáng
            </Button>
          </KitSample>
          <KitSample label="Trong khối mực">
            <StageBlock className="w-full">
              <Button variant="outline" size="sm">
                Nút trên mực
              </Button>
            </StageBlock>
          </KitSample>
          <KitSample label="Trong khối chanh (data-surface brand)">
            <div data-surface="brand" className="w-full rounded-2xl bg-primary p-gutter-mobile text-primary-foreground">
              <Button variant="primary-on-light" size="sm">
                Nút trên chanh
              </Button>
            </div>
          </KitSample>
        </div>
      </KitItem>

      <KitItem k="wordmark">
        <KitSample label="Nền sáng">
          <Wordmark />
        </KitSample>
        <KitSample label="Trên mực (tone stage)">
          <StageBlock className="w-full">
            <Wordmark tone="stage" />
          </StageBlock>
        </KitSample>
      </KitItem>

      <KitItem k="ink-block">
        <KitRegion title="Khối mực">
          <StageBlock className="flex flex-col gap-3">
            <Wordmark tone="stage" />
            <p className="text-eyebrow text-primary">Thể thao · Pickleball</p>
            <p className="text-h2">Giải Pickleball phong trào mùa thu</p>
            <p className="text-body-sm text-stage-muted">Sân Rạch Miễu · 19:00 thứ Bảy</p>
            <p className="text-figure-lg tabular-nums">{formatVnd(300000)}</p>
          </StageBlock>
        </KitRegion>
      </KitItem>

      <KitItem k="duotone-image" note="Có ảnh (ảnh mẫu nội tuyến, không tải thêm) và không có ảnh (gradient + halftone).">
        <div className="grid grid-cols-2 gap-grid-gap">
          <div data-testid="kit-duotone" className="duotone-image aspect-video">
            <img src={SAMPLE_IMAGE} alt="Ảnh Sự kiện mẫu" className="size-full object-cover" />
          </div>
          <div data-testid="kit-duotone-fallback" className="duotone-image aspect-video" />
        </div>
      </KitItem>

      {/* DESIGN.md › Components › Nút. Nút đầu của `button-ink` đứng ngay sau `kit-button-primary` theo thứ tự Tab. */}
      <div className="flex min-w-0 flex-col gap-stack lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-title">Nút</h3>
          <Label className="min-h-11 cursor-pointer gap-3 text-body font-normal">
            <Checkbox checked={running} onCheckedChange={(checked) => setRunning(checked === true)} />
            Hiện trạng thái đang chạy
          </Label>
        </div>
        <div className="grid min-w-0 gap-x-section gap-y-8 lg:grid-cols-2">
          <KitItem k="button-primary" note="variant primary: chanh, chữ mực.">
            <KitSample label="Trên nền sáng">
              <Button variant="primary">Tiếp</Button>
              <Button variant="primary" size="sm">
                Thêm Hạng vé
              </Button>
            </KitSample>
            <KitSample label="Tắt">
              <Button variant="primary" disabled>
                Mở bán
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="primary" loading>
                Lưu
              </Button>
            </Running>
            <KitSample label="Trong khối mực">
              <StageBlock className="w-full">
                <Button variant="primary" className="w-full" data-testid="kit-button-primary">
                  Mua vé
                </Button>
              </StageBlock>
            </KitSample>
          </KitItem>

          <KitItem k="button-ink" note="variant primary-on-light (mặc định của Button): mực chữ chanh, tối thì đảo sáng.">
            <Button variant="primary-on-light" className="w-full" data-testid="kit-button-primary-on-light">
              Gửi Đơn
            </Button>
            <KitSample label="Cỡ sm, tắt">
              <Button variant="primary-on-light" size="sm">
                Mua lại
              </Button>
              <Button variant="primary-on-light" disabled>
                Đặt vé
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="primary-on-light" loading>
                Gửi lại link
              </Button>
            </Running>
            <KitRegion title="Nút đang gọi mạng">
              <Button
                variant="primary-on-light"
                data-testid="kit-loading-button"
                loading={loading}
                onClick={() => {
                  setClicks((n) => n + 1);
                  setLoading(true);
                }}
              >
                Thanh toán {formatVnd(600000)}
              </Button>
              <p className="text-body-sm text-muted-foreground">
                Số lần bấm được xử lý: <span data-testid="kit-loading-clicks" className="tabular-nums">{clicks}</span>
              </p>
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setLoading(false);
                    setClicks(0);
                  }}
                >
                  Đặt lại
                </Button>
              </div>
            </KitRegion>
          </KitItem>

          <KitItem k="button-outline" note="Chỉ hành động phụ; trên mực viền chữ ink-foreground.">
            <KitSample label="Trên nền sáng">
              {/* Cỡ `lg` (56, Landing). */}
              <Button variant="outline" size="lg" data-testid="kit-button-outline-lg">
                Xem cách hoạt động
              </Button>
              <Button variant="outline">Sao chép link</Button>
            </KitSample>
            <KitSample label="Tắt">
              <Button variant="outline" disabled>
                Tải mã QR
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="outline" loading>
                Gửi lại
              </Button>
            </Running>
            <KitSample label="Trong khối mực">
              <StageBlock className="w-full">
                <Button variant="outline" className="w-full">
                  Chia sẻ
                </Button>
              </StageBlock>
            </KitSample>
          </KitItem>

          <KitItem k="button-secondary" note="Surface, viền 1px; không đặt trên mực.">
            <Button variant="secondary" className="w-full">
              Tải ảnh QR
            </Button>
            <KitSample label="Cỡ sm">
              <Button variant="secondary" size="sm">
                Lưu nháp
              </Button>
            </KitSample>
            <KitSample label="Tắt">
              <Button variant="secondary" className="w-full" disabled>
                Chưa thể tiếp tục
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="secondary" loading>
                Sửa
              </Button>
            </Running>
          </KitItem>

          <KitItem k="button-ghost" note="Nền trong, hover hover; trên mực qua --accent của khối.">
            <KitSample label="Trên nền sáng">
              <Button variant="ghost">Để sau</Button>
              <Button variant="ghost" size="sm">
                Bỏ lọc
              </Button>
            </KitSample>
            <KitSample label="Tắt">
              <Button variant="ghost" disabled>
                Quay lại
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="ghost" loading>
                Tải thêm
              </Button>
            </Running>
            <KitSample label="Trong khối mực">
              <StageBlock className="w-full">
                <Button variant="ghost">Xem thêm</Button>
              </StageBlock>
            </KitSample>
          </KitItem>

          <KitItem k="button-destructive">
            <Button variant="destructive" className="w-full">
              Hủy Sự kiện
            </Button>
            <KitSample label="Cỡ sm, tắt">
              <Button variant="destructive" size="sm">
                Xóa
              </Button>
              <Button variant="destructive" disabled>
                Xóa Hạng vé
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="destructive" loading>
                Khóa BTC
              </Button>
            </Running>
          </KitItem>

          <KitItem k="text-link" note="variant link: brand-text 600, gạch dưới lệch 3px; trên mực là chanh.">
            <KitSample label="Trên nền sáng">
              <Button variant="link">Chính sách hoàn vé</Button>
              <Button variant="link" size="sm">
                Xem tất cả Đơn
              </Button>
            </KitSample>
            <KitSample label="Tắt">
              <Button variant="link" disabled>
                Gửi lại mã
              </Button>
            </KitSample>
            <Running running={running}>
              <Button variant="link" size="sm" loading>
                Tải lại
              </Button>
            </Running>
            <KitSample label="Trong khối mực">
              <StageBlock className="w-full">
                <Button variant="link">Xem bản đồ</Button>
              </StageBlock>
            </KitSample>
          </KitItem>
        </div>
      </div>

      <KitItem k="input" note="Input, Textarea, Combobox: nhãn trên, lỗi viền danger kèm dòng caption, tắt nền sunken.">
        <div className="flex min-w-0 flex-col gap-stack">
          <Label htmlFor="kit-email">Email</Label>
          <Input id="kit-email" type="email" autoComplete="email" placeholder="ban@vidu.vn" />
          {/* Ô lỗi: viền `danger`, dòng lỗi `caption` có icon (`FieldError`). */}
          <Label htmlFor="kit-code">Mã 6 số</Label>
          <Input id="kit-code" inputMode="numeric" defaultValue="12345" aria-invalid aria-describedby="kit-code-error" />
          <FieldError id="kit-code-error" message="Mã chưa đúng." />
          <Label htmlFor="kit-username">Tên đăng nhập</Label>
          <Input id="kit-username" defaultValue="lan.nguyen" disabled />
          <Label htmlFor="kit-reason">Lý do</Label>
          <Textarea id="kit-reason" rows={4} placeholder="Nêu rõ lý do" />
          <Label htmlFor="kit-reason-disabled">Lý do đã gửi</Label>
          <Textarea id="kit-reason-disabled" rows={4} defaultValue="Sự kiện trùng lịch." disabled />
          <Label htmlFor="kit-combobox">Tài khoản</Label>
          <ComboboxDemo />
          <div className="flex items-center gap-3 text-body-sm text-muted-foreground">
            <Separator className="flex-1" />
            <span>hoặc</span>
            <Separator className="flex-1" />
          </div>
        </div>
        <KitSample label="Cỡ hàng công cụ (control-height-toolbar, 44)">
          <Input aria-label="Tìm Đơn" placeholder="Mã Đơn, tên, SĐT" className="h-control-height-toolbar" />
        </KitSample>
        <KitSample label="Textarea có bộ đếm (ReasonField)" stack>
          <ReasonFieldDemo />
        </KitSample>
      </KitItem>

      <KitItem k="otp-input" note="Một ô kiểu input, số h3 tabular (chưa tách 6 ô: EXPERIENCE › Open items Q13).">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="kit-otp">Mã xác nhận</Label>
          <Input
            id="kit-otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            placeholder="123456"
            className="text-h3 tabular-nums tracking-widest"
          />
        </div>
      </KitItem>

      <KitItem k="checkbox" note="Không có khóa riêng trong frontmatter (DESIGN › input › Checkbox 20px).">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Label className="min-h-11 cursor-pointer gap-3 text-body font-normal">
            <Checkbox data-testid="kit-checkbox" />
            Bắt buộc trả lời
          </Label>
          <Label className="min-h-11 cursor-pointer gap-3 text-body font-normal">
            <Checkbox defaultChecked data-testid="kit-checkbox-checked" />
            Đã đồng ý
          </Label>
          <Label className="min-h-11 gap-3 text-body font-normal">
            <Checkbox disabled data-kit-state="disabled" />
            Nhận tin nhắn
          </Label>
          <Label className="min-h-11 gap-3 text-body font-normal">
            <Checkbox defaultChecked disabled data-kit-state="disabled-checked" />
            Đã xác nhận
          </Label>
        </div>
      </KitItem>

      <KitItem
        k="tag"
        note="PastelTag của dải loại sự kiện ở Landing (chỗ duy nhất dùng pastel): đủ năm nền, xoay vòng. Cao 34px như trong landing-marquee (DESIGN.md › tag); cỡ 26px của frontmatter chưa màn nào dùng."
      >
        <ul className="flex min-w-0 flex-wrap gap-3">
          {SAMPLE_TAGS.map((text, index) => (
            <PastelTag key={text} pastel={TAG_PASTELS[index % TAG_PASTELS.length]!}>
              {text}
            </PastelTag>
          ))}
        </ul>
      </KitItem>

      <KitItem
        k="status-badge"
        note={
          <>
            Bốn tone đang có. Tone <code className="font-mono">accent</code> của DESIGN chưa dựng (Quyết định 3, Story
            12.15-a).
          </>
        }
      >
        <KitRegion title="Huy hiệu trạng thái">
          <div className="flex flex-wrap gap-2">
            {TONES.map(({ tone, badge }) => (
              <StatusBadge key={tone} tone={tone}>
                {badge}
              </StatusBadge>
            ))}
          </div>
        </KitRegion>
      </KitItem>

      <KitItem k="status-banner">
        <KitRegion title="Banner trạng thái">
          {TONES.map(({ tone, title, description }) => (
            <StatusBanner
              key={tone}
              tone={tone}
              title={title}
              description={description}
              action={
                tone === 'warning' ? (
                  <Button variant="link" size="sm">
                    Xem chi tiết
                  </Button>
                ) : undefined
              }
            />
          ))}
        </KitRegion>
        <KitSample label="Có nút đóng (onDismiss)" stack>
          <DismissibleBannerDemo />
        </KitSample>
      </KitItem>

      <KitItem k="offline-banner" note="Màn Soát vé luôn tối: màu warning bản tối ở mọi theme.">
        <div data-theme="dark" className="rounded-2xl bg-scanner-screen p-gutter-mobile text-foreground">
          <OfflineBanner />
        </div>
      </KitItem>

      <KitItem k="toast" note="Sonner: khối mực nhỏ, nút hành động chanh.">
        <Button variant="secondary" className="w-full" onClick={() => toast.success('Đã lưu thay đổi')}>
          Hiện thông báo
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          data-testid="kit-toast-error"
          onClick={() =>
            toast.error('Chưa lưu được thay đổi', {
              description: 'Kiểm tra kết nối rồi thử lại.',
              action: { label: 'Thử lại', onClick: () => undefined },
            })
          }
        >
          Thông báo lỗi
        </Button>
      </KitItem>

      <KitItem k="dialog" note="Dialog, AlertDialog và ConfirmDialog (Dialog của mọi hộp xác nhận ở Quản trị).">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary" className="w-full" data-testid="kit-dialog-trigger">
              Mở hộp thoại
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Khóa Sự kiện?</DialogTitle>
              <DialogDescription>Người mua không đặt được vé mới cho tới khi mở khóa.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="destructive" className="w-full">
                Khóa
              </Button>
              <DialogClose asChild>
                <Button variant="secondary" className="w-full">
                  Hủy
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialogDemo />
        <ConfirmDialogDemo />
      </KitItem>

      <KitItem k="sheet">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary" className="w-full" data-testid="kit-sheet-trigger">
              Mở Sheet
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>Chính sách hoàn vé</SheetTitle>
              <SheetDescription>Sheet từ dưới lên; Esc, bấm nền mờ hoặc nút Đóng đều đóng.</SheetDescription>
            </SheetHeader>
            <p className="text-body">Ban tổ chức hoàn vé trước ngày diễn ra 3 ngày.</p>
            <SheetClose asChild>
              <Button variant="primary-on-light" className="w-full">
                Đã hiểu
              </Button>
            </SheetClose>
          </SheetContent>
        </Sheet>
      </KitItem>

      <KitItem k="popover-menu" note="DropdownMenu: mục cao 40, mục phá hủy chữ danger, cuối menu sau vạch ngăn.">
        <div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Thao tác cho lan.nguyen">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>lan.nguyen</DropdownMenuLabel>
              <DropdownMenuItem>Đổi tên hiển thị</DropdownMenuItem>
              <DropdownMenuItem>Khóa đăng nhập</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-variant="destructive" className="text-danger-text focus:text-danger-text">
                Xóa tài khoản
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </KitItem>

      <KitItem k="tooltip">
        <div className="flex items-center gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Cài đặt" data-testid="kit-tooltip-trigger">
                <Settings aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Cài đặt</TooltipContent>
          </Tooltip>
          <p className="text-body-sm text-muted-foreground">Rê chuột hoặc Tab tới nút để xem tooltip.</p>
        </div>
      </KitItem>

      <KitItem k="tabs" note="Gạch chân; phím mũi tên chuyển tab.">
        <Tabs defaultValue="overview">
          <TabsList aria-label="Tab mẫu của Sự kiện">
            <TabsTrigger value="overview">Tổng quan</TabsTrigger>
            <TabsTrigger value="orders">Đơn</TabsTrigger>
            <TabsTrigger value="checkin">Check-in</TabsTrigger>
            <TabsTrigger value="members" disabled>
              Thành viên
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <p className="text-body-sm text-muted-foreground">Nội dung tab Tổng quan.</p>
          </TabsContent>
          <TabsContent value="orders">
            <p className="text-body-sm text-muted-foreground">Nội dung tab Đơn.</p>
          </TabsContent>
          <TabsContent value="checkin">
            <p className="text-body-sm text-muted-foreground">Nội dung tab Check-in.</p>
          </TabsContent>
        </Tabs>
      </KitItem>

      <KitItem k="segmented-control" note="RangePicker của Tổng quan BTC (nút bật/tắt aria-pressed).">
        <div>
          <RangePicker value={range} onSelect={setRange} />
        </div>
      </KitItem>

      <KitItem k="data-table" wide note="OrdersTable (từ md) và OrdersList (dưới md) của tab Đơn; kit hiện cả hai ở mọi bề rộng.">
        <KitCard className="[&_[data-slot=event-orders-table]]:block [&_table]:min-w-[48rem]">
          <OrdersTable orders={SAMPLE_ORDERS} now={ORDERS_NOW} onOpen={noop} />
        </KitCard>
        <KitCard className="[&_[data-slot=event-orders-list]]:flex">
          <KitScroll>
            <OrdersList orders={SAMPLE_ORDERS} now={ORDERS_NOW} onOpen={noop} />
          </KitScroll>
        </KitCard>
      </KitItem>

      <KitItem k="progress-bar">
        <KitSample label="Trên thẻ (tone card)">
          <ProgressBar tone="card" value={120} max={200} label="Vé đã bán" valueText="120 trên 200 Vé đã bán" />
        </KitSample>
        <KitSample label="Trên mực (tone stage)">
          <StageBlock className="w-full">
            <ProgressBar tone="stage" value={87} max={170} label="Đã check-in" valueText="87 trên 170 Vé đã check-in" />
          </StageBlock>
        </KitSample>
      </KitItem>

      <KitItem k="countdown-chip">
        <KitSample label="Trên nền sáng">
          <CountdownChip seconds={754} surface="light" />
        </KitSample>
        <KitSample label="Trên mực; đang xác nhận">
          <StageBlock className="flex w-full flex-wrap gap-3">
            <CountdownChip seconds={754} />
            <CountdownChip seconds={0} confirming />
          </StageBlock>
        </KitSample>
      </KitItem>

      <KitItem k="empty-state">
        <KitRegion title="Trạng thái trống">
          <KitCard>
            <EmptyState
              icon={Inbox}
              title="Chưa có Đơn nào"
              description="Đơn của bạn sẽ hiện ở đây sau khi đặt vé."
              action={<Button variant="secondary">Xem sự kiện</Button>}
            />
          </KitCard>
        </KitRegion>
      </KitItem>

      <KitItem k="skeleton" note="Không có khóa riêng trong frontmatter (DESIGN › skeleton): khối sunken, cùng bo góc với phần tử thật.">
        <div role="status" aria-busy="true" className="flex min-w-0 flex-col gap-2">
          <span className="sr-only">Đang tải mẫu</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <div className="flex gap-2">
            <Skeleton className="h-10 w-28 rounded-full" />
            <Skeleton className="h-36 flex-1 rounded-xl" />
          </div>
        </div>
      </KitItem>
    </KitGroup>
  );
}
