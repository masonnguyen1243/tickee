import { CircleCheck, Circle } from 'lucide-react';

import { PASSWORD_RULES } from '@/lib/auth/password-rules';
import { cn } from '@/lib/utils';

/**
 * Quy tắc mật khẩu mới, hiện sẵn từ đầu; mỗi dòng đổi dấu khi đạt theo mật khẩu đang gõ. Trạng thái có chữ cho trình
 * đọc màn hình ("đã đạt"/"chưa đạt"), không chỉ dựa vào màu hay icon. Trỏ tới bằng `aria-describedby={id}`.
 */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  return (
    <div id={id} className="flex flex-col gap-1">
      <p className="text-body-sm text-muted-foreground">Mật khẩu mới cần:</p>
      <ul className="flex flex-col gap-1">
        {PASSWORD_RULES.map((rule) => {
          const ok = password !== '' && rule.test(password);
          return (
            <li
              key={rule.id}
              data-rule={rule.id}
              data-ok={ok}
              className={cn('flex items-start gap-1.5 text-body-sm', ok ? 'text-success-text' : 'text-muted-foreground')}
            >
              {ok ? (
                <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              )}
              <span>
                {rule.label}
                <span className="sr-only">{ok ? ' (đã đạt)' : ' (chưa đạt)'}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
