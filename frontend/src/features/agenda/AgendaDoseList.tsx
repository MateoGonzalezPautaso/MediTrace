import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { DayDoses } from '../../types/dose';
import { formatQuantity } from '../../utils/treatment';
import { formatFullDate } from './agendaCalendar';
import { DOSE_STATUS_STYLES } from './doseStatus';

interface AgendaDoseListProps {
  day: DayDoses | null;
  isLoading: boolean;
  loadError: string | null;
  onRetry: () => void;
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

/** Tomas generadas del día (HU08). El registro de cada toma llega con HU12–HU14. */
export function AgendaDoseList({ day, isLoading, loadError, onRetry }: AgendaDoseListProps) {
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
  return (
    <ol className="agenda-dose-items">
      {day.doses.map((dose) => {
        const { Icon, className } = DOSE_STATUS_STYLES[dose.status];
        const deleted = dose.medication.deleted_at != null;
        return (
          <li key={dose.id} className="agenda-dose-item">
            <p className="agenda-dose-time"><time dateTime={dose.scheduled_at}>{dose.local_time}</time></p>
            <div className="agenda-dose-body">
              <h3 className="agenda-dose-name">{dose.medication.name} · {dose.medication.presentation}</h3>
              <p className="mt-1 text-sm text-muted">
                Cantidad: {formatQuantity(dose.quantity)}
                {dose.status === 'not_registered' ? ' · Todavía no registraste qué ocurrió.' : ''}
                {deleted ? ' · Medicamento eliminado de tu lista.' : ''}
              </p>
            </div>
            <span className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {dose.status_label}</span>
          </li>
        );
      })}
    </ol>
  );
}
