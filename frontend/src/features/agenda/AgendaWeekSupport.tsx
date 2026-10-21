import { Package, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import type { useNextReminder } from '../../hooks/useNextReminder';
import type { DayDoses } from '../../types/dose';
import { AgendaDaySummary } from './AgendaDaySummary';
import { AgendaNextReminder } from './AgendaNextReminder';

interface AgendaWeekSupportProps {
  selectedDate: string;
  day: DayDoses | null;
  loadError: string | null;
  nextReminder: ReturnType<typeof useNextReminder>;
}

export function AgendaWeekSupport({ nextReminder, ...props }: AgendaWeekSupportProps) {
  return (
    <section className="agenda-week-support" aria-label="Resumen y herramientas de la agenda">
      <AgendaDaySummary {...props} compact />

      <section className="agenda-week-tools" aria-labelledby="agenda-week-tools-title">
        <h2 id="agenda-week-tools-title" className="text-base font-semibold text-muted">Herramientas de la agenda · en desarrollo</h2>
        <div className="agenda-week-tool-grid">
          <AgendaNextReminder compact next={nextReminder.next} isLoading={nextReminder.isLoading} error={nextReminder.error} onRetry={nextReminder.reload} />
          <section className="agenda-week-tool" aria-labelledby="agenda-week-stock-title">
            <h3 id="agenda-week-stock-title"><Package size={20} aria-hidden="true" /> Stock y reposición</h3>
            <p id="agenda-week-stock-help">Los avisos de stock y la gestión de reposición todavía no están disponibles.</p>
            <Button appearance="brand" variant="secondary" disabled aria-describedby="agenda-week-stock-help">Gestionar reposición</Button>
          </section>
          <section className="agenda-week-tool" aria-labelledby="agenda-week-as-needed-title">
            <h3 id="agenda-week-as-needed-title"><Plus size={20} aria-hidden="true" /> Según necesidad</h3>
            <p id="agenda-week-as-needed-help">Las tomas sin horario fijo no generan pendientes. Su consulta y registro están en progreso.</p>
            <Button appearance="brand" variant="secondary" disabled aria-describedby="agenda-week-as-needed-help">Registrar toma según necesidad</Button>
          </section>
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
