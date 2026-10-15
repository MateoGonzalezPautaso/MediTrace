import { Clock3, Package, Plus } from 'lucide-react';

import { Button } from '../../components/ui/Button';
import type { DayDoses } from '../../types/dose';
import { AgendaDaySummary } from './AgendaDaySummary';

interface AgendaWeekSupportProps {
  selectedDate: string;
  day: DayDoses | null;
  loadError: string | null;
}

export function AgendaWeekSupport(props: AgendaWeekSupportProps) {
  return (
    <section className="agenda-week-support" aria-label="Resumen y herramientas de la agenda">
      <AgendaDaySummary {...props} compact />

      <section className="agenda-week-tools" aria-labelledby="agenda-week-tools-title">
        <h2 id="agenda-week-tools-title" className="text-base font-semibold text-muted">Herramientas de la agenda · en desarrollo</h2>
        <div className="agenda-week-tool-grid">
          <section className="agenda-week-tool" aria-labelledby="agenda-week-reminder-title">
            <h3 id="agenda-week-reminder-title"><Clock3 size={20} aria-hidden="true" /> Próximo recordatorio</h3>
            <p>El próximo recordatorio aparecerá acá cuando esta función esté disponible.</p>
            <p>Posponer solo cambia el recordatorio, no tu tratamiento.</p>
          </section>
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
          <p className="mt-1 text-sm text-muted">Historial · en progreso</p>
        </div>
        <p className="text-sm text-muted">Cuando el registro de omisiones esté disponible, vas a poder agregar un motivo opcional. Tu historia conservará lo que informás, no supondrá lo que pasó.</p>
      </section>
      <p className="text-sm text-muted">Posponer y registrar una omisión todavía no están disponibles.</p>
    </section>
  );
}
