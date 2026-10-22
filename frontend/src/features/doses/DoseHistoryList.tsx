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

interface HistoryMoment {
  time: string;
  doses: Dose[];
}

function DoseDetails({ dose, timeZone }: { dose: Dose; timeZone: string }) {
  return <div>
    {dose.status === 'not_registered' ? <p>Todavía no registraste qué ocurrió.</p> :
      <p>{dose.registered_at === null ? 'Fecha de registro no disponible.' : <>Registrada el <time dateTime={dose.registered_at}>{historyTimestamp(dose.registered_at, timeZone)}</time>.</>}</p>}
    {dose.status === 'postponed' ? <p>{dose.remind_at === null ? 'Nuevo recordatorio no disponible.' : <>Nuevo recordatorio: <time dateTime={dose.remind_at}>{historyTimestamp(dose.remind_at, timeZone)}</time>.</>}</p> : null}
    {dose.status === 'skipped' ? <>
      <p>{dose.skip_reason_label === null ? 'Sin motivo registrado.' : `Motivo: ${dose.skip_reason_label}.`}</p>
      {dose.skip_reason === 'other' && dose.skip_note !== null ? <p className="history-note">{dose.skip_note}</p> : null}
    </> : null}
  </div>;
}

export function DoseHistoryList({ doses, timeZone }: DoseHistoryListProps) {
  const days = new Map<string, Map<string, HistoryMoment>>();
  for (const dose of doses) {
    const date = historyDate(doseInstant(dose), timeZone);
    const time = formatTimeInZone(doseInstant(dose), timeZone);
    let moments = days.get(date);
    if (!moments) { moments = new Map(); days.set(date, moments); }
    const moment = moments.get(time);
    if (moment) moment.doses.push(dose);
    else moments.set(time, { time, doses: [dose] });
  }

  return <div className="history-days">
    {[...days].map(([date, moments]) => <section key={date} aria-labelledby={`history-day-${date}`} className="history-day">
      <h3 id={`history-day-${date}`} className="history-day-heading"><time dateTime={date} className="agenda-date-label">{formatFullDate(date)}</time></h3>
      <ol className="history-timeline" aria-label={`Horarios del ${formatFullDate(date)}`} role="list">
        {[...moments.values()].map((moment) => {
          const headingId = `history-moment-${date}-${moment.time.replace(':', '')}`;
          return <li key={moment.time} className="history-moment" aria-labelledby={headingId}>
            <h4 id={headingId} className="history-moment-heading">
              <time dateTime={doseInstant(moment.doses[0])}>{moment.time}</time>{' '}
              <span>{moment.doses.length} {moment.doses.length === 1 ? 'toma' : 'tomas'}{moment.doses.every((dose) => dose.scheduled_at !== null) ? (moment.doses.length === 1 ? ' programada' : ' programadas') : ''}</span>
            </h4>
            <span className="history-moment-marker" aria-hidden="true" />
            <ul className="history-moment-doses" aria-label={`Tomas de las ${moment.time}`} role="list">
              {moment.doses.map((dose) => {
                const { Icon, label, className } = DOSE_STATUS_STYLES[dose.status];
                return <li key={dose.id}>
                  <article className="history-dose" aria-labelledby={`history-dose-${dose.id}`}>
                    <div className="history-dose-heading">
                      <div className="min-w-0">
                        <h5 id={`history-dose-${dose.id}`} tabIndex={-1} className="font-semibold">{dose.medication.name}</h5>
                        <p className="mt-1 text-sm text-muted">{dose.medication.presentation}</p>
                      </div>
                      <span className={`agenda-status ${className}`}><Icon size={16} aria-hidden="true" />{label}</span>
                    </div>
                    <p className="text-sm text-muted">Cantidad: {formatQuantity(dose.quantity)}</p>
                    {dose.scheduled_at === null ? <p className="text-sm font-semibold">Según necesidad · Sin horario programado</p> : null}
                    <div className="history-dose-detail text-sm text-muted"><DoseDetails dose={dose} timeZone={timeZone} /></div>
                  </article>
                </li>;
              })}
            </ul>
          </li>;
        })}
      </ol>
    </section>)}
  </div>;
}
