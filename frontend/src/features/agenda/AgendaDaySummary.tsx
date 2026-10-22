import type { DayDoses } from '../../types/dose';
import { formatFullDate } from './agendaCalendar';
import { DOSE_STATUS_ORDER, DOSE_STATUS_STYLES } from './doseStatus';

interface AgendaDaySummaryProps {
  selectedDate: string;
  day: DayDoses | null;
  loadError: string | null;
  compact?: boolean;
}

export function AgendaDaySummary({ selectedDate, day, loadError, compact = false }: AgendaDaySummaryProps) {
  const available = day !== null && day.date <= day.available_until;
  const scheduled = day?.doses.filter((dose) => dose.scheduled_at !== null) ?? [];
  const manualCount = day?.doses.filter((dose) => dose.scheduled_at === null).length ?? 0;
  const count = available ? scheduled.length : null;

  return (
    <section id="agenda-day-summary" className={`agenda-card${compact ? ' agenda-week-day-summary' : ''}`} aria-labelledby="agenda-summary-title">
      <div className={compact ? 'agenda-week-summary-heading' : undefined}>
        <div>
          <h2 id="agenda-summary-title" className="text-xl font-semibold">El día en registros</h2>
          <p className="mt-2 text-sm text-muted">
            {compact && 'Día seleccionado · '}<time dateTime={selectedDate}>{formatFullDate(selectedDate)}</time>
          </p>
        </div>
        <p className="mt-3 text-sm text-muted">{count === null
          ? loadError !== null ? 'No pudimos cargar el recuento.' : day !== null ? 'Tomas aún no generadas para esta fecha.' : 'Cargando el recuento…'
          : `${count} ${count === 1 ? 'programada' : 'programadas'}`}</p>
      </div>
      <dl className={compact ? 'agenda-week-metrics' : 'mt-5 space-y-5'}>
        {DOSE_STATUS_ORDER.map((status) => {
          const { label, Icon, className } = DOSE_STATUS_STYLES[status];
          return (
            <div key={status} className={compact ? 'agenda-week-metric' : 'flex items-center justify-between gap-3'}>
              <dt className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {label}</dt>
              <dd className="text-xl font-semibold">
                {!available
                  ? <><span aria-hidden="true">—</span><span className="sr-only">No disponible</span></>
                  : scheduled.filter((dose) => dose.status === status).length}
              </dd>
            </div>
          );
        })}
      </dl>
      {manualCount > 0 && <p className="mt-4 text-sm">Según necesidad: {manualCount} {manualCount === 1 ? 'toma registrada' : 'tomas registradas'}, fuera del recuento programado.</p>}
      <p className="mt-6 text-sm text-muted">Sin registro no significa omitida. Incluye también las tomas futuras del día.</p>
    </section>
  );
}
