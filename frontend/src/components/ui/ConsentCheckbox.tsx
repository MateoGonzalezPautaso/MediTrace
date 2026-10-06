import { AlertCircle } from 'lucide-react';
import { useId } from 'react';
import type { Ref } from 'react';

export interface ConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  policyVersion: string;
  error?: string;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

export function ConsentCheckbox({
  checked,
  onChange,
  policyVersion,
  error,
  disabled = false,
  inputRef,
}: ConsentCheckboxProps) {
  const generatedId = useId();
  const inputId = `consentimiento-${generatedId}`;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const hasError = Boolean(error);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-300">
        <input
          ref={inputRef}
          id={inputId}
          name="consentimiento"
          type="checkbox"
          checked={checked}
          disabled={disabled}
          required
          aria-required="true"
          aria-invalid={hasError}
          aria-describedby={hasError ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
        />

        <div className="flex flex-col gap-1">
          <label htmlFor={inputId} className="font-semibold text-slate-900">
            Acepto las condiciones de privacidad y el tratamiento de mis datos con los
            fines descritos arriba.
          </label>

          <p id={hintId} className="text-sm text-slate-700">
            Aceptás la versión <span className="font-semibold">{policyVersion}</span> de
            las condiciones. Es una acción explícita: la cuenta no se crea sin esta
            casilla marcada. Podés revocar el consentimiento cuando quieras.
          </p>
        </div>
      </div>

      {hasError ? (
        <p
          id={errorId}
          className="flex items-center gap-2 text-sm font-medium text-red-800"
        >
          <AlertCircle className="size-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
