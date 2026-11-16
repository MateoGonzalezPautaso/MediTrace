import { Package } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import type { useNextReminder } from '../../hooks/useNextReminder';
import type { DayDoses, Dose } from '../../types/dose';
import { browserTimeZone } from '../../utils/timeZone';
import { StockStatusText } from '../stock/StockStatusText';
import { AsNeededSection } from './AsNeededSection';
import { AgendaDaySummary } from './AgendaDaySummary';
import { AgendaNextReminder } from './AgendaNextReminder';

interface AgendaWeekSupportProps {
  /** Hoy en el calendario de la cuenta. */
  today: string;
  selectedDate: string;
  day: DayDoses | null;
  loadError: string | null;
  nextReminder: ReturnType<typeof useNextReminder>;
  onAsNeededRegistered: (dose: Dose) => void;
}

export function AgendaWeekSupport({ today, nextReminder, onAsNeededRegistered, ...props }: AgendaWeekSupportProps) {
  return (
    <section className="agenda-week-support" aria-label="Resumen y herramientas de la agenda">
      <AgendaDaySummary {...props} compact />

      <section className="agenda-week-tools" aria-labelledby="agenda-week-tools-title">
        <h2 id="agenda-week-tools-title" className="text-base font-semibold text-muted">Herramientas de la agenda</h2>
        <div className="agenda-week-tool-grid">
          <AgendaNextReminder compact today={today} next={nextReminder.next} isLoading={nextReminder.isLoading} error={nextReminder.error} onRetry={nextReminder.reload} />
          <section className="agenda-week-tool" aria-labelledby="agenda-week-stock-title">
            <h3 id="agenda-week-stock-title"><Package size={20} aria-hidden="true" /> Stock y reposición</h3>
            <StockStatusText className="agenda-week-stock-status" />
            <p id="agenda-week-stock-help">La cantidad disponible se descuenta al registrar cada toma realizada. Si definís un umbral, te avisamos cuando queden pocas tomas.</p>
            <Button asChild appearance="brand" variant="secondary"><Link to="/stock" aria-describedby="agenda-week-stock-help">Ver stock y reposición</Link></Button>
          </section>
          <AsNeededSection ready={props.day !== null} timeZone={props.day?.timezone ?? browserTimeZone() ?? 'UTC'} onRegistered={onAsNeededRegistered} />
        </div>
      </section>

      <section className="agenda-week-guidance" aria-labelledby="agenda-week-choice-title">
        <div>
          <h2 id="agenda-week-choice-title" className="text-base font-semibold">Vos decidís</h2>
          <Link to="/historial" className="history-text-link mt-1">Consultar historial de tomas</Link>
        </div>
        <p className="text-sm text-muted">Al registrar una omisión podés agregar un motivo, si querés. Tu historia conserva lo que informás y no supone lo que pasó.</p>
      </section>
    </section>
  );
}
