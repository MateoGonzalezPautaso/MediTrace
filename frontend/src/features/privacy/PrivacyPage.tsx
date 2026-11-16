import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { CircleCheck, CircleDashed } from 'lucide-react';
import { ExportDataSection } from './ExportDataSection';
import { DeleteAccountSection } from './DeleteAccountSection';
import { AccountActivitySection } from './AccountActivitySection';
import { PrivacyGroup } from './PrivacyGroup';
import { PrivacyNotice } from './PrivacyNotice';
import { ReadingPreferences } from './ReadingPreferences';
import { ReminderSettings } from './ReminderSettings';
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
    <ul id={id} className="mt-2 flex list-disc flex-col gap-2 pl-5 text-muted">
      {consequences.map((consequence) => (
        <li key={consequence}>{consequence}</li>
      ))}
    </ul>
  );
}

function OptionList({ options }: { options: ConsentOption[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-2">
      {options.map((option) => (
        <li key={option.code} className="privacy-option">
          <p className="font-semibold text-ink">{option.label}</p>
          <p className="text-sm text-muted">{option.description}</p>
          {/* The state is said in words; the icon and color only reinforce it. */}
          <p className="privacy-option-state" data-available={option.available}>
            {option.available
              ? <CircleCheck size={16} aria-hidden="true" />
              : <CircleDashed size={16} aria-hidden="true" />}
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
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [historyLoadError, setHistoryLoadError] = useState<string | null>(null);
  const [historyAttempt, setHistoryAttempt] = useState(0);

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
  const historyHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusHistoryAfterReload = useRef(false);
  const consequencesHeadingRef = useRef<HTMLHeadingElement>(null);
  const revokeHeadingRef = useRef<HTMLHeadingElement>(null);
  const revokeActionRef = useRef<HTMLDivElement>(null);
  const actionErrorRef = useFocusOnFailure(actionFailureCount);
  // «Exportar mis datos primero» in the deletion step opens the export step.
  const [exportRequest, setExportRequest] = useState(0);
  const requestExport = useCallback(() => setExportRequest((current) => current + 1), []);

  useEffect(() => {
    let cancelled = false;

    fetchConsentState()
      .then((consentState) => {
        if (cancelled) {
          return;
        }
        setState(consentState);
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
    let cancelled = false;

    fetchConsentHistory()
      .then((history) => {
        if (!cancelled) {
          setRecords(history.records);
          setHistoryLoadError(null);
          if (focusHistoryAfterReload.current) historyHeadingRef.current?.focus();
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setHistoryLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) {
          setIsHistoryLoading(false);
          focusHistoryAfterReload.current = false;
        }
      });

    return () => { cancelled = true; };
  }, [historyAttempt]);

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
    setHistoryAttempt((current) => current + 1);
  }, []);

  const reloadHistory = useCallback(() => {
    focusHistoryAfterReload.current = true;
    setIsHistoryLoading(true);
    setHistoryAttempt((current) => current + 1);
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
      // The successful response confirms the revocation even if a later read fails.
      setState((current) => current === null ? null : {
        ...current,
        granted: false,
        policy_version: result.policy_version,
        revoked_at: result.revoked_at,
        revoked_reason: reason.trim() || null,
      });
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

  const titleFocusClasses = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus';

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content privacy-page">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Tu configuración y privacidad</h1>
      <p className="mt-2 text-muted">
        Ajustá la lectura, mirá qué datos tratamos y cambiá tu
        decisión cuando quieras.
      </p>

      <div aria-live="polite" className={isLoading && state === null || loadError !== null ? 'mt-6 flex flex-col gap-6' : undefined}>
        {isLoading && state === null ? (
          <p className="text-muted">Cargando tu consentimiento…</p>
        ) : null}

        {loadError !== null ? (
          <Alert tone="error" title="No pudimos leer tu consentimiento">
            <p>{loadError}</p>
            {revocation !== null ? <p>La revocación ya fue confirmada. Este error solo afecta la consulta de actualización.</p> : null}
            <Button appearance="brand" type="button" variant="secondary" className="mt-3" onClick={reload}>
              Volver a intentar
            </Button>
          </Alert>
        ) : null}
      </div>

      <PrivacyGroup
        id="consent-group-title"
        title="Consentimiento"
        description="Tu decisión sobre el uso de tus datos, las condiciones vigentes y cada cambio que hiciste."
      >
        <div className="privacy-card">
          {state !== null ? (
            <section aria-labelledby="estado-titulo" className="privacy-block">
              <h3
                id="estado-titulo"
                ref={stateHeadingRef}
                tabIndex={-1}
                className={cn('privacy-card-title', titleFocusClasses)}
              >
                Tu consentimiento
              </h3>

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

                {(!state.granted || !state.is_current_version) || (state.granted && !isRevoking) ? (
                  <div className="privacy-actions">
                    {!state.granted || !state.is_current_version ? (
                      <Button
                        appearance="brand"
                        type="button"
                        disabled={isSubmitting || isNoticeLoading || notice === null}
                        onClick={() => void handleAccept()}
                      >
                        {isSubmitting
                          ? 'Guardando…'
                          : `Aceptar las condiciones (versión ${notice?.policy_version ?? '…'})`}
                      </Button>
                    ) : null}

                    {state.granted && !isRevoking ? (
                      <div ref={revokeActionRef}>
                        <Button
                          appearance="brand"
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
                ) : null}

                {actionError !== null ? (
                  <Alert tone="error" title="No pudimos completar la operación" focusRef={actionErrorRef}>
                    <p>{actionError}</p>
                  </Alert>
                ) : null}
              </div>
            </section>
          ) : (
            <p className="privacy-block text-sm text-muted">El estado de tu consentimiento se mostrará cuando la consulta esté disponible.</p>
          )}

          {state !== null && isRevoking ? (
            <section
              aria-labelledby={REVOKE_HEADING_ID}
              onKeyDown={handleRevokeKeyDown}
              className="privacy-block"
            >
              <h3
                id={REVOKE_HEADING_ID}
                ref={revokeHeadingRef}
                tabIndex={-1}
                className={cn('privacy-card-title', titleFocusClasses)}
              >
                Revocar el consentimiento
              </h3>
              <p className="mt-2 text-sm text-muted">
                Al revocar dejás de autorizar el uso de tus datos para las finalidades
                de estas condiciones. Antes de confirmar, revisá qué implica y qué
                opciones te quedan.
              </p>

              {/* HU03: the consequences are read before confirming, not only after. */}
              <div aria-live="polite" className="mt-4">
                {notice !== null ? (
                  <>
                    <h4 className="font-semibold text-ink">Si revocás tu consentimiento</h4>
                    <ConsequenceList
                      id={REVOKE_CONSEQUENCES_ID}
                      consequences={notice.revocation_consequences}
                    />
                    <h4 className="mt-4 font-semibold text-ink">
                      Qué opciones te quedan después
                    </h4>
                    <OptionList options={notice.revocation_options} />
                  </>
                ) : isNoticeLoading ? (
                  <p className="text-sm text-muted">Cargando qué implica revocar…</p>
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

              <div className="mt-5 flex flex-col gap-2">
                <label
                  htmlFor="motivo-revocacion"
                  className="text-base font-semibold text-ink"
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
                  aria-describedby="motivo-revocacion-ayuda"
                  className="w-full rounded-lg border-2 border-control-border bg-surface px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:bg-canvas"
                />
                <p id="motivo-revocacion-ayuda" className="text-sm text-muted">
                  Hasta {MAX_REASON_LENGTH} caracteres. Se guarda junto con la fecha de la revocación.
                </p>
              </div>

              <div className="privacy-actions mt-5">
                <Button
                  appearance="brand"
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting}
                  onClick={cancelRevocation}
                >
                  Cancelar
                </Button>
                <Button
                  appearance="brand"
                  type="button"
                  disabled={isSubmitting}
                  aria-describedby={notice !== null ? REVOKE_CONSEQUENCES_ID : undefined}
                  onClick={() => void handleRevoke()}
                >
                  {isSubmitting ? 'Revocando…' : 'Confirmar revocación'}
                </Button>
              </div>
            </section>
          ) : null}

          {revocation !== null ? (
            <section aria-labelledby="consecuencias-titulo" className="privacy-block">
              <h3
                id="consecuencias-titulo"
                ref={consequencesHeadingRef}
                tabIndex={-1}
                className={cn('privacy-card-title', titleFocusClasses)}
              >
                Qué pasa ahora
              </h3>

              <Alert tone="success" title={revocation.message} className="mt-3">
                <p>
                  Revocado el {formatTimestamp(revocation.revoked_at)}, con la versión{' '}
                  <span className="font-semibold">{revocation.policy_version}</span>.
                </p>
              </Alert>

              <h4 className="mt-5 font-semibold text-ink">
                Consecuencias de esta revocación
              </h4>
              <ConsequenceList consequences={revocation.consequences} />

              <h4 className="mt-5 font-semibold text-ink">Qué podés hacer ahora</h4>
              <OptionList options={revocation.available_options} />
            </section>
          ) : null}

          <section className="privacy-block" aria-labelledby="conditions-title">
            <h3 id="conditions-title" className="privacy-card-title">Condiciones de privacidad</h3>
            <p className="mt-1 text-sm text-muted">Consultá qué datos tratamos y para qué. Las condiciones que se muestran son las vigentes.</p>
            <div aria-live="polite">
              {isNoticeLoading ? <p className="mt-3 text-sm text-muted">Cargando las condiciones…</p> : null}
              {noticeLoadError !== null ? (
                <Alert tone="error" title="No pudimos cargar las condiciones" className="mt-3">
                  <p>Volvé a intentar para leerlas. Mientras tanto, no podés aceptar una nueva versión.</p>
                  <Button appearance="brand" variant="secondary" className="mt-3" onClick={reloadNotice}>Reintentar condiciones</Button>
                </Alert>
              ) : null}
            </div>
            {notice !== null ? (
              <details className="privacy-conditions mt-2" open={!state?.granted || !state.is_current_version}>
                <summary>Leer las condiciones vigentes</summary>
                <div className="mt-3"><PrivacyNotice notice={notice} heading="Qué datos tratamos y para qué" appearance="brand" headingLevel={4} /></div>
              </details>
            ) : null}
          </section>

          {state !== null ? (
            <section aria-labelledby="historial-titulo" className="privacy-block">
              <h3 id="historial-titulo" ref={historyHeadingRef} tabIndex={-1} className={cn('privacy-card-title', titleFocusClasses)}>
                Historial de decisiones
              </h3>
              <p className="mt-1 text-sm text-muted">
                Cada aceptación y cada revocación queda registrada con su fecha y su
                versión. Nada se sobreescribe.
              </p>

              <div aria-live="polite">
                {isHistoryLoading ? <p className="mt-3 text-muted">Cargando tu historial…</p> : null}
                {historyLoadError !== null ? (
                  <Alert tone="error" title="No pudimos actualizar tu historial" className="mt-3">
                    <p>{historyLoadError}</p>
                    <p>El estado de tu consentimiento se muestra por separado. El historial puede estar desactualizado.</p>
                    <Button appearance="brand" variant="secondary" className="mt-3" disabled={isHistoryLoading} onClick={reloadHistory}>Reintentar historial</Button>
                  </Alert>
                ) : null}
              </div>
              {!isHistoryLoading && historyLoadError === null && records.length === 0 ? (
                <p className="mt-3 text-muted">Todavía no hay decisiones registradas.</p>
              ) : records.length > 0 ? (
                // At narrow widths the table scrolls sideways: the container takes
                // the focus so the keyboard can scroll it, and it has a name.
                <div
                  role="region"
                  aria-label="Historial de decisiones (desplazable)"
                  tabIndex={0}
                  className="relative mt-3 overflow-x-auto rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <table className="w-full border-collapse text-left text-sm">
                    <caption className="sr-only">
                      Historial de decisiones de consentimiento, de la más reciente a la más
                      antigua.
                    </caption>
                    <thead>
                      <tr className="border-b border-control-border">
                        <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                          Fecha
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                          Acción
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                          Versión
                        </th>
                        <th scope="col" className="py-2 font-semibold text-ink">
                          Motivo
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((record) => (
                        <tr key={record.id} className="border-b border-agenda-border">
                          <td className="py-2 pr-4 text-muted">
                            {formatTimestamp(record.created_at)}
                          </td>
                          <td className="py-2 pr-4 text-ink">
                            {eventLabel(record.event)}
                          </td>
                          <td className="py-2 pr-4 text-muted">
                            {record.policy_version}
                          </td>
                          <td className="py-2 text-muted">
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
              ) : null}
              <p className="mt-3 text-sm text-muted">Este historial registra tus decisiones de consentimiento. Los inicios de sesión y las demás acciones sobre tus datos están en «Actividad de tu cuenta», más abajo.</p>
            </section>
          ) : null}
        </div>
      </PrivacyGroup>

      <PrivacyGroup
        id="reminders-title"
        title="Recordatorios"
        description="La agenda es tu referencia principal. Los avisos la complementan: no se garantiza su entrega y nunca registran una toma automáticamente."
      >
        <ReminderSettings />
      </PrivacyGroup>

      <PrivacyGroup
        id="reading-title"
        title="Lectura y accesibilidad"
        description="Estos ajustes se aplican a todas las pantallas de MediTrace en este navegador. No se guardan en tu cuenta."
      >
        <ReadingPreferences />
      </PrivacyGroup>

      <PrivacyGroup
        id="data-title"
        title="Tu información y tu cuenta"
        description="Revisá la actividad de tu cuenta, descargá una copia de tu información o eliminá tu cuenta."
      >
        <AccountActivitySection />
        <ExportDataSection openRequest={exportRequest} />
        <DeleteAccountSection onExportFirst={requestExport} />
      </PrivacyGroup>

      <p className="agenda-footer">MediTrace organiza lo que vos cargás. No realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
    </main>
  );
}
