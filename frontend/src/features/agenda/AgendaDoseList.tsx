import { CalendarDays, Clock3 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { registerDoseTaken } from '../../services/doseService';
import { extractErrorMessage } from '../../services/errors';
import type { DayDoses, Dose } from '../../types/dose';
import { formatQuantity } from '../../utils/treatment';
import { formatFullDate } from './agendaCalendar';
import { DOSE_STATUS_STYLES } from './doseStatus';
import { PostponeForm } from './PostponeForm';

interface AgendaDoseListProps {
  day: DayDoses | null;
  isLoading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onDoseRegistered: (dose: Dose) => void;
  /** Una toma pospuesta (HU13): se muestra con su nuevo recordatorio sin recargar el día. */
  onDosePostponed: (dose: Dose) => void;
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

/**
 * Tomas generadas del día (HU08), su registro como realizada (HU12) y posponerlas (HU13).
 * Solo se registran tomas de hoy o de días anteriores; posponer se puede también con
 * antelación, siempre que la toma no esté realizada ni omitida.
 */
export function AgendaDoseList({ day, isLoading, loadError, onRetry, onDoseRegistered, onDosePostponed }: AgendaDoseListProps) {
  const [registeringId, setRegisteringId] = useState<number | null>(null);
  const [postponingId, setPostponingId] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ doseId: number; message: string } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const headings = useRef(new Map<number, HTMLHeadingElement>());

  async function registerTaken(dose: Dose) {
    if (registeringId !== null) return;
    setRegisteringId(dose.id);
    setPostponingId(null);
    setFailure(null);
    setAnnouncement('');
    try {
      const updated = await registerDoseTaken(dose.id);
      onDoseRegistered(updated);
      setAnnouncement(`Registraste como realizada la toma de las ${dose.local_time} de ${dose.medication.name}.`);
      // The button goes away with the registration: keep the place in the list.
      headings.current.get(dose.id)?.focus();
    } catch (error: unknown) {
      setFailure({ doseId: dose.id, message: extractErrorMessage(error) });
    } finally {
      setRegisteringId(null);
    }
  }

  function postponed(dose: Dose, updated: Dose) {
    setPostponingId(null);
    onDosePostponed(updated);
    const until = updated.remind_at !== null ? ` Te lo recordamos a las ${localParts(updated.remind_at, day?.timezone ?? '').time}.` : '';
    setAnnouncement(`Pospusiste la toma de las ${dose.local_time} de ${dose.medication.name}. Sigue sin registrarse como realizada.${until}`);
    headings.current.get(dose.id)?.focus();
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
  const canRegister = day.date <= day.today;
  return (
    <>
      <ol className="agenda-dose-items">
        {day.doses.map((dose) => {
          const { Icon, className } = DOSE_STATUS_STYLES[dose.status];
          const deleted = dose.medication.deleted_at != null;
          const registering = registeringId === dose.id;
          const errorId = `agenda-dose-error-${dose.id}`;
          const hasError = failure?.doseId === dose.id;
          return (
            <li key={dose.id} className="agenda-dose-item">
              <p className="agenda-dose-time"><time dateTime={dose.scheduled_at}>{dose.local_time}</time></p>
              <div className="agenda-dose-body">
                <h3 className="agenda-dose-name focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus" tabIndex={-1}
                  ref={(element) => { if (element) headings.current.set(dose.id, element); else headings.current.delete(dose.id); }}>
                  {dose.medication.name} · {dose.medication.presentation}
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Cantidad: {formatQuantity(dose.quantity)}
                  {dose.status === 'not_registered' ? ' · Todavía no registraste qué ocurrió.' : ''}
                  {dose.status === 'taken' && dose.registered_at != null ? ` · ${registeredText(dose.registered_at, day)}` : ''}
                  {dose.status === 'postponed' && dose.remind_at != null ? ` · ${reminderText(dose.remind_at, day)} Todavía no la registraste como realizada.` : ''}
                  {deleted ? ' · Medicamento eliminado de tu lista.' : ''}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {canRegister && dose.status !== 'taken' && (
                    <Button appearance="brand" aria-disabled={registering || undefined}
                      aria-label={`${registering ? 'Registrando' : 'Registrar realizada'} la toma de las ${dose.local_time} de ${dose.medication.name}`}
                      aria-describedby={hasError ? errorId : undefined} onClick={() => void registerTaken(dose)}>
                      {registering ? 'Registrando…' : 'Registrar realizada'}
                    </Button>
                  )}
                  {(dose.status === 'not_registered' || dose.status === 'postponed') && postponingId !== dose.id && (
                    <Button id={`agenda-dose-postpone-${dose.id}`} appearance="brand" variant="secondary" aria-expanded={false}
                      aria-label={`${dose.status === 'postponed' ? 'Cambiar el recordatorio de' : 'Posponer'} la toma de las ${dose.local_time} de ${dose.medication.name}`}
                      onClick={() => { setFailure(null); setPostponingId(dose.id); }}>
                      <Clock3 size={18} aria-hidden="true" /> {dose.status === 'postponed' ? 'Cambiar recordatorio' : 'Posponer'}
                    </Button>
                  )}
                </div>
                {postponingId === dose.id && (
                  <PostponeForm dose={dose} timeZone={day.timezone} onPostponed={(updated) => postponed(dose, updated)} onCancel={() => cancelPostpone(dose.id)} />
                )}
                {hasError && <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-danger">{failure.message}</p>}
              </div>
              <span className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {dose.status_label}</span>
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">{announcement}</p>
      {!canRegister && <p className="text-sm text-muted">Vas a poder registrar estas tomas a partir de su día. Mientras tanto, podés posponerlas.</p>}
    </>
  );
}