'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminEventReportPath,
  ErrorCode,
  EVENT_REPORT_REASON_LABEL,
  eventPagePath,
  formatVnDateTime,
  ModerationTarget,
  type AdminEventReport,
  type LockState,
  type ModerationLogEntry,
} from '@tickee/contracts';
import { ArrowLeft, CalendarX } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ADMIN_QUERY_KEY } from '@/lib/admin/api';
import {
  ADMIN_EVENT_REPORTS_TAB_PATH,
  CANCEL_EVENT_LABEL,
  CANCEL_EVENT_TOAST,
  canCancelLockedEvent,
  closeReportsToast,
  EVENT_REPORT_GROUP_STATUS_BADGE,
  EVENT_REPORT_STATUS_BADGE,
  EVENT_STATUS_LABEL,
  eventReportGroupQueryKey,
  fetchEventReportGroup,
  isSettledLockedEventCancelError,
  isSettledModerationError,
  LOCKED_LABEL,
  MODERATION_ACTION_LABEL,
  MODERATION_TARGET_LABEL,
  moderationActorLabel,
  moderationDoneToast,
  ModerationKind,
  NOTHING_TO_LOCK,
  postCloseEventReports,
  postLockedEventCancel,
  postModeration,
  unlockButtonLabel,
  type ModerationRequest,
} from '@/lib/admin/moderation';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { newFunnelId } from '@/lib/event/funnel';

import { AdminLoading, isAdminGateError, useAdminGate } from '../../admin-gate';
import { EVENT_REPORTS_EMPTY } from '../../event-reports';
import { CancelLockedEventDialog, CloseReportsDialog, LockDialog, UnlockDialog } from './moderation-dialogs';
import { OrganizationEvents, RefundsCsvButton } from './organization-events';

/** `Dialog` đang mở (mỗi lúc tối đa một, không chồng nhau). */
type OpenDialog =
  | { kind: 'lock' }
  | { kind: 'unlock'; target: ModerationTarget }
  | { kind: 'close' }
  | { kind: 'cancel' };

const EYEBROW = 'Quản trị Tingee · Báo cáo';

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className="text-body wrap-break-word">{children}</dd>
    </div>
  );
}

/** Khóa đang có của Sự kiện hay BTC: badge danger "Bị khóa", lúc khóa (giờ Việt Nam) và lý do. */
function LockInfo({ lock }: { lock: LockState | null }) {
  if (!lock) return <span className="text-muted-foreground">Không bị khóa</span>;
  return (
    <span className="flex flex-col items-start gap-1" data-slot="lock-state">
      <StatusBadge tone="danger">{LOCKED_LABEL}</StatusBadge>
      <span className="text-body-sm tabular-nums">Khóa lúc {formatVnDateTime(lock.lockedAt)}</span>
      <span className="wrap-break-word whitespace-pre-line">Lý do: {lock.reason}</span>
    </span>
  );
}

export function Card({
  title,
  slot,
  children,
}: {
  title: string;
  slot: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-slot={slot}
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <h2 id={titleId} className="text-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ReportsTable({ reports }: { reports: AdminEventReport[] }) {
  if (reports.length === 0) return <p className="text-body text-muted-foreground">{EVENT_REPORTS_EMPTY}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Lý do</TableHead>
          <TableHead>Mô tả</TableHead>
          <TableHead>Lúc gửi</TableHead>
          <TableHead>Trạng thái</TableHead>
          <TableHead>Nhóm IP</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {reports.map((report) => {
          const status = EVENT_REPORT_STATUS_BADGE[report.status];
          return (
            <TableRow key={report.id} data-slot="admin-event-report-row" className="align-top">
              <TableCell className="max-w-56 min-w-40 align-top wrap-break-word whitespace-normal">
                {EVENT_REPORT_REASON_LABEL[report.reason]}
              </TableCell>
              <TableCell className="max-w-96 min-w-48 align-top wrap-break-word whitespace-pre-line">
                {report.description ?? <span className="text-muted-foreground">Không có mô tả</span>}
              </TableCell>
              <TableCell className="align-top tabular-nums">{formatVnDateTime(report.createdAt)}</TableCell>
              <TableCell className="align-top">
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
              </TableCell>
              <TableCell className="align-top font-mono tabular-nums">{report.reporterIpLabel}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function LogTable({ log }: { log: ModerationLogEntry[] }) {
  if (log.length === 0) return <p className="text-body text-muted-foreground">Chưa có lần khóa hay mở khóa nào.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Hành động</TableHead>
          <TableHead>Đối tượng</TableHead>
          <TableHead>Người làm</TableHead>
          <TableHead>Lúc</TableHead>
          <TableHead>Lý do</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {log.map((entry) => (
          <TableRow key={entry.id} data-slot="moderation-log-row" className="align-top">
            <TableCell className="align-top font-medium">{MODERATION_ACTION_LABEL[entry.action]}</TableCell>
            <TableCell className="align-top">{MODERATION_TARGET_LABEL[entry.target]}</TableCell>
            <TableCell className="align-top break-all whitespace-normal">{moderationActorLabel(entry)}</TableCell>
            <TableCell className="align-top tabular-nums">{formatVnDateTime(entry.createdAt)}</TableCell>
            <TableCell className="max-w-96 min-w-48 align-top wrap-break-word whitespace-pre-line">{entry.reason}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BackLink() {
  return (
    <div>
      <Button asChild variant="link" size="sm">
        <Link href={ADMIN_EVENT_REPORTS_TAB_PATH}>
          <ArrowLeft aria-hidden="true" />
          Quay lại
        </Link>
      </Button>
    </div>
  );
}

/**
 * Trang chi tiết một nhóm báo cáo `/admin/bao-cao/:eventId` (Story 7.4-b, FR-35, R-1): Sự kiện (tên, link trang công
 * khai, trạng thái, khóa), BTC (tên, khóa), trạng thái xử lý, mọi báo cáo (lý do, mô tả, lúc gửi, trạng thái, nhãn nhóm IP;
 * không có email hay tên người báo cáo) và nhật ký khóa/mở khóa mới trước (hành động, đối tượng, email người làm, lúc, lý
 * do). Thao tác qua `Dialog` (mỗi lúc một, không chồng nhau): "Khóa" (Sự kiện hoặc BTC; tắt kèm lý do khi cả hai đều đang
 * bị khóa), "Mở khóa Sự kiện"/"Mở khóa BTC" (chỉ khi đối tượng đang bị khóa), "Đánh dấu đã xử lý" (chỉ khi còn báo cáo
 * mở). "Quay lại" về tab "Báo cáo" của `/admin`.
 *
 * Story 7.5: "Hủy Sự kiện" (`button-destructive`) chỉ khi Sự kiện `published`/`hidden` và Sự kiện hoặc BTC đang bị khóa;
 * `Dialog` tải số liệu xem trước, lý do bắt buộc. Thành công → toast, tải lại chi tiết, danh sách nhóm và Sự kiện của
 * BTC. `409 EVENT_STATUS_CONFLICT`/`EVENT_NOT_LOCKED` coi là đã dứt khoát (đóng `Dialog`, toast, tải lại). BTC đang bị
 * khóa → thẻ BTC có bảng Sự kiện đang bán, ẩn hoặc đã hủy; Sự kiện đã hủy → "Tải CSV hoàn tiền".
 *
 * Cổng quyền như trang `/admin` (`useAdminGate`; `401` → đăng nhập rồi quay về trang này). Sự kiện nháp hay id sai
 * (`404 EVENT_NOT_FOUND`) → `empty-state` "Không tìm thấy Sự kiện này." + link về tab "Báo cáo".
 *
 * Mỗi lần mở `Dialog` sinh một `Idempotency-Key` mang trong biến của mutation: "Thử lại" sau lỗi mạng/5xx dùng lại
 * khóa đó; thành công hoặc lỗi đã chốt (`404`, `400`, và với lệnh hủy `409 EVENT_STATUS_CONFLICT`/`EVENT_NOT_LOCKED`:
 * toast + tải lại chi tiết và danh sách) thì bỏ khóa. Lỗi chặn trang (mạng không được phép, mất cờ, hết phiên) → đóng `Dialog`, tải
 * lại để trang chuyển sang trạng thái chặn. Xong một thao tác thì focus về tiêu đề trang (nút vừa bấm có thể biến mất).
 */
export function EventReportDetail({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const nothingToLockId = useId();
  const detail = useQuery({
    queryKey: eventReportGroupQueryKey(eventId),
    queryFn: ({ signal }) => fetchEventReportGroup(eventId, signal),
  });
  const gate = useAdminGate(detail.error, adminEventReportPath(eventId));

  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  /** Đổi mỗi lần mở `Dialog`: `Dialog` mount mới, ô lý do và lựa chọn bắt đầu lại. */
  const [dialogSeq, setDialogSeq] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  /** Khóa idempotency của lần mở `Dialog` đang dở; `null` sau khi có kết quả dứt khoát. */
  const attempt = useRef<string | null>(null);
  /** `Dialog` vừa đóng vì có kết quả: focus về tiêu đề thay cho nút mở (nút đó có thể vừa biến mất). */
  const leaving = useRef(false);

  /** Tải lại chi tiết, danh sách nhóm và Sự kiện của BTC (cùng gốc khóa của khu admin). */
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ADMIN_QUERY_KEY });

  /** Có kết quả dứt khoát: bỏ khóa, đóng `Dialog`. */
  const settle = () => {
    attempt.current = null;
    leaving.current = true;
    setFailure(null);
    setDialog(null);
  };

  const handleError = (error: unknown, settled: (error: unknown) => boolean = isSettledModerationError) => {
    // Đồng ý NĐ 13: `Providers` chuyển sang màn đồng ý.
    if (hasErrorCode(error, ErrorCode.CONSENT_REQUIRED)) return;
    if (isAdminGateError(error)) {
      settle();
      refresh();
      return;
    }
    if (settled(error)) {
      settle();
      toast.error(messageOf(error));
      refresh();
      return;
    }
    // Mạng, 5xx…: giữ `Dialog`, nội dung và khóa để "Thử lại".
    setFailure(messageOf(error));
  };

  const moderate = useMutation({
    mutationFn: ({ key, request }: { key: string; request: ModerationRequest }) => postModeration(request, key),
    onSuccess: (_status, { request }) => {
      settle();
      toast.success(moderationDoneToast(request));
      refresh();
    },
    onError: (error) => handleError(error),
  });
  const closeReports = useMutation({
    mutationFn: ({ key }: { key: string }) => postCloseEventReports(eventId, key),
    onSuccess: (result) => {
      settle();
      toast.success(closeReportsToast(result.closedCount));
      refresh();
    },
    onError: (error) => handleError(error),
  });
  const cancelEvent = useMutation({
    mutationFn: ({ key, reason }: { key: string; reason: string }) => postLockedEventCancel(eventId, reason, key),
    onSuccess: () => {
      settle();
      toast.success(CANCEL_EVENT_TOAST);
      refresh();
    },
    onError: (error) => handleError(error, isSettledLockedEventCancelError),
  });
  const pending = moderate.isPending || closeReports.isPending || cancelEvent.isPending;

  const openDialog = (next: OpenDialog) => {
    if (pending) return;
    // Mỗi lần mở là một lần thao tác mới: khóa mới.
    attempt.current = newFunnelId();
    leaving.current = false;
    moderate.reset();
    closeReports.reset();
    cancelEvent.reset();
    setFailure(null);
    setDialogSeq((n) => n + 1);
    setDialog(next);
  };
  const closeDialog = () => {
    if (pending) return;
    attempt.current = null;
    setFailure(null);
    setDialog(null);
  };
  /** Khóa của lần mở đang dở (giữ khi "Thử lại"). */
  const keyOf = () => (attempt.current ??= newFunnelId());

  const runModeration = (request: ModerationRequest) => {
    if (pending) return;
    setFailure(null);
    moderate.mutate({ key: keyOf(), request });
  };

  const returnFocus = (event: Event) => {
    if (!leaving.current) return;
    leaving.current = false;
    event.preventDefault();
    titleRef.current?.focus();
  };

  if (gate) return gate;

  if (!detail.data) {
    let body;
    if (hasErrorCode(detail.error, ErrorCode.EVENT_NOT_FOUND)) {
      body = (
        <>
          <PageHeading eyebrow={EYEBROW} title="Báo cáo Sự kiện" />
          <EmptyState
            icon={CalendarX}
            title="Không tìm thấy Sự kiện này."
            description="Sự kiện không tồn tại hoặc chưa mở bán."
            className="rounded-xl bg-card px-card-padding shadow-card"
            action={
              <Button asChild variant="primary" size="sm">
                <Link href={ADMIN_EVENT_REPORTS_TAB_PATH}>Về danh sách báo cáo</Link>
              </Button>
            }
          />
        </>
      );
    } else if (detail.isError) {
      body = (
        <>
          <PageHeading eyebrow={EYEBROW} title="Báo cáo Sự kiện" />
          <StatusBanner
            tone="danger"
            title="Chưa tải được báo cáo"
            description={messageOf(detail.error)}
            action={
              <Button type="button" variant="link" size="sm" onClick={() => void detail.refetch()}>
                Thử lại
              </Button>
            }
          />
        </>
      );
    } else {
      body = <AdminLoading />;
    }
    return (
      <div className="flex flex-col gap-section">
        <BackLink />
        {body}
      </div>
    );
  }

  const { event, organization, status, openCount, reports, log } = detail.data;
  const statusBadge = EVENT_REPORT_GROUP_STATUS_BADGE[status];
  const nothingToLock = event.lock !== null && organization.lock !== null;
  const cancellable = canCancelLockedEvent(event, organization);
  const publicPath = eventPagePath(event.slug);
  const dialogProps = { pending, failure, onClose: closeDialog, onCloseAutoFocus: returnFocus };

  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="event-report-detail">
      <BackLink />
      <PageHeading eyebrow={EYEBROW} title={event.name} titleRef={titleRef} />

      <section
        aria-label="Xử lý báo cáo"
        data-slot="event-report-actions"
        className="flex min-w-0 flex-wrap items-start justify-between gap-stack rounded-xl bg-card p-card-padding shadow-card"
      >
        <div className="flex min-w-0 flex-col items-start gap-1">
          <p className="text-body-sm text-muted-foreground">Trạng thái xử lý</p>
          <StatusBadge tone={statusBadge.tone}>{statusBadge.label}</StatusBadge>
          <p className="text-body-sm text-muted-foreground tabular-nums" data-slot="event-report-open-count">
            {openCount} báo cáo chờ xử lý / {reports.length} báo cáo
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-stack">
          {openCount > 0 ? (
            <Button
              type="button"
              variant="secondary"
              loading={closeReports.isPending}
              onClick={() => openDialog({ kind: 'close' })}
            >
              Đánh dấu đã xử lý
            </Button>
          ) : null}
          <div className="flex flex-col items-start gap-1">
            <Button
              type="button"
              variant="destructive"
              disabled={nothingToLock}
              aria-describedby={nothingToLock ? nothingToLockId : undefined}
              onClick={() => openDialog({ kind: 'lock' })}
            >
              Khóa
            </Button>
            {nothingToLock ? (
              <p id={nothingToLockId} className="text-body-sm text-muted-foreground">
                {NOTHING_TO_LOCK}
              </p>
            ) : null}
          </div>
          {cancellable ? (
            <Button
              type="button"
              variant="destructive"
              data-slot="cancel-locked-event"
              loading={cancelEvent.isPending}
              onClick={() => openDialog({ kind: 'cancel' })}
            >
              {CANCEL_EVENT_LABEL}
            </Button>
          ) : null}
        </div>
      </section>

      <div className="grid min-w-0 items-start gap-section md:grid-cols-2">
        <Card title="Sự kiện" slot="moderated-event">
          <dl className="flex flex-col gap-stack">
            <Row label="Tên">{event.name}</Row>
            <Row label="Trang công khai">
              <a
                href={publicPath}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-label text-brand-text underline underline-offset-3"
              >
                {publicPath}
                <span className="sr-only"> (mở tab mới)</span>
              </a>
            </Row>
            <Row label="Trạng thái">{EVENT_STATUS_LABEL[event.status]}</Row>
            <Row label="Khóa">
              <LockInfo lock={event.lock} />
            </Row>
          </dl>
          {event.lock ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => openDialog({ kind: 'unlock', target: ModerationTarget.EVENT })}
              >
                {unlockButtonLabel(ModerationTarget.EVENT)}
              </Button>
            </div>
          ) : null}
          {event.status === 'cancelled' ? <RefundsCsvButton eventId={event.id} /> : null}
        </Card>
        <Card title="BTC" slot="moderated-organization">
          <dl className="flex flex-col gap-stack">
            <Row label="Tên">{organization.name}</Row>
            <Row label="Khóa">
              <LockInfo lock={organization.lock} />
            </Row>
          </dl>
          {organization.lock ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => openDialog({ kind: 'unlock', target: ModerationTarget.ORGANIZATION })}
              >
                {unlockButtonLabel(ModerationTarget.ORGANIZATION)}
              </Button>
            </div>
          ) : null}
          {organization.lock ? <OrganizationEvents organizationId={organization.id} /> : null}
        </Card>
      </div>

      <Card title={`Báo cáo (${reports.length})`} slot="admin-event-reports">
        <ReportsTable reports={reports} />
      </Card>
      <Card title="Nhật ký khóa" slot="moderation-log">
        <LogTable log={log} />
      </Card>

      <LockDialog
        key={`lock-${dialogSeq}`}
        open={dialog?.kind === 'lock'}
        event={event}
        organization={organization}
        onConfirm={(target, reason) =>
          runModeration({
            kind: ModerationKind.LOCK,
            target,
            id: target === ModerationTarget.EVENT ? event.id : organization.id,
            reason,
          })
        }
        {...dialogProps}
      />
      <UnlockDialog
        key={`unlock-${dialogSeq}`}
        open={dialog?.kind === 'unlock'}
        target={dialog?.kind === 'unlock' ? dialog.target : ModerationTarget.EVENT}
        onConfirm={(reason) => {
          if (dialog?.kind !== 'unlock') return;
          runModeration({
            kind: ModerationKind.UNLOCK,
            target: dialog.target,
            id: dialog.target === ModerationTarget.EVENT ? event.id : organization.id,
            reason,
          });
        }}
        {...dialogProps}
      />
      <CancelLockedEventDialog
        key={`cancel-${dialogSeq}`}
        open={dialog?.kind === 'cancel'}
        eventId={event.id}
        onConfirm={(reason) => {
          if (pending) return;
          setFailure(null);
          cancelEvent.mutate({ key: keyOf(), reason });
        }}
        {...dialogProps}
      />
      <CloseReportsDialog
        key={`close-${dialogSeq}`}
        open={dialog?.kind === 'close'}
        openCount={openCount}
        onConfirm={() => {
          if (pending) return;
          setFailure(null);
          closeReports.mutate({ key: keyOf() });
        }}
        {...dialogProps}
      />
    </div>
  );
}
