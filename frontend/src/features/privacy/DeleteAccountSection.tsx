import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Trash2 } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import {
  extractErrorMessage, extractValidationIssues, getErrorStatus, issueRootField,
} from '../../services/errors';
import { getAccountDeletionInfo } from '../../services/userDataService';
import type { AccountDeletionInfo } from '../../types/userData';

export function DeleteAccountSection() {
  const { deleteAccount } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [info, setInfo] = useState<AccountDeletionInfo | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirmed?: string }>({});
  const [failure, setFailure] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLDivElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const confirmationInput = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (!isOpen && restoreFocus.current) {
      opener.current?.querySelector('button')?.focus();
      restoreFocus.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    heading.current?.focus();
    getAccountDeletionInfo().then((result) => {
      if (!cancelled) setInfo(result);
    }).catch((cause: unknown) => {
      if (!cancelled) setLoadError(extractErrorMessage(cause));
    });
    return () => { cancelled = true; };
  }, [isOpen, attempt]);

  useEffect(() => {
    if (failure === 0) return;
    if (fieldErrors.password) passwordInput.current?.focus();
    else if (fieldErrors.confirmed) confirmationInput.current?.focus();
    else errorRef.current?.focus();
  }, [failure, fieldErrors]);

  function cancel() {
    if (busy.current) return;
    restoreFocus.current = true;
    setIsOpen(false);
    setInfo(null);
    setLoadError(null);
    setError(null);
    setPassword('');
    setConfirmed(false);
    setFieldErrors({});
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !busy.current) {
      event.preventDefault();
      cancel();
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || info === null) return;
    const errors = {
      password: password === '' ? 'Ingresá tu contraseña actual.' : undefined,
      confirmed: !confirmed ? 'Confirmá que entendés las consecuencias.' : undefined,
    };
    setFieldErrors(errors);
    setError(null);
    if (errors.password || errors.confirmed) {
      setFailure((value) => value + 1);
      return;
    }
    busy.current = true;
    setIsSubmitting(true);
    try {
      await deleteAccount({ password, confirmed: true, policy_version: info.policy_version });
    } catch (cause) {
      const issues = extractValidationIssues(cause);
      setFieldErrors({
        password: issues.find((issue) => issueRootField(issue) === 'password')?.msg,
        confirmed: issues.find((issue) => issueRootField(issue) === 'confirmed')?.msg,
      });
      const status = getErrorStatus(cause);
      setError(status === undefined || status >= 500
        ? 'No pudimos confirmar el resultado de la eliminación. No asumas que se completó. Intentá volver a iniciar sesión o contactá al equipo de privacidad.'
        : extractErrorMessage(cause));
      setPassword('');
      if (status === 409) {
        setInfo(null);
        setConfirmed(false);
        setAttempt((value) => value + 1);
      }
      setFailure((value) => value + 1);
    } finally {
      busy.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="privacy-card privacy-danger" aria-labelledby="delete-title" onKeyDown={keyDown}>
      <h3 id="delete-title" className="privacy-card-title">Eliminar cuenta y datos</h3>
      <p className="mt-3 text-sm font-semibold">
        La eliminación es definitiva. Revocar el consentimiento no elimina tu cuenta ni tus registros.
      </p>
      {!isOpen ? (
        <div ref={opener}>
          <Button appearance="brand" variant="secondary" className="mt-4" onClick={() => setIsOpen(true)}>
            <Trash2 size={18} aria-hidden="true" /> Eliminar mi cuenta
          </Button>
        </div>
      ) : (
        <form
          noValidate
          aria-labelledby="delete-confirm-title"
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => void submit(event)}
          aria-busy={isSubmitting}
        >
          <h4
            id="delete-confirm-title"
            ref={heading}
            tabIndex={-1}
            className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            Antes de eliminar tu cuenta
          </h4>
          <div aria-live="polite">
            {info === null && loadError === null ? <p>Cargando las consecuencias…</p> : null}
            {loadError !== null ? (
              <Alert tone="error" title="No pudimos cargar las consecuencias">
                <p>{loadError}</p>
                <Button
                  className="mt-3"
                  variant="secondary"
                  onClick={() => { setLoadError(null); setAttempt((value) => value + 1); }}
                >
                  Reintentar consecuencias
                </Button>
              </Alert>
            ) : null}
            {info !== null ? (
              <ul id="delete-consequences" className="flex list-disc flex-col gap-2 pl-5 text-sm">
                {info.consequences.map((text) => <li key={text}>{text}</li>)}
              </ul>
            ) : null}
          </div>
          {info !== null ? (
            <>
              {/* Solo deshabilita los controles mientras se envía: sin rol de grupo, no se anuncia un «grupo» sin nombre. */}
              <fieldset role="none" disabled={isSubmitting} className="min-w-0">
                <TextField
                  appearance="brand"
                  name="deletion-password"
                  type="password"
                  label="Contraseña actual"
                  autoComplete="current-password"
                  value={password}
                  onChange={setPassword}
                  inputRef={passwordInput}
                  error={fieldErrors.password}
                  isSubmitting={isSubmitting}
                  maxLength={72}
                />
              </fieldset>
              <label className="flex min-h-11 items-start gap-3 py-2 text-sm font-semibold">
                <input
                  ref={confirmationInput}
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.confirmed)}
                  aria-describedby={fieldErrors.confirmed
                    ? 'delete-confirm-error delete-consequences'
                    : 'delete-consequences'}
                  className="mt-0.5 size-6 shrink-0 accent-danger focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
                />
                Entiendo que no voy a poder recuperar mi cuenta y mis registros, y quiero eliminarlos.
              </label>
              {fieldErrors.confirmed ? (
                <p id="delete-confirm-error" className="text-sm text-danger">{fieldErrors.confirmed}</p>
              ) : null}
            </>
          ) : null}
          {error !== null ? (
            <Alert tone="error" title="No pudimos confirmar la eliminación" focusRef={errorRef}>
              <p>{error}</p>
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              appearance="brand"
              type="submit"
              disabled={isSubmitting || info === null}
              aria-describedby={info !== null ? 'delete-consequences' : undefined}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {isSubmitting ? 'Eliminando…' : 'Eliminar definitivamente mi cuenta'}
            </Button>
            <Button appearance="brand" variant="secondary" onClick={cancel} disabled={isSubmitting}>
              Cancelar eliminación
            </Button>
          </div>
          <p role="status" className="text-sm">
            {isSubmitting
              ? 'Esperá la confirmación del servidor. No cierres esta pantalla.'
              : 'Si querés conservar una copia de tus datos, exportala antes de eliminar tu cuenta.'}
          </p>
        </form>
      )}
    </section>
  );
}
