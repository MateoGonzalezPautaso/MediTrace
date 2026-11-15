import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { AlertCircle, Download, Trash2 } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import {
  extractErrorMessage, extractValidationIssues, getErrorStatus, issueRootField,
} from '../../services/errors';
import { getAccountDeletionInfo } from '../../services/userDataService';
import type { AccountDeletionInfo } from '../../types/userData';

interface DeleteAccountSectionProps {
  /** Opens the export step of the page; the deletion step closes first. */
  onExportFirst?: () => void;
}

export function DeleteAccountSection({ onExportFirst }: DeleteAccountSectionProps) {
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

  // Closes the step and discards what was typed. The focus goes back to «Eliminar
  // mi cuenta», unless the person moves on to export their data.
  function close({ restore }: { restore: boolean }) {
    if (busy.current) return;
    restoreFocus.current = restore;
    setIsOpen(false);
    setInfo(null);
    setLoadError(null);
    setError(null);
    setPassword('');
    setConfirmed(false);
    setFieldErrors({});
  }

  function cancel() {
    close({ restore: true });
  }

  function exportFirst() {
    if (busy.current || onExportFirst === undefined) return;
    close({ restore: false });
    onExportFirst();
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && isOpen && !busy.current) {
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
      const nextFieldErrors = {
        password: issues.find((issue) => issueRootField(issue) === 'password')?.msg,
        confirmed: issues.find((issue) => issueRootField(issue) === 'confirmed')?.msg,
      };
      setFieldErrors(nextFieldErrors);
      const status = getErrorStatus(cause);
      // An error shown next to its field is not repeated in the alert (as in Exportar).
      const shownInField = nextFieldErrors.password !== undefined || nextFieldErrors.confirmed !== undefined;
      setError(status === undefined || status >= 500
        ? 'No pudimos confirmar el resultado de la eliminación. No asumas que se completó. Intentá volver a iniciar sesión o contactá al equipo de privacidad.'
        : shownInField ? null : extractErrorMessage(cause));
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
    <section className="privacy-card" aria-labelledby="delete-title" onKeyDown={keyDown}>
      <h3 id="delete-title" className="privacy-card-title">Eliminar cuenta y datos</h3>
      <p className="mt-1 text-sm text-muted">
        La eliminación es definitiva. Revocar el consentimiento no elimina tu cuenta ni tus registros.
      </p>
      {!isOpen ? (
        <div ref={opener}>
          <Button appearance="brand" variant="secondary" className="mt-4 text-danger" onClick={() => setIsOpen(true)}>
            <Trash2 size={18} aria-hidden="true" /> Eliminar mi cuenta
          </Button>
        </div>
      ) : (
        <form
          noValidate
          aria-labelledby="delete-confirm-title"
          className="privacy-danger-step"
          onSubmit={(event) => void submit(event)}
          aria-busy={isSubmitting}
        >
          <div>
            <h4
              id="delete-confirm-title"
              ref={heading}
              tabIndex={-1}
              className="privacy-danger-step-title focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
            >
              Antes de eliminar tu cuenta
            </h4>
            <div aria-live="polite" className="mt-2">
              {info === null && loadError === null ? <p className="text-sm">Cargando las consecuencias…</p> : null}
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
                <>
                  <p className="text-sm text-ink">Esto es lo que pasa cuando confirmás:</p>
                  <ul id="delete-consequences" className="mt-2 flex list-disc flex-col gap-2 pl-5 text-sm text-ink">
                    {info.consequences.map((text) => <li key={text}>{text}</li>)}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
          {onExportFirst !== undefined ? (
            <div className="privacy-export-first">
              <p className="text-sm text-ink">¿Querés conservar una copia de tus datos? Exportala antes de eliminar.</p>
              <Button appearance="brand" variant="secondary" onClick={exportFirst} disabled={isSubmitting}>
                <Download size={18} aria-hidden="true" /> Exportar mis datos primero
              </Button>
            </div>
          ) : null}
          {info !== null ? (
            <div className="flex flex-col gap-3">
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
              <div>
                <label className="flex min-h-11 items-start gap-3 py-2 text-ink">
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
                  <span className="font-medium">
                    Entiendo que no voy a poder recuperar mi cuenta y mis registros, y quiero eliminarlos.
                  </span>
                </label>
                {fieldErrors.confirmed ? (
                  <p id="delete-confirm-error" className="flex items-center gap-2 text-sm font-medium text-danger">
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    {fieldErrors.confirmed}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          {error !== null ? (
            <Alert tone="error" title="No pudimos confirmar la eliminación" focusRef={errorRef}>
              <p>{error}</p>
            </Alert>
          ) : null}
          <div className="privacy-actions">
            <Button appearance="brand" variant="secondary" onClick={cancel} disabled={isSubmitting}>
              Cancelar eliminación
            </Button>
            <Button
              appearance="brand"
              variant="danger"
              type="submit"
              disabled={isSubmitting || info === null}
              aria-describedby={info !== null ? 'delete-consequences' : undefined}
            >
              <Trash2 size={18} aria-hidden="true" />
              {isSubmitting ? 'Eliminando…' : 'Eliminar definitivamente mi cuenta'}
            </Button>
          </div>
          <p role="status" className="text-sm text-ink">
            {isSubmitting ? 'Esperá la confirmación del servidor. No cierres esta pantalla.' : ''}
          </p>
        </form>
      )}
    </section>
  );
}
