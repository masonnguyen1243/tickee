'use client';

import { EventOrderFilter, formatVnd } from '@tickee/contracts';
import { useEffect, useState } from 'react';

import { BottomTabBar } from '@/components/tickee/bottom-tab-bar';
import { DashboardHeaderBar } from '@/components/tickee/dashboard-shell';
import { DashboardSidebar } from '@/components/tickee/dashboard-sidebar';
import { OrganizationSwitcher } from '@/components/tickee/organization-switcher';
import { PageHeading } from '@/components/tickee/page-heading';
import { Pagination } from '@/components/tickee/pagination';
import { ProgressBar } from '@/components/tickee/progress-bar';
import { StatCard } from '@/components/tickee/stat-card';
import { StatusBadge } from '@/components/tickee/status-badge';
import { WizardStepper } from '@/components/tickee/wizard-stepper';
import { GENERIC_ERROR } from '@/lib/api/message-of';
import { checkinProgressCaption } from '@/lib/checkin/progress-view';
import { DEFAULT_PAGE_SIZE, type PageSize } from '@/lib/reporting/pagination';

import { Card as KeyValueCard, Row } from '../../(admin)/admin/bao-cao/[eventId]/event-report-detail';
import { ReviewList, ReviewTable } from '../../(dashboard)/btc/[orgId]/can-xu-ly/review-queue-list';
import { WIZARD_STEPS } from '../../(dashboard)/btc/[orgId]/su-kien/event-wizard';
import { CheckinProgressView } from '../../(dashboard)/btc/[orgId]/su-kien/[eventId]/checkin-progress';
import { FilterChips } from '../../(dashboard)/btc/[orgId]/su-kien/[eventId]/orders-toolbar';
import { RevenueChart } from '../../(dashboard)/btc/[orgId]/tong-quan/revenue-chart';
import {
  EVENT_NAME,
  SAMPLE_CHECKIN_PROGRESS,
  SAMPLE_DAYS,
  SAMPLE_MEMBERSHIPS,
  SAMPLE_ORDER_COUNTS,
  SAMPLE_ORGANIZATION,
  SAMPLE_REVIEW_ITEMS,
} from './kit-data';
import { KitCard, KitGroup, KitInert, KitItem, KitSample, KitScroll } from './kit-frame';

const noop = () => undefined;

/** 250 Đơn, 20 Đơn/trang: 13 trang. */
const PAGER_TOTAL = 250;

/** Nhóm radio mẫu (`.radio-filter` trên `input type="radio"` thật, như form lọc báo cáo, khóa, xem trước Form mua). */
function RadioDemo({
  legend,
  slot,
  options,
}: {
  legend: string;
  slot: string;
  options: { value: string; label: string; checked?: boolean; disabled?: boolean }[];
}) {
  const [picked, setPicked] = useState(options.find((o) => o.checked)?.value ?? null);
  return (
    <fieldset data-slot={slot} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <legend className="mb-2 text-label">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-11 cursor-pointer items-center gap-2 text-body has-disabled:cursor-not-allowed"
        >
          <input
            type="radio"
            name={slot}
            value={option.value}
            checked={picked === option.value}
            disabled={option.disabled}
            onChange={() => setPicked(option.value)}
            className="radio-filter"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

/** Chip lọc giữ chip đang chọn trong trang. */
function FilterChipsDemo() {
  const [status, setStatus] = useState<EventOrderFilter | null>(EventOrderFilter.PAID);
  return <FilterChips status={status} counts={SAMPLE_ORDER_COUNTS} onSelect={setStatus} />;
}

/** Phân trang có ô "Mỗi trang" chạy thật (chỉ đổi state trong trang). */
function PageSizeDemo() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  return (
    <Pagination
      label="Phân trang mẫu có chọn cỡ trang"
      page={page}
      pageSize={pageSize}
      total={PAGER_TOTAL}
      onPageChange={setPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
    />
  );
}

/** "Thử lại" của mẫu lỗi: chỉ hiện spinner trong nút một giây, không gọi mạng. */
function CheckinProgressErrorDemo() {
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => setRetrying(false), 1_000);
    return () => clearTimeout(timer);
  }, [retrying]);
  return (
    <CheckinProgressView
      state={{ kind: 'error', message: GENERIC_ERROR, retrying, onRetry: () => setRetrying(true) }}
    />
  );
}

export function DashboardGroup() {
  return (
    <KitGroup title="Dashboard BTC & Quản trị Tingee">
      <KitItem k="radio-filter" note="Chưa chọn, chọn, tắt (Đang bị khóa) và xem trước Form mua (tắt, không mờ).">
        <RadioDemo
          legend="Lọc nhóm báo cáo"
          slot="kit-radio-filter"
          options={[
            { value: 'open', label: 'Chờ xử lý', checked: true },
            { value: 'all', label: 'Tất cả' },
          ]}
        />
        {/* Tắt kiểu "Đang bị khóa": viền `border`, nền `sunken`. */}
        <RadioDemo
          legend="Khóa"
          slot="lock-target"
          options={[
            { value: 'event', label: 'Sự kiện', checked: true },
            { value: 'organization', label: 'BTC đang bị khóa', disabled: true },
          ]}
        />
        {/* Tắt kiểu xem trước Form mua: viền `input-border`, nền `sunken`, không mờ. */}
        <RadioDemo
          legend="Trình độ"
          slot="purchase-form-field"
          options={[
            { value: 'new', label: 'Mới chơi', disabled: true },
            { value: 'pro', label: 'Đã thi đấu', disabled: true },
          ]}
        />
      </KitItem>

      <KitItem k="filter-chip" note="FilterChips của tab Đơn: chip bật (aria-pressed), chip tắt, chip đếm 0.">
        <KitCard>
          <FilterChipsDemo />
        </KitCard>
      </KitItem>

      <KitItem k="page-size-select" note="Ô “Mỗi trang” (select gốc) trong Pagination; đổi cỡ thì về trang 1.">
        <PageSizeDemo />
      </KitItem>

      <KitItem k="pagination" note="Dưới sm chỉ còn “Trang x/y”; từ sm có nút số trang.">
        <KitSample label="Trang đầu" stack>
          <Pagination
            label="Phân trang mẫu ở trang đầu"
            page={1}
            pageSize={20}
            total={PAGER_TOTAL}
            onPageChange={noop}
            onPageSizeChange={noop}
          />
        </KitSample>
        <KitSample label="Trang cuối" stack>
          <Pagination
            label="Phân trang mẫu ở trang cuối"
            page={13}
            pageSize={20}
            total={PAGER_TOTAL}
            onPageChange={noop}
            onPageSizeChange={noop}
          />
        </KitSample>
      </KitItem>

      <KitItem k="key-value-card" note="Card và Row của trang báo cáo Quản trị (danh sách dl).">
        <KeyValueCard title="Sự kiện" slot="kit-key-value-card">
          <dl className="flex flex-col gap-stack">
            <Row label="Tên">{EVENT_NAME}</Row>
            <Row label="Ban tổ chức">CLB Pickleball Quận 3</Row>
            <Row label="Trạng thái">
              <StatusBadge tone="success">Đang mở bán</StatusBadge>
            </Row>
            <Row label="Doanh thu">
              <span className="tabular-nums">{formatVnd(36_000_000)}</span>
            </Row>
          </dl>
        </KeyValueCard>
      </KitItem>

      <KitItem k="dashboard-topbar" wide note="DashboardHeaderBar (topbar mực, SiteHeader gọn): khung inert, không dính đỉnh.">
        <KitInert className="overflow-hidden rounded-xl [&_[data-slot=dashboard-header-bar]]:static">
          <DashboardHeaderBar />
        </KitInert>
      </KitItem>

      <KitItem k="dashboard-sidebar" note="Từ md (dưới lg chỉ còn icon); kit ép hiện ở mọi bề rộng, không dính, cao theo nội dung.">
        <KitInert className="w-fit max-w-full overflow-hidden rounded-xl border border-border [&_[data-slot=dashboard-sidebar]]:static [&_[data-slot=dashboard-sidebar]]:flex [&_[data-slot=dashboard-sidebar]]:h-auto">
          <DashboardSidebar
            organization={SAMPLE_ORGANIZATION}
            memberships={SAMPLE_MEMBERSHIPS}
            active="dashboard"
            reviewCount={3}
          />
        </KitInert>
      </KitItem>

      <KitItem k="organization-switcher" note="Bản trong Sheet “Thêm” (variant sheet).">
        <KitInert>
          <OrganizationSwitcher organization={SAMPLE_ORGANIZATION} memberships={SAMPLE_MEMBERSHIPS} variant="sheet" />
        </KitInert>
      </KitItem>

      <KitItem k="page-heading" note="Tên có “ — ” tách hai dòng như ở trang thật (h1): khung inert.">
        <KitInert>
          <PageHeading eyebrow="CLB Pickleball Quận 3" title={EVENT_NAME} />
        </KitInert>
      </KitItem>

      <KitItem k="bottom-tab-bar" note="Dưới md, dính đáy ở trang thật; kit ép tĩnh và hiện ở mọi bề rộng.">
        <KitInert className="overflow-hidden rounded-xl [&_[data-slot=bottom-tab-bar]]:static [&_[data-slot=bottom-tab-bar]]:block">
          <BottomTabBar
            organization={SAMPLE_ORGANIZATION}
            memberships={SAMPLE_MEMBERSHIPS}
            active="dashboard"
            reviewCount={3}
          />
        </KitInert>
      </KitItem>

      <KitItem k="stat-card">
        <div className="grid min-w-0 grid-cols-1 gap-grid-gap sm:grid-cols-2">
          <StatCard label="Vé đã bán" value="1.204" caption="+12% so với 30 ngày trước" />
          <StatCard
            label="Tỉ lệ check-in"
            value="51%"
            meter={
              <ProgressBar tone="card" value={87} max={170} label="Tỉ lệ check-in" valueText="87 trên 170 Vé đã check-in" />
            }
            caption="87/170 Vé · mọi Sự kiện"
          />
        </div>
      </KitItem>

      <KitItem k="stat-card-revenue">
        <StatCard variant="revenue" label="Doanh thu" value={formatVnd(36_000_000)} caption="+8% so với 30 ngày trước" />
      </KitItem>

      <KitItem
        k="checkin-progress"
        wide
        note="CheckinProgressView của tab Check-in (mục ngoài khóa components): đang tải, lỗi lần đầu, có số (tổng và theo Hạng vé)."
      >
        <div className="grid min-w-0 items-start gap-stack lg:grid-cols-3">
          <KitSample label="Đang tải" stack>
            <CheckinProgressView state={{ kind: 'loading' }} />
          </KitSample>
          <KitSample label="Lỗi (Thử lại không gọi mạng)" stack>
            <CheckinProgressErrorDemo />
          </KitSample>
          <KitSample label="Có số" stack>
            <CheckinProgressView
              state={{
                kind: 'ready',
                ...SAMPLE_CHECKIN_PROGRESS,
                caption: checkinProgressCaption({ stale: false, updatedAt: 0 }),
              }}
            />
          </KitSample>
        </div>
      </KitItem>

      <KitItem k="revenue-chart" wide note="14 ngày tĩnh (8–21/12/2026), có ngày 0đ.">
        <KitCard>
          <RevenueChart days={SAMPLE_DAYS} />
        </KitCard>
      </KitItem>

      <KitItem k="wizard-stepper" wide note="Đang ở bước 2/4. Bản đủ (từ md) và bản dòng mobile (dưới md), kit ép cả hai hiện.">
        <KitSample label="Bản đủ" stack>
          <KitScroll className="[&_nav>p]:hidden [&_ol]:flex [&_ol]:w-max">
            <WizardStepper steps={WIZARD_STEPS} current={1} label="Các bước mẫu, bản đủ" />
          </KitScroll>
        </KitSample>
        <KitSample label="Bản dòng mobile" stack>
          <div className="[&_nav>p]:block [&_ol]:hidden">
            <WizardStepper steps={WIZARD_STEPS} current={1} label="Các bước mẫu, bản dòng mobile" />
          </div>
        </KitSample>
      </KitItem>

      <KitItem k="needs-action-row" wide note="ReviewTable (từ md) và ReviewList (dưới md) của Cần xử lý; kit hiện cả hai ở mọi bề rộng.">
        <KitCard className="[&_[data-slot=review-queue-table]]:block [&_table]:min-w-[48rem]">
          <ReviewTable items={SAMPLE_REVIEW_ITEMS} onOpen={noop} />
        </KitCard>
        <KitCard className="[&_[data-slot=review-queue-list]]:flex">
          <KitScroll>
            <ReviewList items={SAMPLE_REVIEW_ITEMS} onOpen={noop} />
          </KitScroll>
        </KitCard>
      </KitItem>
    </KitGroup>
  );
}
