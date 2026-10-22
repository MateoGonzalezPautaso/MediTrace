import { useRef } from 'react';
import type { RefObject } from 'react';
import { ArrowRight } from 'lucide-react';

import { Button } from '../../components/ui/Button';
import { useDayDoses } from '../../hooks/useDayDoses';
import type { DayDoses, Dose } from '../../types/dose';
import { doseInstant } from '../../utils/dose';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { formatFullDate, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate } from './agendaCalendar';

const DOSE_PREVIEW_LIMIT = 2;

interface DayDoseState {
  day: DayDoses | null;
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
}

interface AgendaWeekProps {
  dates: string[];
  selectedDate: string;
  today: string;
  selectedDay: DayDoseState;
  onSelectDay: (date: string) => void;
  onOpenDay: (date: string) => void;
}

interface WeekDayDosesProps extends DayDoseState {
  date: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

function WeekDoseItems({ doses }: { doses: Dose[] }) {
  return (
    <ol className="agenda-week-dose-items">
      {doses.map((dose) => (
        <li key={dose.id} className="agenda-week-dose">
          <time dateTime={doseInstant(dose)} className="agenda-week-dose-time">{dose.local_time}</time>
          <p className="agenda-week-dose-name" title={dose.medication.name}>{dose.medication.name}</p>
        </li>
      ))}
    </ol>
  );
}

function WeekDayDoses({ date, day, isLoading, loadError, reload, headingRef }: WeekDayDosesProps) {
  if (loadError !== null) {
    return (
      <div className="agenda-week-day-content agenda-week-day-error">
        <p className="text-sm font-semibold text-danger">No pudimos cargar las tomas.</p>
        <p className="mt-2 text-sm text-muted">{loadError}</p>
        <Button appearance="brand" variant="secondary" className="mt-3 w-full px-2 text-sm"
          aria-label={`Reintentar las tomas del ${formatFullDate(date)}`}
          onClick={() => { headingRef.current?.focus(); reload(); }}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (isLoading || day === null) {
    return <p className="agenda-week-day-content text-sm text-muted" role="status">Cargando tomas…</p>;
  }
  if (day.date > day.available_until) {
    return (
      <div className="agenda-week-day-content text-sm text-muted">
        <p className="font-semibold text-ink">Tomas aún no generadas</p>
        <p className="mt-2">Disponibles hasta el {formatFullDate(day.available_until)}.</p>
      </div>
    );
  }
  if (day.doses.length === 0) {
    return <p className="agenda-week-day-content text-sm text-muted">Sin tomas programadas.</p>;
  }
  const remainingCount = day.doses.length - DOSE_PREVIEW_LIMIT;
  return (
    <div className="agenda-week-day-content">
      <p className="agenda-week-dose-count">{day.doses.length} {day.doses.length === 1 ? 'toma' : 'tomas'}</p>
      {!isSameTimeZone(day.timezone, browserTimeZone() ?? day.timezone) && <p className="mt-2 text-sm text-muted">Horarios de tu cuenta: {day.timezone}.</p>}
      <WeekDoseItems doses={day.doses.slice(0, DOSE_PREVIEW_LIMIT)} />
      {remainingCount > 0 && (
        <p className="agenda-week-more">Y {remainingCount} {remainingCount === 1 ? 'toma más' : 'tomas más'}</p>
      )}
    </div>
  );
}

function LoadedWeekDay({ date, headingRef }: Pick<WeekDayDosesProps, 'date' | 'headingRef'>) {
  const state = useDayDoses(date);
  return <WeekDayDoses {...state} date={date} headingRef={headingRef} />;
}

function WeekDay({ value, selectedDate, today, selectedDay, onSelectDay, onOpenDay }: Omit<AgendaWeekProps, 'dates'> & { value: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const date = parseLocalDate(value);
  const isSelected = value === selectedDate;
  const isToday = value === today;
  const inRange = value >= MIN_AGENDA_DATE && value <= MAX_AGENDA_DATE;
  return (
    <section className="agenda-week-day" data-selected={isSelected} aria-labelledby={`agenda-day-${value}`}>
      <button type="button" className="agenda-week-select" aria-label={`Seleccionar día: ${formatFullDate(value)}`}
        aria-pressed={isSelected} aria-controls="agenda-day-summary" disabled={!inRange} onClick={() => onSelectDay(value)} />
      <div className="agenda-week-day-heading">
        <h3 id={`agenda-day-${value}`} ref={headingRef} tabIndex={-1} className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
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
      {inRange
        ? isSelected
          ? <WeekDayDoses {...selectedDay} date={value} headingRef={headingRef} />
          : <LoadedWeekDay date={value} headingRef={headingRef} />
        : <p className="agenda-week-day-content text-sm text-muted">Fuera del intervalo de fechas</p>}
      <button type="button" className="agenda-week-open-day"
        disabled={!inRange} aria-label={`Ver día: ${formatFullDate(value)}`} onClick={() => onOpenDay(value)}>
        Ver día <ArrowRight size={16} aria-hidden="true" />
      </button>
    </section>
  );
}

export function AgendaWeek({ dates, ...props }: AgendaWeekProps) {
  return (
    <section aria-labelledby="agenda-week-title" className="agenda-week">
      <h2 id="agenda-week-title" className="agenda-week-heading text-base font-semibold text-muted">Primeras tomas de cada día</h2>
      <div className="agenda-week-grid">
        {dates.map((value) => <WeekDay key={value} value={value} {...props} />)}
      </div>
      <p className="mt-4 text-sm text-muted">Seleccioná un día para actualizar sus registros abajo. «Ver día» abre todas sus tomas.</p>
    </section>
  );
}
