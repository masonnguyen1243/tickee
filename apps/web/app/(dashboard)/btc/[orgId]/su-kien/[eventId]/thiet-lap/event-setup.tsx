'use client';

import { eventPath } from '@tickee/contracts';
import { useRef, useState } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { PageHeading } from '@/components/tickee/page-heading';
import { eventsCrumb, organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { eventFreezeOf } from '@/lib/event/lock';

import { EventGate } from '../../event-gate';
import { EventWizard } from '../../event-wizard';

/**
 * Wizard của Sự kiện đã có: mở với dữ liệu đã lưu; mọi lần lưu là PATCH. Sự kiện đã hủy, bị khóa hoặc thuộc BTC bị khóa
 * (Story 7.4-b): wizard chỉ đọc. Bước đang mở giữ ở đây (trên phần tử có `key`): khóa/mở khóa tới giữa chừng làm wizard
 * mount lại nhưng vẫn ở đúng bước, không về bước của `?buoc=`. Cần quyền Sửa Sự kiện (khối `setup` của `eventViewOf`,
 * Story 10.4): thiếu quyền → `empty-state` chưa được cấp quyền của `EventGate`.
 */
export function EventSetup({ eventId, initialStep }: { eventId: string; initialStep: number }) {
  const organization = useCurrentOrganization();
  const [step, setStep] = useState(initialStep);
  /** "Mở bán" vừa nhận lỗi khóa: panel bước 4 của wizard mount lại nhận focus ở tiêu đề. */
  const publishFocus = useRef(false);
  return (
    <EventGate eventId={eventId} allowed={(view) => view.blocks.setup}>
      {(event) => (
        <div className="flex flex-col gap-section pt-2">
          <PageHeading
            breadcrumb={organizationCrumbs(organization, [
              eventsCrumb(organization),
              { label: event.name, href: eventPath(organization.id, event.id) },
              { label: 'Thiết lập' },
            ])}
            title={event.name}
          />
          {/*
           * `key`: chỉ khởi tạo ô nhập một lần theo Sự kiện; tải lại nền không ghi đè dữ liệu đang nhập. Sự kiện vừa thành
           * chỉ đọc (bị khóa, hủy) hay được mở khóa thì khởi tạo lại theo giá trị server.
           */}
          <EventWizard
            key={`${event.id}:${eventFreezeOf(event) ?? 'editable'}`}
            orgId={organization.id}
            event={event}
            step={step}
            onStepChange={setStep}
            publishFocus={publishFocus}
          />
        </div>
      )}
    </EventGate>
  );
}
