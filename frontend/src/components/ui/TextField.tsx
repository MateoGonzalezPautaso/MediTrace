import * as Label from '@radix-ui/react-label';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import type { HTMLAttributes, Ref } from 'react';

import { cn } from '../../utils/cn';

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'time';
  min?: string | number;
  max?: string | number;
  step?: string | number;
  name: string;
  autoComplete: string;
  error?: string;
  hint?: string;
  /** Optional fields keep the label clear but are not marked or required. */
  optional?: boolean;
  isSubmitting?: boolean;
  /** Shows the value without allowing changes (e.g. data copied from the catalog). */
  readOnly?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  appearance?: 'default' | 'brand';
  passwordVisibilityLabel?: string;
  /** Id of another element that also describes the field, e.g. the error of its group. */
  describedBy?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  placeholder?: string;
  maxLength?: number;
  onBlur?: () => void;
}

const CONTROL_CLASSES =
  'min-h-11 w-full rounded-lg border-2 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 disabled:bg-slate-100 disabled:text-slate-600';

export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  min,
  max,
  step,
  name,
  autoComplete,
  error,
  hint,
  optional = false,
  isSubmitting = false,
  readOnly = false,
  inputRef,
  appearance = 'default',
  passwordVisibilityLabel = 'contraseña',
  describedBy: extraDescribedBy,
  inputMode,
  placeholder,
  maxLength,
  onBlur,
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = `${name}-${generatedId}`;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const isPassword = type === 'password';
  const resolvedType = isPassword && isPasswordVisible ? 'text' : type;
  const hasError = Boolean(error);
  const isBrand = appearance === 'brand';

  const describedBy = [hint ? hintId : null, hasError ? errorId : null, extraDescribedBy ?? null]
    .filter((entry): entry is string => entry !== null)
    .join(' ');

  return (
    <div className="flex flex-col gap-2">
      <Label.Root htmlFor={inputId} className={cn('text-base font-semibold text-slate-900', isBrand && 'text-ink')}>
        {label}
        {optional ? (
          <span className={cn('font-normal text-slate-700', isBrand && 'text-muted')}>
            {' '}(opcional)
          </span>
        ) : (
          <span aria-hidden="true" className={cn('ml-1 text-red-700', isBrand && 'text-danger')}>
            *
          </span>
        )}
      </Label.Root>

      {hint && !isBrand ? (
        <p id={hintId} className="text-sm text-slate-700">
          {hint}
        </p>
      ) : null}

      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type={resolvedType}
          min={min}
          max={max}
          step={step}
          inputMode={inputMode}
          placeholder={placeholder}
          maxLength={maxLength}
          value={value}
          autoComplete={autoComplete}
          disabled={isSubmitting}
          readOnly={readOnly}
          aria-readonly={readOnly ? 'true' : undefined}
          required={!optional}
          aria-required={optional ? undefined : 'true'}
          aria-invalid={hasError}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={cn(
            CONTROL_CLASSES,
            hasError ? 'border-red-700' : 'border-control-border',
            isBrand && 'min-h-12 rounded-md border bg-surface text-ink focus-visible:outline-focus disabled:bg-canvas disabled:text-muted read-only:bg-canvas read-only:text-muted',
            isBrand && (hasError ? 'border-danger' : 'border-control-border'),
            isPassword ? 'pr-12' : undefined,
          )}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setIsPasswordVisible((current) => !current)}
            aria-label={`${isPasswordVisible ? 'Ocultar' : 'Mostrar'} ${passwordVisibilityLabel}`}
            aria-pressed={isPasswordVisible}
            className={cn(
              'absolute right-0 top-0 flex size-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800',
              isBrand && 'top-0.5 right-0.5 rounded-md text-muted hover:bg-canvas focus-visible:outline-focus',
            )}
          >
            {isPasswordVisible ? (
              <EyeOff className="size-5" aria-hidden="true" />
            ) : (
              <Eye className="size-5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {hint && isBrand ? (
        <p id={hintId} className="text-sm text-muted">{hint}</p>
      ) : null}

      {hasError ? (
        <p id={errorId} className={cn('flex items-center gap-2 text-sm font-medium text-red-800', isBrand && 'text-danger')}>
          <AlertCircle className={cn('size-4 shrink-0 text-red-700', isBrand && 'text-danger')} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
