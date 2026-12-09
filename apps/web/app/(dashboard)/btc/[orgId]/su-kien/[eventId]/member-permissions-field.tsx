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
import { toggleOption, type PermissionSelection } from '@/lib/organizer/event-members-view';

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
 */
export function MemberPermissionsField({
  value,
  onChange,
  error,
  disabled = false,
}: {
  value: PermissionSelection;
  onChange: (next: PermissionSelection) => void;
  error?: string | null;
  disabled?: boolean;
}) {
  const ids = useId();
  const errorId = `${ids}-error`;
  return (
    <fieldset disabled={disabled} data-slot="member-permissions" className="flex min-w-0 flex-col gap-stack">
      <legend className="mb-stack text-label">Quyền</legend>
      <div className="flex min-w-0 flex-col gap-1">
        {BUNDLES.map((bundle) => (
          <label key={bundle} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body">
            <input
              type="radio"
              name={`${ids}-bundle`}
              value={bundle}
              checked={value.bundle === bundle}
              onChange={() => onChange({ ...value, bundle })}
              className="size-5 shrink-0"
            />
            <span className="flex min-w-0 flex-col">
              <span className="wrap-break-word">{EVENT_PERMISSION_BUNDLE_LABELS[bundle]}</span>
              <span className="text-meta wrap-break-word text-muted-foreground">{BUNDLE_HINT[bundle]}</span>
            </span>
          </label>
        ))}
      </div>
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
            return (
              <div key={option.key} className="flex min-w-0 items-start gap-3">
                <Checkbox
                  id={id}
                  checked={value.custom.includes(option.key)}
                  onCheckedChange={(checked) => onChange(toggleOption(value, option.key, checked === true))}
                  aria-describedby={`${id}-description`}
                  className="mt-0.5"
                />
                <div className="flex min-w-0 flex-col">
                  <label htmlFor={id} className="cursor-pointer text-body wrap-break-word">
                    {option.label}
                  </label>
                  <span id={`${id}-description`} className="text-meta wrap-break-word text-muted-foreground">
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
