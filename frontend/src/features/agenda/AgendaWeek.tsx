import { useRef } from 'react';
import type { RefObject } from 'react';

import { Button } from '../../components/ui/Button';
import { useDayDoses } from '../../hooks/useDayDoses';
import type { DayDoses, Dose } from '../../types/dose';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { formatQuantity } from '../../utils/treatment';
import { formatFullDate, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate } from './agendaCalendar';
import { DOSE_STATUS_STYLES } from './doseStatus';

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
  onOpenDay: (date: string) => void;
}

interface WeekDayDosesProps extends DayDoseState {
  date: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

function WeekDoseItems({ doses }: { doses: Dose[] }) {
  return (
    <ol className="agenda-week-dose-items">
      {doses.map((dose) => {
        const { Icon, className } = DOSE_STATUS_STYLES[dose.status];
        return (
          <li key={dose.id} className="agenda-week-dose">
            <time dateTime={dose.scheduled_at} className="agenda-week-dose-time">{dose.local_time}</time>
            <p className="agenda-week-dose-name">{dose.medication.name}</p>
            <p className="mt-1 text-sm text-muted">{dose.medication.presentation}</p>
            <p className="mt-1 text-sm text-muted">Cantidad: {formatQuantity(dose.quantity)}</p>
            {dose.medication.deleted_at != null && <p className="mt-1 text-sm text-muted">Medicamento eliminado de tu lista.</p>}
            <span className={`agenda-status mt-2 ${className}`}><Icon size={16} aria-hidden="true" /> {dose.status_label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function WeekDayDoses({ date, day, isLoading, loadError, reload, headingRef }: WeekDayDosesProps) {
  if (loadError !== null) {
    return (
      <div className="agenda-week-day-content">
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
  const treatments = new Set(day.doses.map((dose) => dose.treatment_id)).size;
  const remaining = day.doses.slice(3);
  return (
    <div className="agenda-week-day-content">
      <p className="agenda-week-dose-count">{day.doses.length} {day.doses.length === 1 ? 'toma' : 'tomas'} · {treatments} {treatments === 1 ? 'tratamiento' : 'tratamientos'}</p>
      {!isSameTimeZone(day.timezone, browserTimeZone() ?? day.timezone) && <p className="mt-2 text-sm text-muted">Horarios de tu cuenta: {day.timezone}.</p>}
      <WeekDoseItems doses={day.doses.slice(0, 3)} />
      {remaining.length > 0 && (
        <details className="agenda-week-more">
          <summary>Ver {remaining.length} {remaining.length === 1 ? 'toma más' : 'tomas más'}<span className="sr-only"> del {formatFullDate(day.date)}</span></summary>
          <WeekDoseItems doses={remaining} />
        </details>
      )}
    </div>
  );
}

function LoadedWeekDay({ date, headingRef }: Pick<WeekDayDosesProps, 'date' | 'headingRef'>) {
  const state = useDayDoses(date);
  return <WeekDayDoses {...state} date={date} headingRef={headingRef} />;
}

function WeekDay({ value, selectedDate, today, selectedDay, onOpenDay }: Omit<AgendaWeekProps, 'dates'> & { value: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const date = parseLocalDate(value);
  const isSelected = value === selectedDate;
  const isToday = value === today;
  const inRange = value >= MIN_AGENDA_DATE && value <= MAX_AGENDA_DATE;
  return (
    <section className="agenda-week-day" data-selected={isSelected} aria-labelledby={`agenda-day-${value}`}>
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
      <Button appearance="brand" variant="secondary" className="mt-auto w-full px-2 py-2 text-sm"
        disabled={!inRange} aria-label={`Ver día: ${formatFullDate(value)}`} onClick={() => onOpenDay(value)}>
        Ver día
      </Button>
    </section>
  );
}

export function AgendaWeek({ dates, ...props }: AgendaWeekProps) {
  return (
    <section aria-labelledby="agenda-week-title" className="agenda-week">
      <div className="agenda-week-heading">
        <div>
          <h2 id="agenda-week-title" className="text-xl font-semibold">Tu semana, día por día</h2>
          <p className="mt-1 text-sm text-muted">Horarios, medicamentos y registros. Abrí un día para registrar sus tomas.</p>
          <p className="mt-2 text-sm text-muted">Sin registro no significa omitida.</p>
        </div>
      </div>
      <div className="agenda-week-grid">
        {dates.map((value) => <WeekDay key={value} value={value} {...props} />)}
      </div>
    </section>
  );
}
