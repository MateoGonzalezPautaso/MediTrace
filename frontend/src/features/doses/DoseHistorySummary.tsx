import type { CSSProperties } from 'react';

import type { DoseHistorySummary as HistorySummary, DoseStatus } from '../../types/dose';
import { DOSE_STATUS_STYLES } from '../agenda/doseStatus';

const STATES: { status: DoseStatus; label: string }[] = [
  { status: 'taken', label: 'Realizadas' },
  { status: 'skipped', label: 'Omitidas' },
  { status: 'postponed', label: 'Pospuestas' },
  { status: 'not_registered', label: 'No registradas' },
];

const countFormatter = new Intl.NumberFormat('es-AR');
const axisFormatter = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });

function chartScale(maximum: number) {
  const targetStep = Math.max(1, maximum / 4);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const multiplier = [1, 2, 5, 10].find((value) => value * magnitude >= targetStep) ?? 10;
  const step = magnitude * multiplier;
  const intervals = Math.max(1, Math.ceil(maximum / step));
  return { maximum: intervals * step, ticks: Array.from({ length: intervals + 1 }, (_, index) => index * step) };
}

export function DoseHistorySummary({ summary }: { summary: HistorySummary }) {
  const largestCount = Math.max(...STATES.map(({ status }) => summary.counts[status]));
  const scale = chartScale(largestCount);
  const chartStyle: CSSProperties & { '--history-chart-value-width': string } = {
    '--history-chart-value-width': `${Math.max(2, countFormatter.format(largestCount).length + 1)}ch`,
  };

  return <section className="history-summary" aria-labelledby="history-summary-title">
    <div className="history-summary-heading">
      <h2 id="history-summary-title" className="text-lg font-semibold">Resumen del período</h2>
      <p className="text-sm text-muted"><strong className="text-2xl text-ink">{countFormatter.format(summary.total)}</strong> {summary.total === 1 ? 'toma guardada' : 'tomas guardadas'}</p>
    </div>
    <figure className="history-chart" style={chartStyle}>
      <div className="history-chart-body">
        <div className="history-chart-grid" aria-hidden="true">
          {scale.ticks.map((tick) => <span key={tick} style={{ left: `${tick / scale.maximum * 100}%` }} />)}
        </div>
        <dl className="history-chart-rows">
          {STATES.map(({ status, label }) => {
            const { Icon } = DOSE_STATUS_STYLES[status];
            return <div key={status} className={`history-chart-row history-state-${status}`}>
              <dt><Icon size={17} aria-hidden="true" />{label}</dt>
              <dd>
                <div className="history-chart-track" aria-hidden="true">
                  <span className="history-chart-bar" style={{ width: `${summary.counts[status] / scale.maximum * 100}%` }} />
                </div>
                <span className="history-chart-value">{countFormatter.format(summary.counts[status])}</span>
              </dd>
            </div>;
          })}
        </dl>
      </div>
      <div className="history-chart-axis" aria-hidden="true">
        <div className="history-chart-ticks">
          {scale.ticks.map((tick) => <span key={tick} style={{ left: `${tick / scale.maximum * 100}%` }}>{axisFormatter.format(tick)}</span>)}
        </div>
      </div>
      <figcaption className="history-chart-caption">Cantidad de tomas por estado</figcaption>
    </figure>
    <p className="mt-4 text-sm text-muted">Cada cantidad corresponde a todo el período, aunque todavía no hayas cargado todas las tomas.</p>
  </section>;
}
