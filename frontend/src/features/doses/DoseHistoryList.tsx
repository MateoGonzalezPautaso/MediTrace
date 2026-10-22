import type { Dose } from '../../types/dose';
import { doseInstant } from '../../utils/dose';
import { formatQuantity } from '../../utils/treatment';
import { formatTimeInZone } from '../../utils/zonedTime';
import { formatFullDate } from '../agenda/agendaCalendar';
import { DOSE_STATUS_STYLES } from '../agenda/doseStatus';
import { historyDate, historyTimestamp } from './historyDates';

interface DoseHistoryListProps {
  doses: Dose[];
  timeZone: string;
}

function DoseDetails({ dose, timeZone }: { dose: Dose; timeZone: string }) {
  if (dose.status === 'not_registered') return <p>Todavía no registraste qué ocurrió.</p>;
  if (dose.status === 'taken') return <p>{dose.registered_at === null ? 'Fecha de registro no disponible.' : <>Registrada el <time dateTime={dose.registered_at}>{historyTimestamp(dose.registered_at, timeZone)}</time>.</>}</p>;
  if (dose.status === 'postponed') return <p>{dose.remind_at === null ? 'Nuevo recordatorio no disponible.' : <>Nuevo recordatorio: <time dateTime={dose.remind_at}>{historyTimestamp(dose.remind_at, timeZone)}</time>.</>}</p>;
  return (
    <div>
      <p>{dose.skip_reason_label === null ? 'Sin motivo registrado.' : `Motivo: ${dose.skip_reason_label}.`}</p>
      {dose.skip_reason === 'other' && dose.skip_note !== null ? <p className="history-note">{dose.skip_note}</p> : null}
    </div>
  );
}

export function DoseHistoryList({ doses, timeZone }: DoseHistoryListProps) {
  const groups = new Map<string, Dose[]>();
  for (const dose of doses) {
    const date = historyDate(doseInstant(dose), timeZone);
    const group = groups.get(date);
    if (group) group.push(dose);
    else groups.set(date, [dose]);
  }

  return (
    <div className="history-days">
      {[...groups].map(([date, items]) => (
        <section key={date} aria-labelledby={`history-day-${date}`} className="history-day">
          <h3 id={`history-day-${date}`} className="history-day-heading agenda-date-label"><time dateTime={date}>{formatFullDate(date)}</time></h3>
          <ul className="history-dose-list">
            {items.map((dose) => {
              const { Icon, label, className } = DOSE_STATUS_STYLES[dose.status];
              return (
                <li key={dose.id} className="history-dose">
                  <time className="history-dose-time" dateTime={doseInstant(dose)}>{formatTimeInZone(doseInstant(dose), timeZone)}</time>
                  <div className="history-dose-medication">
                    <h4 className="font-semibold">{dose.medication.name}</h4>
                    <p className="text-sm text-muted">{dose.medication.presentation}</p>
                    <p className="mt-1 text-sm text-muted">Cantidad: {formatQuantity(dose.quantity)}</p>
                    {dose.scheduled_at === null && <p className="mt-1 text-sm font-semibold">Según necesidad · Sin horario programado</p>}
                  </div>
                  <div className="history-dose-detail">
                    <span className={`agenda-status ${className}`}><Icon size={16} aria-hidden="true" />{label}</span>
                    <div className="mt-2 text-sm text-muted"><DoseDetails dose={dose} timeZone={timeZone} /></div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
