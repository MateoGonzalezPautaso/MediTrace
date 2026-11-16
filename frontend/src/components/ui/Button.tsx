import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, Ref } from 'react';

import { cn } from '../../utils/cn';

type ButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-blue-700 text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600',
  secondary:
    'bg-white text-slate-900 ring-1 ring-control-border hover:bg-slate-100 disabled:text-slate-500',
  danger:
    'bg-red-700 text-white hover:bg-red-800 disabled:bg-slate-300 disabled:text-slate-600',
};

const BASE_CLASSES =
  'inline-flex min-h-11 min-w-0 max-w-full items-center justify-center gap-2 whitespace-normal rounded-lg px-5 py-3 text-base font-semibold [overflow-wrap:anywhere] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 disabled:cursor-not-allowed';

const BRAND_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover disabled:bg-control-border disabled:text-surface',
  secondary: 'bg-surface text-ink ring-control-border hover:bg-canvas disabled:text-muted',
  // Irreversible actions only (e.g. deleting the account).
  danger: 'bg-danger text-on-brand hover:bg-danger/90 disabled:bg-control-border disabled:text-surface',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  asChild?: boolean;
  appearance?: 'default' | 'brand';
  /** React 19 passes `ref` as a prop: it reaches the button, e.g. to return the focus to it. */
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  asChild = false,
  appearance = 'default',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : 'button';

  return (
    <Component
      className={cn(
        BASE_CLASSES,
        VARIANT_CLASSES[variant],
        appearance === 'brand' && [
          'rounded-md duration-150 focus-visible:outline-focus motion-reduce:transition-none',
          BRAND_VARIANT_CLASSES[variant],
        ],
        className,
      )}
      type={asChild ? undefined : type}
      {...props}
    />
  );
}
