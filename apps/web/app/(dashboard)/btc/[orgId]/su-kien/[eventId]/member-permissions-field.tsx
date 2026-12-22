'use client';

import {
  EVENT_PERMISSION_BUNDLE_LABELS,
  EVENT_PERMISSION_OPTIONS,
  EventPermissionBundle,
  type EventPermissionBundle as Bundle,
} from '@tickee/contracts';
import { useId } from 'react';

import { FieldError } from '@/components/tickee/field-error';
import { Checkbox } from '@/components/ui/checkbox';
import {
  bundlePermissions,
  toggleOption,
  type PermissionLock,
  type PermissionSelection,
} from '@/lib/organizer/event-members-view';

const BUNDLES: readonly Bundle[] = [
  EventPermissionBundle.MANAGER,
  EventPermissionBundle.SCANNER,
  EventPermissionBundle.CUSTOM,
];

const BUNDLE_HINT: Readonly<Record<Bundle, string>> = {
  manager: 'Mọi quyền ở Sự kiện này.',
  scanner: 'Chỉ quét Mã QR vé và tra tay trên Màn quét.',
  custom: 'Tự chọn từng quyền.',
};

/**
 * Chọn tập quyền của một Thành viên Sự kiện (mẫu `event-members`): nhóm radio "Quản lý Sự kiện" · "Soát vé" · "Tùy chọn";
 * "Tùy chọn" mở sáu ô quyền, mỗi ô một dòng mô tả ("Soát vé" là một ô gồm hai quyền). Dùng chung ở form mời và hộp "Sửa
 * quyền". Nhãn lấy từ contracts.
 *
 * `lock` (Story 11.4): radio và ô cấp thêm một quyền đã khóa (sau mốc kết thúc: Soát vé, Quản lý CTV) bị tắt, kèm lý do
 * (`aria-describedby`). Mục đang chọn không bị tắt để vẫn bỏ chọn được.
 */
export function MemberPermissionsField({
  value,
  onChange,
  error,
  disabled = false,
  lock = null,
}: {
  value: PermissionSelection;
  onChange: (next: PermissionSelection) => void;
  error?: string | null;
  disabled?: boolean;
  lock?: PermissionLock | null;
}) {
  const ids = useId();
  const errorId = `${ids}-error`;
  const lockReasonId = `${ids}-lock-reason`;
  const isLocked = (permissions: readonly string[]) =>
    lock !== null && permissions.some((p) => lock.locked.some((l) => l === p) && !lock.held.some((h) => h === p));
  return (
    <fieldset disabled={disabled} data-slot="member-permissions" className="flex min-w-0 flex-col gap-stack">
      <legend className="mb-stack text-label">Quyền</legend>
      <div className="flex min-w-0 flex-col gap-2">
        {BUNDLES.map((bundle) => {
          const off = value.bundle !== bundle && isLocked(bundlePermissions(bundle));
          return (
            <label
              key={bundle}
              data-locked={off ? true : undefined}
              className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <input
                type="radio"
                name={`${ids}-bundle`}
                value={bundle}
                checked={value.bundle === bundle}
                disabled={off}
                aria-describedby={off ? lockReasonId : undefined}
                onChange={() => onChange({ ...value, bundle })}
                className="radio-filter"
              />
              <span className="flex min-w-0 flex-col">
                <span className="wrap-break-word">{EVENT_PERMISSION_BUNDLE_LABELS[bundle]}</span>
                <span className="text-body-sm wrap-break-word text-muted-foreground">{BUNDLE_HINT[bundle]}</span>
              </span>
            </label>
          );
        })}
      </div>
      {lock !== null && lock.locked.some((p) => !lock.held.includes(p)) ? (
        <p id={lockReasonId} data-slot="member-permissions-lock" className="text-body-sm text-muted-foreground">
          {lock.reason}
        </p>
      ) : null}
      {value.bundle === EventPermissionBundle.CUSTOM ? (
        <div
          role="group"
          aria-label="Quyền tùy chọn"
          aria-describedby={errorId}
          data-slot="member-permission-options"
          className="flex min-w-0 flex-col gap-stack pl-8"
        >
          {EVENT_PERMISSION_OPTIONS.map((option) => {
            const id = `${ids}-${option.key}`;
            const checked = value.custom.includes(option.key);
            const off = !checked && isLocked(option.permissions);
            return (
              <div key={option.key} className="flex min-w-0 items-start gap-3">
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={off}
                  onCheckedChange={(next) => onChange(toggleOption(value, option.key, next === true))}
                  aria-describedby={off ? `${id}-description ${lockReasonId}` : `${id}-description`}
                  className="mt-0.5"
                />
                <div className="flex min-w-0 flex-col">
                  <label htmlFor={id} className="cursor-pointer text-body wrap-break-word">
                    {option.label}
                  </label>
                  <span id={`${id}-description`} className="text-body-sm wrap-break-word text-muted-foreground">
                    {option.description}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      <FieldError id={errorId} message={error} />
    </fieldset>
  );
}
