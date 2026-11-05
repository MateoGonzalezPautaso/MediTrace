import { AlertCircle, Bell, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

import { cn } from '../../utils/cn';

export type AlertTone = 'error' | 'success' | 'info' | 'warning';

const TONE_CLASSES: Record<AlertTone, string> = {
  error: 'bg-red-50 text-red-900 ring-red-300',
  success: 'bg-emerald-50 text-emerald-900 ring-emerald-300',
  info: 'bg-blue-50 text-blue-900 ring-blue-300',
  warning: 'bg-amber-50 text-amber-950 ring-amber-400',
};

const TONE_ICON_CLASSES: Record<AlertTone, string> = {
  error: 'text-red-700',
  success: 'text-emerald-700',
  info: 'text-blue-700',
  warning: 'text-amber-800',
};

const TONE_ICON: Record<AlertTone, typeof Info> = {
  error: AlertCircle,
  success: CheckCircle2,
  info: Info,
  warning: Bell,
};

export interface AlertProps {
  tone: AlertTone;
  title: string;
  children?: ReactNode;
  className?: string;
  /**
   * Makes the alert focusable from script (tabIndex -1) so a page can move the
   * focus to it, e.g. after a rejected submit. Without it the alert is not focusable.
   */
  focusRef?: Ref<HTMLDivElement>;
}

export function Alert({ tone, title, children, className, focusRef }: AlertProps) {
  const Icon = TONE_ICON[tone];
  const isFocusable = focusRef !== undefined;

  return (
    <div
      ref={focusRef}
      tabIndex={isFocusable ? -1 : undefined}
      className={cn(
        'flex items-start gap-3 rounded-lg p-4 ring-1',
        isFocusable && 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', TONE_ICON_CLASSES[tone])} aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
        <p className="font-semibold">{title}</p>
        {children ? <div className="text-sm">{children}</div> : null}
      </div>
    </div>
  );
}