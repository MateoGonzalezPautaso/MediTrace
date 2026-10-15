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
      <div className="flex items-start gap-3">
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
          className="mt-1 size-6 shrink-0 cursor-pointer accent-focus focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus disabled:cursor-not-allowed"
        />

        <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
          <label htmlFor={inputId} className="min-h-11 cursor-pointer content-center font-semibold text-ink">
            Acepto las condiciones de privacidad y el tratamiento de mis datos con los
            fines descritos arriba.
            <span aria-hidden="true" className="ml-1 text-danger">*</span>
          </label>

          <p id={hintId} className="text-sm leading-relaxed text-muted">
            Al crear la cuenta se registrarán tu aceptación de la versión{' '}
            <span className="font-semibold">{policyVersion}</span> y su fecha y hora.
            La cuenta no se crea sin esta casilla marcada. Podés consultar y revocar
            el consentimiento desde Privacidad y consentimiento al iniciar sesión.
          </p>
        </div>
      </div>

      {hasError ? (
        <p
          id={errorId}
          className="flex items-center gap-2 text-sm font-medium text-danger"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
