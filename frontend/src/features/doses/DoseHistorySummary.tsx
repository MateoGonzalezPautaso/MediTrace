import type { DoseHistorySummary as HistorySummary, DoseStatus } from '../../types/dose';
import { DOSE_STATUS_STYLES } from '../agenda/doseStatus';

const STATES: { status: DoseStatus; label: string }[] = [
  { status: 'taken', label: 'Realizadas' },
  { status: 'skipped', label: 'Omitidas' },
  { status: 'postponed', label: 'Pospuestas' },
  { status: 'not_registered', label: 'No registradas' },
];

export function DoseHistorySummary({ summary }: { summary: HistorySummary }) {
  return <section className="history-summary" aria-labelledby="history-summary-title">
    <div className="history-summary-heading">
      <h2 id="history-summary-title" className="text-lg font-semibold">Resumen del período</h2>
      <p className="text-sm text-muted"><strong className="text-2xl text-ink">{summary.total}</strong> {summary.total === 1 ? 'toma guardada' : 'tomas guardadas'}</p>
    </div>
    {summary.total > 0 ? <div className="history-distribution" aria-hidden="true">
      {STATES.map(({ status }) => summary.counts[status] > 0 ? <span key={status} className={`history-segment history-state-${status}`} style={{ flexGrow: summary.counts[status] }} /> : null)}
    </div> : null}
    <dl className="history-counts">
      {STATES.map(({ status, label }) => {
        const { Icon } = DOSE_STATUS_STYLES[status];
        return <div key={status} className={`history-count history-state-${status}`}>
          <dt><Icon size={17} aria-hidden="true" />{label}</dt>
          <dd>{summary.counts[status]}</dd>
        </div>;
      })}
    </dl>
    <p className="mt-4 text-sm text-muted">Cada cantidad corresponde a todo el período, aunque todavía no hayas cargado todas las tomas.</p>
  </section>;
}
