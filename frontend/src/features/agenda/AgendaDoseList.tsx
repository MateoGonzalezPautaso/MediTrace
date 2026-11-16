import { BellRing, CalendarDays, Clock3 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { registerDoseSkipped, registerDoseTaken } from '../../services/doseService';
import { extractErrorMessage, extractValidationIssues, isConsentRequiredError, issueRootField } from '../../services/errors';
import type { DayDoses, Dose, DoseSkip } from '../../types/dose';
import { useNow } from '../../hooks/useNow';
import { doseInstant, registrableFrom } from '../../utils/dose';
import { formatQuantity } from '../../utils/treatment';
import { formatFullDate } from './agendaCalendar';
import { DoseSkipForm } from './DoseSkipForm';
import { DOSE_STATUS_STYLES } from './doseStatus';
import { PostponeForm } from './PostponeForm';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface AgendaDoseListProps {
  day: DayDoses | null;
  isLoading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onDoseRegistered: (dose: Dose) => void;
  /** Una toma pospuesta (HU13): se muestra con su nuevo recordatorio sin recargar el día. */
  onDosePostponed: (dose: Dose) => void;
  /** Toma que abrió un recordatorio (HU11): se destaca y recibe el foco al cargar. */
  targetDoseId?: number | null;
}

function EmptyDay({ title, children }: { title: string; children: string }) {
  return (
    <div className="agenda-dose-placeholder">
      <span className="agenda-empty-icon"><CalendarDays size={28} aria-hidden="true" /></span>
      <h3 className="mt-4 text-xl font-semibold">{title}</h3>
      <p className="mt-2 max-w-md text-muted">{children}</p>
      <Button asChild appearance="brand" variant="secondary" className="mt-5"><Link to="/tratamientos">Ver mis tratamientos</Link></Button>
    </div>
  );
}

/** Fecha y hora locales de un instante en la zona de la cuenta, con la del dispositivo si el navegador no la conoce. */
function localParts(instant: string, timeZone: string) {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('es-AR', { ...options, timeZone });
  } catch {
    format = new Intl.DateTimeFormat('es-AR', options);
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => format.formatToParts(new Date(instant)).find((item) => item.type === type)?.value ?? '';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, shortDate: `${part('day')}/${part('month')}/${part('year')}`, time: `${part('hour')}:${part('minute')}` };
}

/** «Podés registrarla desde las 07:00», con la fecha si es otro día. */
function opensText(opens: number, day: DayDoses) {
  const local = localParts(new Date(opens).toISOString(), day.timezone);
  return local.date === day.today ? `Podés registrarla desde las ${local.time}.` : `Podés registrarla desde el ${local.shortDate} a las ${local.time}.`;
}

/** «Registrada a las 21:30», con la fecha si el registro se hizo otro día. */
function registeredText(registeredAt: string, day: DayDoses) {
  const local = localParts(registeredAt, day.timezone);
  return local.date === day.date ? `Registrada a las ${local.time}.` : `Registrada el ${local.shortDate} a las ${local.time}.`;
}

/** «Te lo recordamos a las 21:30», con la fecha si el recordatorio cae otro día. */
function reminderText(remindAt: string, day: DayDoses) {
  const local = localParts(remindAt, day.timezone);
  return local.date === day.date ? `Te lo recordamos a las ${local.time}.` : `Te lo recordamos el ${local.shortDate} a las ${local.time}.`;
}

/** What the person said about the omission: the «Otro» text or the chosen option. */
function skipReasonText(dose: Dose) {
  const reason = dose.skip_note ?? dose.skip_reason_label;
  return reason === null ? '' : ` · Motivo: ${reason}${/[.!?]$/.test(reason) ? '' : '.'}`;
}

/** The request in flight for a dose: its other actions wait until it ends; other doses don't. */
type Registration = 'taken' | 'skipped' | 'postponed';

/**
 * Tomas generadas del día (HU08), su registro como realizada (HU12) u omitida (HU14)
 * y posponerlas (HU13). Solo se registran tomas de hoy o de días anteriores; posponer
 * se puede también con antelación, siempre que la toma no esté realizada ni omitida.
 * Registrar el otro estado corrige el registro anterior.
 */
export function AgendaDoseList({ day, isLoading, loadError, onRetry, onDoseRegistered, onDosePostponed, targetDoseId = null }: AgendaDoseListProps) {
  const [registering, setRegistering] = useState<ReadonlyMap<number, Registration>>(new Map());
  // Same doses, read synchronously: a double click must not send two requests.
  const inFlight = useRef(new Set<number>());
  const [skipFormId, setSkipFormId] = useState<number | null>(null);
  const [postponingId, setPostponingId] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ doseId: number; message: string; field?: 'note'; requiresConsent?: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const headings = useRef(new Map<number, HTMLHeadingElement>());
  const focusedTarget = useRef<number | null>(null);
  // The registration buttons of a dose appear an hour before its time.
  const now = useNow(30_000);

  useEffect(() => {
    if (targetDoseId === null || focusedTarget.current === targetDoseId) return;
    const heading = headings.current.get(targetDoseId);
    if (heading === undefined) return;
    focusedTarget.current = targetDoseId;
    heading.focus();
    heading.scrollIntoView?.({ block: 'center' });
  }, [targetDoseId, day]);

  async function register(dose: Dose, kind: 'taken' | 'skipped', skip?: DoseSkip) {
    if (inFlight.current.has(dose.id)) return;
    const trigger = document.activeElement;
    markBusy(dose.id, kind);
    // Closes an open postpone form, unless it is saving for another dose.
    setPostponingId((current) => (current !== null && current !== dose.id && inFlight.current.has(current) ? current : null));
    setFailure(null);
    setAnnouncement('');
    try {
      const updated = kind === 'taken' ? await registerDoseTaken(dose.id) : await registerDoseSkipped(dose.id, skip ?? { reason: null, note: null });
      onDoseRegistered(updated);
      setSkipFormId(null);
      setAnnouncement(`Registraste como ${kind === 'taken' ? 'realizada' : 'omitida'} la toma de las ${dose.local_time} de ${dose.medication.name}.`);
      // The button goes away with the registration: keep the place in the list,
      // unless the person already moved on while it was being saved.
      const focused = document.activeElement;
      if (focused === trigger || focused === null || focused === document.body || !focused.isConnected) {
        headings.current.get(dose.id)?.focus();
      }
    } catch (error: unknown) {
      const onNote = kind === 'skipped' && extractValidationIssues(error).some((issue) => issueRootField(issue) === 'note');
      setFailure({ doseId: dose.id, message: extractErrorMessage(error), field: onNote ? 'note' : undefined, requiresConsent: isConsentRequiredError(error) });
    } finally {
      markBusy(dose.id, null);
    }
  }

  function markBusy(doseId: number, kind: Registration | null) {
    if (kind === null) inFlight.current.delete(doseId);
    else inFlight.current.add(doseId);
    setRegistering((current) => {
      const next = new Map(current);
      if (kind === null) next.delete(doseId);
      else next.set(doseId, kind);
      return next;
    });
  }

  function openSkipForm(dose: Dose) {
    setFailure(null);
    setPostponingId(null);
    setSkipFormId(dose.id);
  }

  function closeSkipForm(dose: Dose) {
    setFailure(null);
    setSkipFormId(null);
    // Back to the button that opened the form, once it is rendered again.
    requestAnimationFrame(() => document.getElementById(`agenda-skip-open-${dose.id}`)?.focus());
  }

  function postponed(dose: Dose, updated: Dose) {
    setPostponingId(null);
    onDosePostponed(updated);
    // The same words as the screen: a reminder that moved to another day says so.
    const until = updated.remind_at !== null && day !== null ? ` ${reminderText(updated.remind_at, day)}` : '';
    setAnnouncement(`Pospusiste la toma de las ${dose.local_time} de ${dose.medication.name}. Sigue sin registrarse como realizada.${until}`);
    headings.current.get(dose.id)?.focus();
  }

  function togglePostpone(doseId: number) {
    if (postponingId === doseId) {
      setPostponingId(null);
      return;
    }
    setFailure(null);
    setPostponingId(doseId);
  }

  function cancelPostpone(doseId: number) {
    setPostponingId(null);
    // Back to the button that opened the form.
    requestAnimationFrame(() => document.getElementById(`agenda-dose-postpone-${doseId}`)?.focus());
  }

  if (loadError !== null) {
    return (
      <div className="mt-4">
        <Alert tone="error" title="No pudimos cargar las tomas de este día.">
          <p>{loadError}</p>
          <Button appearance="brand" variant="secondary" className="mt-3" onClick={onRetry}>Reintentar</Button>
        </Alert>
      </div>
    );
  }
  if (isLoading || day === null) {
    return <p role="status" className="mt-4 text-muted">Cargando las tomas…</p>;
  }
  if (day.date > day.available_until) {
    return (
      <EmptyDay title="Todavía no hay tomas generadas para esta fecha">
        {`Las tomas se generan hasta el ${formatFullDate(day.available_until)}. Volvé a consultar más cerca de la fecha.`}
      </EmptyDay>
    );
  }
  if (day.doses.length === 0) {
    return (
      <EmptyDay title="No hay tomas programadas para este día">
        Las tomas se generan a partir de los horarios de tus tratamientos vigentes.
      </EmptyDay>
    );
  }
  const opensFor = (dose: Dose) => registrableFrom(dose);
  const waiting = day.doses.filter((dose) => {
    const opens = opensFor(dose);
    return opens !== null && opens > now && (dose.status === 'not_registered' || dose.status === 'postponed');
  });
  return (
    <>
      <ol className="agenda-dose-items">
        {day.doses.map((dose) => {
          const { Icon, className } = DOSE_STATUS_STYLES[dose.status];
          const deleted = dose.medication.deleted_at != null;
          const registeringThis = registering.get(dose.id) ?? null;
          const errorId = `agenda-dose-error-${dose.id}`;
          const doseFailure = failure?.doseId === dose.id ? failure : null;
          const hasError = doseFailure !== null && doseFailure.field === undefined;
          const skipFormOpen = skipFormId === dose.id;
          const canPostpone = dose.status === 'not_registered' || dose.status === 'postponed';
          const label = `la toma de las ${dose.local_time} de ${dose.medication.name}`;
          const isTarget = dose.id === targetDoseId;
          const opens = opensFor(dose);
          const canRegister = opens !== null && opens <= now;
          return (
            <li key={dose.id} className={isTarget ? 'agenda-dose-item agenda-dose-target' : 'agenda-dose-item'}>
              <p className="agenda-dose-time"><time dateTime={doseInstant(dose)}>{dose.local_time}</time></p>
              <div className="agenda-dose-body">
                <div className="agenda-dose-heading">
                  <h3 className="agenda-dose-name focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus" tabIndex={-1}
                    ref={(element) => { if (element) headings.current.set(dose.id, element); else headings.current.delete(dose.id); }}>
                    {dose.medication.name} · {dose.medication.presentation}
                  </h3>
                  {/* El estado va junto al nombre también en el orden de lectura, antes de las acciones. */}
                  <span className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {dose.status_label}</span>
                </div>
                {isTarget && <p className="agenda-dose-target-label"><BellRing size={16} aria-hidden="true" /> Toma del recordatorio</p>}
                <p className="mt-1 text-sm text-muted">
                  Cantidad: {formatQuantity(dose.quantity)}
                  {dose.scheduled_at === null ? ' · Según necesidad, sin horario programado.' : ''}
                  {dose.status === 'not_registered' ? ' · Todavía no registraste qué ocurrió.' : ''}
                  {!canRegister && opens !== null && canPostpone ? ` · ${opensText(opens, day)}` : ''}
                  {dose.status === 'skipped' ? skipReasonText(dose) : ''}
                  {(dose.status === 'taken' || dose.status === 'skipped') && dose.registered_at != null ? ` · ${registeredText(dose.registered_at, day)}` : ''}
                  {dose.status === 'postponed' && dose.remind_at != null ? ` · ${reminderText(dose.remind_at, day)} Todavía no la registraste como realizada.` : ''}
                  {deleted ? ' · Medicamento eliminado de tu lista.' : ''}
                </p>
                {dose.scheduled_at !== null && (canRegister || canPostpone) && !skipFormOpen && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {canRegister && dose.status !== 'taken' && (
                      <Button appearance="brand" aria-disabled={registeringThis === 'taken' || undefined} disabled={registeringThis !== null && registeringThis !== 'taken'}
                        aria-label={`${registeringThis === 'taken' ? 'Registrando' : 'Registrar realizada'} ${label}`}
                        aria-describedby={hasError ? errorId : undefined} onClick={() => void register(dose, 'taken')}>
                        {registeringThis === 'taken' ? 'Registrando…' : 'Registrar realizada'}
                      </Button>
                    )}
                    {canRegister && dose.status !== 'skipped' && (
                      <Button id={`agenda-skip-open-${dose.id}`} appearance="brand" variant="secondary" aria-label={`Registrar omitida ${label}`}
                        disabled={registeringThis !== null} onClick={() => openSkipForm(dose)}>
                        Registrar omitida
                      </Button>
                    )}
                    {canPostpone && (
                      <Button id={`agenda-dose-postpone-${dose.id}`} appearance="brand" variant="secondary" aria-expanded={postponingId === dose.id}
                        aria-label={`${dose.status === 'postponed' ? 'Cambiar el recordatorio de' : 'Posponer'} ${label}`} disabled={registeringThis !== null}
                        onClick={() => togglePostpone(dose.id)}>
                        <Clock3 size={18} aria-hidden="true" /> {dose.status === 'postponed' ? 'Cambiar recordatorio' : 'Posponer'}
                      </Button>
                    )}
                  </div>
                )}
                {canPostpone && postponingId === dose.id && (
                  <PostponeForm dose={dose} timeZone={day.timezone} onPostponed={(updated) => postponed(dose, updated)} onCancel={() => cancelPostpone(dose.id)}
                    onSavingChange={(saving) => markBusy(dose.id, saving ? 'postponed' : null)} />
                )}
                {skipFormOpen && (
                  <DoseSkipForm dose={dose} isSubmitting={registeringThis === 'skipped'} noteError={doseFailure?.field === 'note' ? doseFailure.message : null}
                    onSubmit={(skip) => void register(dose, 'skipped', skip)} onCancel={() => closeSkipForm(dose)} />
                )}
                {hasError && (
                  <div id={errorId} role="alert" className="mt-3">
                    <Alert tone="error" title={doseFailure.message}>{doseFailure.requiresConsent ? <ConsentRequiredLink /> : null}</Alert>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">{announcement}</p>
      {waiting.length > 0 && <p className="text-sm text-muted">Podés registrar una toma como realizada u omitida desde una hora antes de su horario. Mientras tanto, podés posponerla.</p>}
    </>
  );
}
