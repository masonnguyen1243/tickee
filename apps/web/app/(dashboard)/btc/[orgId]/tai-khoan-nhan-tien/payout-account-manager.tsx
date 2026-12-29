'use client';

import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { fetchPayoutAccount, payoutAccountQueryKey } from '@/lib/organizer/api';

import { LinkedView } from './linked-view';
import { MerchantNotice } from './merchant-notice';
import { PaymentServiceBlock } from './payment-service-block';
import { PageSkeleton } from './shared';

/*
 * Trang Tài khoản nhận tiền (Story 2.6, FR-5, UX-DR40), chỉ Owner. BTC liên kết tài khoản ngân hàng nhận tiền trong một
 * cửa sổ của nhà cung cấp thanh toán (SDK Bank Link); không còn nhập key hay cấu hình IPN. Theo `merchant` của tổng quan:
 * `phone_required` → form số điện thoại · `conflict` → câu giải thích + form đổi số · `pending` → "Thử lại" · `ready` →
 * danh sách tài khoản (hoặc trạng thái trống) và nút liên kết. Tài khoản còn lại sau khi merchant đổi trạng thái vẫn hiện
 * (để hủy liên kết), chỉ không thêm được. Hủy liên kết và đặt mặc định đổi nơi nhận tiền nên api đòi xác nhận lại (Story
 * 2.13-a): gọi qua `withReauth`.
 *
 * Dịch vụ thanh toán bị ngắt (Story 4.2-b): khối "Dịch vụ thanh toán" nằm trên nội dung trang, có "Kiểm tra lại". Tổng
 * quan tải lại theo tín hiệu của stream cấp BTC (dải banner của khung dashboard), nên khối hiện/biến mất mà không cần
 * tải lại trang.
 */

export function PayoutAccountManager() {
  const organization = useCurrentOrganization();
  const orgId = organization.id;

  const overview = useQuery({
    queryKey: payoutAccountQueryKey(orgId),
    queryFn: ({ signal }) => fetchPayoutAccount(orgId, signal),
  });

  let body: ReactNode;
  if (overview.isError && !overview.data) {
    body = handledElsewhere(overview.error) ? (
      <PageSkeleton />
    ) : (
      <StatusBanner
        tone="danger"
        title="Chưa tải được tài khoản nhận tiền"
        description={messageOf(overview.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void overview.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else if (!overview.data) {
    body = <PageSkeleton />;
  } else {
    const { merchant, accounts } = overview.data;
    body = (
      <>
        {merchant === 'ready' ? null : (
          <MerchantNotice
            orgId={orgId}
            merchant={merchant}
            retrying={overview.isFetching}
            onRetry={() => void overview.refetch()}
          />
        )}
        {merchant === 'ready' || accounts.length > 0 ? (
          <LinkedView orgId={orgId} accounts={accounts} canLink={merchant === 'ready'} />
        ) : null}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-section pt-2">
      <div className="flex flex-col gap-2">
        <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Tài khoản nhận tiền' }])} title="Tài khoản nhận tiền" />
        <p className="text-body text-muted-foreground">
          Tài khoản ngân hàng nhận tiền bán Vé có phí. Chưa liên kết thì chưa bán được Vé có phí.
        </p>
      </div>
      {overview.data ? <PaymentServiceBlock orgId={orgId} state={overview.data.paymentService} /> : null}
      {body}
    </div>
  );
}
