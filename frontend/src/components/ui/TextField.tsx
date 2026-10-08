import * as Label from '@radix-ui/react-label';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import type { Ref } from 'react';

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
  isSubmitting?: boolean;
  inputRef?: Ref<HTMLInputElement>;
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
  isSubmitting = false,
  inputRef,
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = `${name}-${generatedId}`;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const isPassword = type === 'password';
  const resolvedType = isPassword && isPasswordVisible ? 'text' : type;
  const hasError = Boolean(error);

  const describedBy = [hint ? hintId : null, hasError ? errorId : null]
    .filter((entry): entry is string => entry !== null)
    .join(' ');

  return (
    <div className="flex flex-col gap-2">
      <Label.Root htmlFor={inputId} className="text-base font-semibold text-slate-900">
        {label}
        <span aria-hidden="true" className="ml-1 text-red-700">
          *
        </span>
      </Label.Root>

      {hint ? (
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
          value={value}
          autoComplete={autoComplete}
          disabled={isSubmitting}
          required
          aria-required="true"
          aria-invalid={hasError}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            CONTROL_CLASSES,
            hasError ? 'border-red-700' : 'border-slate-400',
            isPassword ? 'pr-12' : undefined,
          )}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setIsPasswordVisible((current) => !current)}
            aria-label={isPasswordVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={isPasswordVisible}
            className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
          >
            {isPasswordVisible ? (
              <EyeOff className="size-5" aria-hidden="true" />
            ) : (
              <Eye className="size-5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {hasError ? (
        <p id={errorId} className="flex items-center gap-2 text-sm font-medium text-red-800">
          <AlertCircle className="size-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
