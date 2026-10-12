import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../services/errors';
import {
  fetchConsentHistory,
  fetchConsentState,
  grantConsent,
  revokeConsent,
} from '../../services/consentService';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { usePrivacyNotice } from '../../hooks/usePrivacyNotice';
import { cn } from '../../utils/cn';
import { formatTimestamp } from '../../utils/date';
import { withFinalPeriod } from '../../utils/text';
import type {
  ConsentOption,
  ConsentRecord,
  ConsentRevocation,
  ConsentState,
} from '../../types/consent';

const MAX_REASON_LENGTH = 255;

const EVENT_LABELS: Record<string, string> = {
  granted: 'Consentimiento otorgado',
  revoked: 'Consentimiento revocado',
};

function eventLabel(event: string): string {
  return EVENT_LABELS[event] ?? event;
}

// state/consequences: after accepting or revoking. revoke-step/revoke-button:
// when the revocation step opens and when it is cancelled.
type FocusTarget = 'state' | 'consequences' | 'revoke-step' | 'revoke-button';

// Ids of the revocation step: the confirm button is described by the consequences.
const REVOKE_HEADING_ID = 'revocar-titulo';
const REVOKE_CONSEQUENCES_ID = 'revocar-consecuencias';

function ConsequenceList({ id, consequences }: { id?: string; consequences: string[] }) {
  return (
    <ul id={id} className="mt-2 flex list-disc flex-col gap-2 pl-5 text-slate-700">
      {consequences.map((consequence) => (
        <li key={consequence}>{consequence}</li>
      ))}
    </ul>
  );
}

function OptionList({ options }: { options: ConsentOption[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-3">
      {options.map((option) => (
        <li key={option.code} className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <p className="font-semibold text-slate-900">{option.label}</p>
          <p className="text-sm text-slate-700">{option.description}</p>
          <p
            className={cn(
              'mt-1 text-sm font-semibold',
              option.available ? 'text-emerald-800' : 'text-slate-600',
            )}
          >
            {option.available ? 'Disponible' : 'Todavía no disponible'}
          </p>
        </li>
      ))}
    </ul>
  );
}

// ProtectedRoute only mounts this page with an authenticated session.
export function PrivacyPage() {
  const {
    notice,
    isLoading: isNoticeLoading,
    loadError: noticeLoadError,
    reload: reloadNotice,
  } = usePrivacyNotice();

  const [state, setState] = useState<ConsentState | null>(null);
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [isRevoking, setIsRevoking] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  // Grows on each rejected accept/revoke: the focus moves to the error alert.
  const [actionFailureCount, setActionFailureCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [revocation, setRevocation] = useState<ConsentRevocation | null>(null);
  // After accepting or revoking, the button that had the focus disappears: the
  // focus moves to the heading that describes the result.
  const [focusTarget, setFocusTarget] = useState<{ target: FocusTarget } | null>(null);
  const stateHeadingRef = useRef<HTMLHeadingElement>(null);
  const consequencesHeadingRef = useRef<HTMLHeadingElement>(null);
  const revokeHeadingRef = useRef<HTMLHeadingElement>(null);
  const revokeActionRef = useRef<HTMLDivElement>(null);
  const actionErrorRef = useFocusOnFailure(actionFailureCount);

  useEffect(() => {
    let cancelled = false;

    Promise.all([fetchConsentState(), fetchConsentHistory()])
      .then(([consentState, history]) => {
        if (cancelled) {
          return;
        }
        setState(consentState);
        setRecords(history.records);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (focusTarget === null) {
      return;
    }
    const targets: Record<FocusTarget, HTMLElement | null> = {
      state: stateHeadingRef.current,
      consequences: consequencesHeadingRef.current,
      'revoke-step': revokeHeadingRef.current,
      'revoke-button': revokeActionRef.current?.querySelector('button') ?? null,
    };
    targets[focusTarget.target]?.focus();
  }, [focusTarget]);

  // El reintento se dispara desde la UI, así que la resincronización de estado se
  // hace acá y no en el effect (que solo debe leer el resultado del fetch).
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setAttempt((current) => current + 1);
  }, []);

  // After a decision the state and history are read again without hiding the
  // page, so the result the person is reading stays mounted.
  const reloadInBackground = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  const handleAccept = useCallback(async () => {
    if (notice === null) {
      return;
    }
    setActionError(null);
    setRevocation(null);
    setIsSubmitting(true);
    try {
      const nextState = await grantConsent({
        granted: true,
        policy_version: notice.policy_version,
      });
      setState(nextState);
      setIsRevoking(false);
      setReason('');
      setFocusTarget({ target: 'state' });
      reloadInBackground();
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setActionFailureCount((current) => current + 1);
    } finally {
      setIsSubmitting(false);
    }
  }, [notice, reloadInBackground]);

  const handleRevoke = useCallback(async () => {
    setActionError(null);
    setIsSubmitting(true);
    try {
      const result = await revokeConsent(
        reason.trim() === '' ? {} : { reason: reason.trim() },
      );
      setRevocation(result);
      setIsRevoking(false);
      setReason('');
      setFocusTarget({ target: 'consequences' });
      reloadInBackground();
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setActionFailureCount((current) => current + 1);
    } finally {
      setIsSubmitting(false);
    }
  }, [reason, reloadInBackground]);

  const openRevocation = useCallback(() => {
    setActionError(null);
    setRevocation(null);
    setIsRevoking(true);
    setFocusTarget({ target: 'revoke-step' });
  }, []);

  const cancelRevocation = useCallback(() => {
    setIsRevoking(false);
    setReason('');
    setActionError(null);
    setFocusTarget({ target: 'revoke-button' });
  }, []);

  // Escape inside the revocation step works like its "Cancelar" button.
  function handleRevokeKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !isSubmitting) {
      event.preventDefault();
      cancelRevocation();
    }
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-900">Privacidad y consentimiento</h1>
      <p className="mt-2 text-slate-700">
        Mirá qué datos tratamos, cuándo aceptaste estas condiciones y cambiá tu
        decisión cuando quieras.
      </p>

      <div aria-live="polite" className="mt-6 flex flex-col gap-6">
        {isLoading && state === null ? (
          <p className="text-slate-700">Cargando tu consentimiento…</p>
        ) : null}

        {loadError !== null ? (
          <Alert tone="error" title="No pudimos leer tu consentimiento">
            <p>{loadError}</p>
            <Button type="button" variant="secondary" className="mt-3" onClick={reload}>
              Volver a intentar
            </Button>
          </Alert>
        ) : null}
      </div>

      {state !== null ? (
        <div className="mt-6 flex flex-col gap-6">
          <section aria-labelledby="estado-titulo">
            <h2
              id="estado-titulo"
              ref={stateHeadingRef}
              tabIndex={-1}
              className="text-lg font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
            >
              Tu consentimiento
            </h2>

            <div className="mt-3 flex flex-col gap-3">
              {state.granted ? (
                <>
                  <Alert tone="success" title="Tu consentimiento está vigente">
                    <p>
                      Aceptaste la versión{' '}
                      <span className="font-semibold">{state.policy_version}</span> el{' '}
                      {state.granted_at !== null ? withFinalPeriod(formatTimestamp(state.granted_at)) : '—.'}
                    </p>
                  </Alert>

                  {!state.is_current_version ? (
                    <Alert tone="info" title="Las condiciones cambiaron">
                      <p>
                        Publicamos una versión más nueva de las condiciones, así que
                        hace falta volver a aceptarlas.
                      </p>
                    </Alert>
                  ) : null}
                </>
              ) : (
                <Alert tone="info" title="No tenés un consentimiento vigente">
                  <p>
                    {state.revoked_at !== null ? (
                      <>
                        Lo revocaste el{' '}
                        {withFinalPeriod(formatTimestamp(state.revoked_at))}
                        {state.revoked_reason !== null
                          ? ` Motivo: ${withFinalPeriod(state.revoked_reason)}`
                          : ''}
                      </>
                    ) : (
                      'Todavía no aceptaste las condiciones de privacidad.'
                    )}
                    {' '}
                    MediTrace no puede usar tus datos para las finalidades descritas en
                    las condiciones.
                  </p>
                </Alert>
              )}

              {!state.granted || !state.is_current_version ? (
                <div>
                  <Button
                    type="button"
                    disabled={isSubmitting || isNoticeLoading || notice === null}
                    onClick={() => void handleAccept()}
                  >
                    {isSubmitting
                      ? 'Guardando…'
                      : `Aceptar las condiciones (versión ${notice?.policy_version ?? '…'})`}
                  </Button>
                </div>
              ) : null}

              {state.granted && !isRevoking ? (
                <div ref={revokeActionRef}>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isSubmitting}
                    onClick={openRevocation}
                  >
                    Revocar el consentimiento
                  </Button>
                </div>
              ) : null}
            </div>
          </section>

          {actionError !== null ? (
            <Alert tone="error" title="No pudimos completar la operación" focusRef={actionErrorRef}>
              <p>{actionError}</p>
            </Alert>
          ) : null}

          {isRevoking ? (
            <section
              aria-labelledby={REVOKE_HEADING_ID}
              onKeyDown={handleRevokeKeyDown}
              className="rounded-xl bg-white p-6 ring-1 ring-slate-300"
            >
              <h2
                id={REVOKE_HEADING_ID}
                ref={revokeHeadingRef}
                tabIndex={-1}
                className="text-lg font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
              >
                Revocar el consentimiento
              </h2>
              <p className="mt-2 text-sm text-slate-700">
                Al revocar dejás de autorizar el uso de tus datos para las finalidades
                de estas condiciones. Antes de confirmar, revisá qué implica y qué
                opciones te quedan.
              </p>

              {/* HU03: the consequences are read before confirming, not only after. */}
              <div aria-live="polite" className="mt-4">
                {notice !== null ? (
                  <>
                    <h3 className="font-semibold text-slate-900">Si revocás tu consentimiento</h3>
                    <ConsequenceList
                      id={REVOKE_CONSEQUENCES_ID}
                      consequences={notice.revocation_consequences}
                    />
                    <h4 className="mt-4 font-semibold text-slate-900">
                      Qué opciones te quedan después
                    </h4>
                    <OptionList options={notice.revocation_options} />
                  </>
                ) : isNoticeLoading ? (
                  <p className="text-sm text-slate-700">Cargando qué implica revocar…</p>
                ) : noticeLoadError !== null ? (
                  <Alert tone="error" title="No pudimos cargar qué implica revocar">
                    <p>
                      Volvé a intentar para leer las consecuencias antes de confirmar.
                      Si confirmás igual, te las mostramos después de revocar.
                    </p>
                    <Button type="button" variant="secondary" className="mt-3" onClick={reloadNotice}>
                      Volver a intentar
                    </Button>
                  </Alert>
                ) : null}
              </div>

              <div className="mt-6 flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="motivo-revocacion"
                    className="text-base font-semibold text-slate-900"
                  >
                    Motivo (opcional)
                  </label>
                  <textarea
                    id="motivo-revocacion"
                    rows={3}
                    maxLength={MAX_REASON_LENGTH}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    disabled={isSubmitting}
                    className="w-full rounded-lg border-2 border-control-border bg-white px-3 py-2 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 disabled:bg-slate-100"
                  />
                  <p className="text-sm text-slate-700">
                    Se guarda junto con la fecha de la revocación.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    aria-describedby={notice !== null ? REVOKE_CONSEQUENCES_ID : undefined}
                    onClick={() => void handleRevoke()}
                  >
                    {isSubmitting ? 'Revocando…' : 'Confirmar revocación'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isSubmitting}
                    onClick={cancelRevocation}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            </section>
          ) : null}

          {revocation !== null ? (
            <section
              aria-labelledby="consecuencias-titulo"
              className="rounded-xl bg-white p-6 ring-1 ring-slate-300"
            >
              <h2
                id="consecuencias-titulo"
                ref={consequencesHeadingRef}
                tabIndex={-1}
                className="text-lg font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
              >
                Qué pasa ahora
              </h2>

              <Alert tone="success" title={revocation.message} className="mt-3">
                <p>
                  Revocado el {formatTimestamp(revocation.revoked_at)}, con la versión{' '}
                  <span className="font-semibold">{revocation.policy_version}</span>.
                </p>
              </Alert>

              <h3 className="mt-5 font-semibold text-slate-900">
                Consecuencias de esta revocación
              </h3>
              <ConsequenceList consequences={revocation.consequences} />

              <h3 className="mt-5 font-semibold text-slate-900">Qué podés hacer ahora</h3>
              <OptionList options={revocation.available_options} />
            </section>
          ) : null}

          <section aria-labelledby="historial-titulo">
            <h2 id="historial-titulo" className="text-lg font-bold text-slate-900">
              Historial de decisiones
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Cada aceptación y cada revocación queda registrada con su fecha y su
              versión. Nada se sobreescribe.
            </p>

            {records.length === 0 ? (
              <p className="mt-3 text-slate-700">Todavía no hay decisiones registradas.</p>
            ) : (
              // At narrow widths the table scrolls sideways: the container takes
              // the focus so the keyboard can scroll it, and it has a name.
              <div
                role="region"
                aria-label="Historial de decisiones (desplazable)"
                tabIndex={0}
                className="mt-3 overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
              >
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Historial de decisiones de consentimiento, de la más reciente a la más
                    antigua.
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-300">
                      <th scope="col" className="py-2 pr-4 font-semibold text-slate-900">
                        Fecha
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold text-slate-900">
                        Acción
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold text-slate-900">
                        Versión
                      </th>
                      <th scope="col" className="py-2 font-semibold text-slate-900">
                        Motivo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((record) => (
                      <tr key={record.id} className="border-b border-slate-200">
                        <td className="py-2 pr-4 text-slate-700">
                          {formatTimestamp(record.created_at)}
                        </td>
                        <td className="py-2 pr-4 text-slate-900">
                          {eventLabel(record.event)}
                        </td>
                        <td className="py-2 pr-4 text-slate-700">
                          {record.policy_version}
                        </td>
                        <td className="py-2 text-slate-700">
                          {record.reason ?? <span aria-hidden="true">—</span>}
                          {record.reason === null ? (
                            <span className="sr-only">Sin motivo</span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
