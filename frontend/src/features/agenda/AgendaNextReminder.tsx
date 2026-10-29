import { BellOff, BellRing, Clock3 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import type { NextReminder } from '../../types/reminder';
import { formatQuantity } from '../../utils/treatment';
import { formatFullDate, localDateValue, shiftDate } from './agendaCalendar';

interface AgendaNextReminderProps {
  next: NextReminder | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Bloque compacto de la vista Semana; sin él, el panel destacado de la vista Día. */
  compact?: boolean;
  /** Hoy en el calendario de la cuenta (`day.today`); sin él, el del dispositivo. */
  today?: string;
}

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hoy';
  if (date === shiftDate(today, 1)) return 'Mañana';
  const label = formatFullDate(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function channelsText(next: NextReminder): string | null {
  const channels: string[] = [];
  if (next.push_subscriptions > 0) channels.push('notificación del navegador');
  if (next.email_enabled) channels.push('correo');
  return channels.length === 0 ? null : `Te avisamos por ${channels.join(' y por ')}.`;
}

/** «Próximo recordatorio» de la agenda (HU11): la próxima toma sin registrar y por dónde llega el aviso. */
export function AgendaNextReminder({ next, isLoading, error, onRetry, compact = false, today = localDateValue(new Date()) }: AgendaNextReminderProps) {
  const titleId = compact ? 'agenda-week-reminder-title' : 'agenda-reminder-title';
  const dose = next?.dose ?? null;
  const channels = next === null ? null : channelsText(next);

  let content;
  if (error !== null) {
    content = (
      <>
        <p>No pudimos consultar el próximo recordatorio. {error}</p>
        <Button appearance="brand" variant="secondary" className="mt-3" onClick={onRetry}>Reintentar recordatorio</Button>
      </>
    );
  } else if (isLoading || next === null) {
    content = <p role="status">Cargando el próximo recordatorio…</p>;
  } else if (dose === null || next.date === null) {
    content = <p>No hay tomas para recordar en los próximos 7 días. Los recordatorios salen de los horarios de tus tratamientos vigentes y de las tomas que pospongas.</p>;
  } else {
    content = (
      <>
        <p className="agenda-reminder-dose">
          <time dateTime={dose.remind_at}>{dayLabel(next.date, today)} · {dose.remind_time}</time>
        </p>
        <p className="agenda-reminder-medication">{dose.medication_name} · {dose.presentation}</p>
        <p>Cantidad: {formatQuantity(dose.quantity)}</p>
        {dose.postponed && <p>Pospusiste la toma de las {dose.local_time}.</p>}
      </>
    );
  }

  const channelLine = next === null || error !== null ? null : (
    <p className="agenda-reminder-channels">
      {channels !== null ? <BellRing size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
      <span>
        {channels ?? 'Todavía no activaste los avisos. '}
        {channels === null ? <Link to="/privacidad" className="agenda-reminder-link">Activar recordatorios</Link> : null}
      </span>
    </p>
  );

  if (compact) {
    return (
      <section className="agenda-week-tool" aria-labelledby={titleId}>
        <h3 id={titleId}><Clock3 size={20} aria-hidden="true" /> Próximo recordatorio</h3>
        <div className="agenda-week-reminder">{content}</div>
        {channelLine}
        <p>Posponer solo cambia el recordatorio, no tu tratamiento.</p>
      </section>
    );
  }

  return (
    <section className="agenda-reminder" aria-labelledby={titleId}>
      <h2 id={titleId} className="agenda-eyebrow">Próximo recordatorio</h2>
      <div className="mt-3 text-on-brand-muted">{content}</div>
      {channelLine}
      <p className="mt-4 text-sm text-on-brand-muted">El aviso no registra la toma: lo que ocurrió lo registrás vos en la agenda.</p>
      <p className="mt-2 text-sm text-on-brand-muted">Posponer solo cambia el recordatorio, no tu tratamiento ni el registro de la toma.</p>
    </section>
  );
}
