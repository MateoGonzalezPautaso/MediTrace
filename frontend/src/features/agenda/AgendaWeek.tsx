import { CalendarDays } from 'lucide-react';

import { Button } from '../../components/ui/Button';
import { formatFullDate, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate } from './agendaCalendar';

interface AgendaWeekProps {
  dates: string[];
  selectedDate: string;
  today: string;
  onOpenDay: (date: string) => void;
}

export function AgendaWeek({ dates, selectedDate, today, onOpenDay }: AgendaWeekProps) {
  return (
    <section aria-labelledby="agenda-week-title" className="agenda-week">
      <div className="agenda-week-heading">
        <div>
          <h2 id="agenda-week-title" className="text-xl font-semibold">Tu semana, día por día</h2>
          <p className="mt-1 text-sm text-muted">Elegí un día para abrir su detalle. Las tomas todavía no están disponibles.</p>
        </div>
        <span className="agenda-week-progress"><CalendarDays size={17} aria-hidden="true" /> En progreso</span>
      </div>
      <div className="agenda-week-grid">
        {dates.map((value) => {
          const date = parseLocalDate(value);
          const isSelected = value === selectedDate;
          const isToday = value === today;
          const inRange = value >= MIN_AGENDA_DATE && value <= MAX_AGENDA_DATE;
          return (
            <section key={value} className="agenda-week-day" data-selected={isSelected} aria-labelledby={`agenda-day-${value}`}>
              <div className="agenda-week-day-heading">
                <h3 id={`agenda-day-${value}`}>
                  <time dateTime={value}>
                    <span className="sr-only">{formatFullDate(value)}</span>
                    <span aria-hidden="true">
                      <span className="agenda-week-day-name">{new Intl.DateTimeFormat('es-AR', { weekday: 'long' }).format(date)}</span>
                      <span className="agenda-week-day-number">{date.getDate()} <small>{new Intl.DateTimeFormat('es-AR', { month: 'short' }).format(date)}</small></span>
                    </span>
                  </time>
                </h3>
                <div className="agenda-week-day-markers">
                  {isToday && <span className="agenda-week-today">Hoy</span>}
                  {isSelected && <span className="agenda-week-selected">Seleccionado</span>}
                </div>
              </div>
              <p className="agenda-week-unavailable">{inRange ? 'Tomas no disponibles' : 'Fuera del intervalo de fechas'}</p>
              <Button appearance="brand" variant="secondary" className="mt-auto w-full px-2 py-2 text-sm"
                disabled={!inRange} aria-label={`Ver día: ${formatFullDate(value)}`} onClick={() => onOpenDay(value)}>
                Ver día
              </Button>
            </section>
          );
        })}
      </div>
    </section>
  );
}
