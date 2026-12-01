'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ADMIN_PATH,
  ErrorCode,
  EventReportGroupFilter,
  formatVnDate,
  type SuspendedPaymentServiceOrganization,
} from '@tickee/contracts';
import { CircleCheck } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ADMIN_QUERY_KEY,
  DEAD_LETTER_JOBS_QUERY_KEY,
  fetchDeadLetterJobs,
  fetchSuspendedPaymentServices,
  requeueDeadLetterJob,
  resumePaymentService,
  SUSPENDED_PAYMENT_SERVICES_QUERY_KEY,
} from '@/lib/admin/api';
import { EVENT_REPORTS_TAB, eventReportGroupsQueryKey, fetchEventReportGroups } from '@/lib/admin/moderation';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';

import { AdminLoading, isAdminGateError, useAdminGate } from './admin-gate';
import {
  DEAD_LETTER_EMPTY,
  DEAD_LETTER_EMPTY_DESCRIPTION,
  DeadLetterTable,
  RequeueDialog,
  type RequeueableDeadLetterJob,
} from './dead-letter-jobs';
import { EventReportsPanel } from './event-reports';
import { ResumeDialog, SUSPENDED_EMPTY, SUSPENDED_EMPTY_DESCRIPTION, SuspendedTable } from './suspended-payment-services';

/** Tab mặc định (Story 4.2-b): BTC đang bị ngắt dịch vụ thanh toán. */
const PAYMENT_SERVICE_TAB = 'payment-service';
/** Tab thứ hai (Story 4.6-d): job pg-boss trong dead-letter. */
const DEAD_LETTER_TAB = 'dead-letter';
/** Tab cuối (Story 7.4-b): mục Báo cáo, nhóm theo Sự kiện. */
const REPORTS_TAB = EVENT_REPORTS_TAB;
type AdminTab = typeof PAYMENT_SERVICE_TAB | typeof DEAD_LETTER_TAB | typeof REPORTS_TAB;
/** Tab mặc định (không ghi vào URL). */
const DEFAULT_TAB: AdminTab = PAYMENT_SERVICE_TAB;

const isAdminTab = (value: string | null): value is AdminTab =>
  value === PAYMENT_SERVICE_TAB || value === DEAD_LETTER_TAB || value === REPORTS_TAB;

/** Đường của `/admin` mở sẵn `tab` (tab mặc định không ghi vào URL). */
const adminTabPath = (tab: AdminTab) => (tab === DEFAULT_TAB ? ADMIN_PATH : `${ADMIN_PATH}?tab=${tab}`);

/**
 * Trạng thái của BTC đã đổi ở nơi khác (Quản trị Tingee khác, hay dịch vụ thanh toán đã về qua đường khác), BTC không
 * còn, hoặc job không còn trong dead-letter (đã requeue ở nơi khác): tải lại danh sách.
 */
const isStale = (error: unknown) =>
  hasErrorCode(error, ErrorCode.PAYMENT_SERVICE_NOT_SUSPENDED) ||
  hasErrorCode(error, ErrorCode.DEAD_LETTER_JOB_GONE) ||
  hasErrorCode(error, ErrorCode.NOT_FOUND);

/** Toast của `isStale`. */
const staleMessage = (error: unknown) => {
  if (hasErrorCode(error, ErrorCode.NOT_FOUND)) return 'BTC này không còn tồn tại. Đã tải lại danh sách.';
  if (hasErrorCode(error, ErrorCode.DEAD_LETTER_JOB_GONE)) return 'Job không còn trong dead-letter.';
  return 'Trạng thái của BTC đã đổi. Đã tải lại danh sách.';
};

/**
 * Khu Quản trị Tingee. Tab "Tạm ngừng bán" (Story 4.2-b, mặc định): BTC đang bị ngắt dịch vụ thanh toán (ngắt lâu nhất
 * trước), "Mở lại" qua `Dialog`. Tab "Dead-letter" (Story 4.6-d): job pg-boss hết retry (mới nhất trước), "Requeue" từng
 * job qua `Dialog`. Tab "Báo cáo" (Story 7.4-b, `event-reports.tsx`): nhóm báo cáo theo Sự kiện, lọc "Chờ xử lý"/"Tất
 * cả", link tới trang chi tiết. Cổng quyền (`useAdminGate`, dùng chung với trang chi tiết) đọc theo danh sách của tab
 * đang mở. Thao tác của mọi tab dùng chung cách xử lý lỗi.
 *
 * URL là nguồn của tab đang mở (`?tab=`, tab mặc định không ghi vào URL; mẫu tab của trang Sự kiện): link "Quay lại" của
 * trang chi tiết báo cáo về đúng tab "Báo cáo". Bấm tab → thay URL bằng `history.replaceState` (Next đồng bộ
 * `useSearchParams`, không tải lại trang).
 */
export function AdminConsole() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: AdminTab = isAdminTab(tabParam) ? tabParam : DEFAULT_TAB;
  const selectTab = (value: string) => {
    if (!isAdminTab(value) || value === tab) return;
    window.history.replaceState(null, '', value === DEFAULT_TAB ? pathname : `${pathname}?tab=${value}`);
  };
  const [reportFilter, setReportFilter] = useState<EventReportGroupFilter>(EventReportGroupFilter.PENDING);
  const [resuming, setResuming] = useState<SuspendedPaymentServiceOrganization | null>(null);
  const [requeuing, setRequeuing] = useState<RequeueableDeadLetterJob | null>(null);

  const suspended = useQuery({
    queryKey: SUSPENDED_PAYMENT_SERVICES_QUERY_KEY,
    queryFn: ({ signal }) => fetchSuspendedPaymentServices(signal),
    enabled: tab === PAYMENT_SERVICE_TAB,
  });
  const deadLetters = useQuery({
    queryKey: DEAD_LETTER_JOBS_QUERY_KEY,
    queryFn: ({ signal }) => fetchDeadLetterJobs(signal),
    enabled: tab === DEAD_LETTER_TAB,
  });
  const reports = useQuery({
    queryKey: eventReportGroupsQueryKey(reportFilter),
    queryFn: ({ signal }) => fetchEventReportGroups(reportFilter, signal),
    enabled: tab === REPORTS_TAB,
    // Đổi bộ lọc: giữ bảng cũ tới khi bảng mới về (không nhảy sang skeleton).
    placeholderData: keepPreviousData,
  });
  /** Danh sách của tab đang mở: quyết định cổng quyền (mạng không được phép, không quyền, hết phiên). */
  const active = tab === DEAD_LETTER_TAB ? deadLetters : tab === REPORTS_TAB ? reports : suspended;
  const gate = useAdminGate(active.error, adminTabPath(tab));

  /** Tải lại danh sách của tab đang mở (các tab khác đọc lại khi được mở). */
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ADMIN_QUERY_KEY });

  /** Lỗi chung của một thao tác; trả `true` nếu đã xử lý (không cần hiện lỗi tại chỗ). */
  const handleActionError = (error: unknown): boolean => {
    if (hasErrorCode(error, ErrorCode.CONSENT_REQUIRED)) return true;
    if (isAdminGateError(error)) {
      // Tải lại để trang chuyển sang đúng trạng thái (không quyền hoặc sang đăng nhập).
      refresh();
      return true;
    }
    if (isStale(error)) {
      toast.info(staleMessage(error));
      refresh();
      return true;
    }
    return false;
  };

  const resume = useMutation({
    mutationFn: (organization: SuspendedPaymentServiceOrganization) => resumePaymentService(organization.id),
    onSuccess: (_data, organization) => {
      setResuming(null);
      toast.success(`Đã mở lại dịch vụ thanh toán cho ${organization.name}.`);
      refresh();
    },
    onError: (error) => {
      if (handleActionError(error)) setResuming(null);
    },
  });
  const resumeFailure = resume.error && !isAdminGateError(resume.error) && !isStale(resume.error) ? resume.error : null;

  const requeue = useMutation({
    mutationFn: (job: RequeueableDeadLetterJob) => requeueDeadLetterJob(job.id),
    onSuccess: (_data, job) => {
      setRequeuing(null);
      toast.success(`Đã requeue job vào ${job.sourceQueue}.`);
      refresh();
    },
    onError: (error) => {
      if (handleActionError(error)) setRequeuing(null);
    },
  });
  const requeueFailure =
    requeue.error && !isAdminGateError(requeue.error) && !isStale(requeue.error) ? requeue.error : null;

  if (gate) return gate;

  let body;
  if (tab === REPORTS_TAB) {
    body = <EventReportsPanel filter={reportFilter} onFilterChange={setReportFilter} groups={reports} />;
  } else if (tab === DEAD_LETTER_TAB) {
    if (deadLetters.data) {
      body =
        deadLetters.data.items.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title={DEAD_LETTER_EMPTY}
            description={DEAD_LETTER_EMPTY_DESCRIPTION}
            className="rounded-lg bg-card px-card-padding shadow-card"
          />
        ) : (
          <DeadLetterTable
            jobs={deadLetters.data.items}
            total={deadLetters.data.total}
            onRequeue={(job) => {
              requeue.reset();
              setRequeuing(job);
            }}
          />
        );
    } else if (deadLetters.isError) {
      body = (
        <StatusBanner
          tone="danger"
          title="Chưa tải được danh sách dead-letter"
          description={messageOf(deadLetters.error)}
          action={
            <Button type="button" variant="link" size="sm" onClick={() => void deadLetters.refetch()}>
              Thử lại
            </Button>
          }
        />
      );
    } else {
      body = <AdminLoading />;
    }
  } else if (suspended.data) {
      body =
        suspended.data.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title={SUSPENDED_EMPTY}
            description={SUSPENDED_EMPTY_DESCRIPTION}
            className="rounded-lg bg-card px-card-padding shadow-card"
          />
        ) : (
          <SuspendedTable
            organizations={suspended.data}
            onResume={(organization) => {
              resume.reset();
              setResuming(organization);
            }}
          />
        );
    } else if (suspended.isError) {
      body = (
        <StatusBanner
          tone="danger"
          title="Chưa tải được danh sách BTC"
          description={messageOf(suspended.error)}
          action={
            <Button type="button" variant="link" size="sm" onClick={() => void suspended.refetch()}>
              Thử lại
            </Button>
          }
        />
      );
  } else {
    body = <AdminLoading />;
  }

  return (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading eyebrow="Quản trị Tingee" title="Quản trị" />
      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList aria-label="Mục quản trị">
          <TabsTrigger value={PAYMENT_SERVICE_TAB}>Tạm ngừng bán</TabsTrigger>
          <TabsTrigger value={DEAD_LETTER_TAB}>Dead-letter</TabsTrigger>
          <TabsTrigger value={REPORTS_TAB}>Báo cáo</TabsTrigger>
        </TabsList>
        <TabsContent value={PAYMENT_SERVICE_TAB}>{tab === PAYMENT_SERVICE_TAB ? body : null}</TabsContent>
        <TabsContent value={DEAD_LETTER_TAB}>{tab === DEAD_LETTER_TAB ? body : null}</TabsContent>
        <TabsContent value={REPORTS_TAB}>{tab === REPORTS_TAB ? body : null}</TabsContent>
      </Tabs>
      <ResumeDialog
        organization={resuming}
        pending={resume.isPending}
        failure={resumeFailure}
        onConfirm={(organization) => !resume.isPending && resume.mutate(organization)}
        onClose={() => {
          resume.reset();
          setResuming(null);
        }}
      />
      <RequeueDialog
        job={requeuing}
        pending={requeue.isPending}
        failure={requeueFailure}
        onConfirm={(job) => !requeue.isPending && requeue.mutate(job)}
        onClose={() => {
          requeue.reset();
          setRequeuing(null);
        }}
      />
    </div>
  );
}
