import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { AuthContext } from '../../context/AuthContext';
import { clampAgendaDate, dateInSelectedWeek, formatFullDate, formatWeekRange, getMonthWeeks, getWeekDates, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate, shiftDate, shiftMonth } from './agendaCalendar';
import type { DoseHistoryPeriod } from '../../types/dose';
import type { AgendaView } from './useAgendaView';

type AgendaCalendarDialogProps = {
  selectedDate: string;
  today: string;
  maxDate?: string;
  onDismiss: () => void;
} & ({
  view: AgendaView;
  onSelect: (value: string) => void;
} | {
  view: 'range';
  selectedRange: DoseHistoryPeriod;
  onRangeSelect: (value: DoseHistoryPeriod) => void;
});

const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MONTHS = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(new Date(2026, index, 1)));

export function AgendaCalendarDialog(props: AgendaCalendarDialogProps) {
  const { selectedDate, today, view, onDismiss } = props;
  const maxDate = clampAgendaDate(props.maxDate ?? MAX_AGENDA_DATE);
  const clampDate = (value: string) => value > maxDate ? maxDate : clampAgendaDate(value);
  const rangeMode = view === 'range';
  const [rangeStart, setRangeStart] = useState(props.view === 'range' ? props.selectedRange.start_date : selectedDate);
  const [rangeEnd, setRangeEnd] = useState<string | null>(props.view === 'range' ? props.selectedRange.end_date : null);
  const [cursor, setCursor] = useState(clampDate(selectedDate));
  const [displayDate, setDisplayDate] = useState(clampDate(selectedDate));
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusCalendar = useRef(false);
  const weekMode = view === 'week';
  const weeks = getMonthWeeks(displayDate);
  const month = displayDate.slice(0, 7);
  const year = parseLocalDate(displayDate).getFullYear();
  const selectedWeek = getWeekDates(selectedDate)[0];
  const cursorWeek = getWeekDates(cursor)[0];
  const monthLabel = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(parseLocalDate(displayDate));
  // Doses exist from the account's start: the year list goes from that year to the next one,
  // and always includes the year on screen (the arrows still reach any month). Without a
  // known account the list keeps every supported year.
  const signupYear = Number(useContext(AuthContext)?.user?.created_at?.slice(0, 4) ?? NaN);
  const todayYear = parseLocalDate(today).getFullYear();
  const maxYear = parseLocalDate(maxDate).getFullYear();
  const knownStart = Number.isInteger(signupYear);
  const firstYear = Math.min(knownStart ? signupYear : Number(MIN_AGENDA_DATE.slice(0, 4)), todayYear, year);
  const lastYear = Math.max(knownStart ? Math.min(todayYear + 1, maxYear) : maxYear, year);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    dialog?.querySelector<HTMLButtonElement>('[data-calendar-focus="true"]')?.focus();
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    if (focusCalendar.current) {
      focusCalendar.current = false;
      dialogRef.current?.querySelector<HTMLButtonElement>('[data-calendar-focus="true"]')?.focus();
    }
  }, [cursor]);

  function dismiss() {
    dialogRef.current?.close();
    onDismiss();
  }

  function choose(value: string) {
    if (props.view === 'range') {
      setCursor(value);
      if (rangeEnd !== null) { setRangeStart(value); setRangeEnd(null); }
      else { setRangeStart(value < rangeStart ? value : rangeStart); setRangeEnd(value < rangeStart ? rangeStart : value); }
      return;
    }
    dialogRef.current?.close();
    props.onSelect(weekMode ? dateInSelectedWeek(value, selectedDate) : value);
    onDismiss();
  }

  function moveCursor(value: string, keepMonth = false) {
    const next = clampDate(value);
    if (!keepMonth) setDisplayDate(next);
    focusCalendar.current = next !== cursor;
    setCursor(next);
    if (next === cursor) dialogRef.current?.querySelector<HTMLButtonElement>('[data-calendar-focus="true"]')?.focus();
  }

  function browseMonth(value: string) {
    focusCalendar.current = false;
    setDisplayDate(clampDate(value));
    setCursor(clampDate(value));
  }

  function handleCalendarKey(event: KeyboardEvent<HTMLButtonElement>, value: string) {
    let next: string;
    if (event.key === 'ArrowUp') next = shiftDate(value, -7);
    else if (event.key === 'ArrowDown') next = shiftDate(value, 7);
    else if (event.key === 'ArrowLeft') next = shiftDate(value, weekMode ? -7 : -1);
    else if (event.key === 'ArrowRight') next = shiftDate(value, weekMode ? 7 : 1);
    else if (event.key === 'PageUp') next = shiftMonth(weekMode ? displayDate : value, event.shiftKey ? -12 : -1);
    else if (event.key === 'PageDown') next = shiftMonth(weekMode ? displayDate : value, event.shiftKey ? 12 : 1);
    else if (event.key === 'Home') next = weekMode ? weeks[0][0] : getWeekDates(value)[0];
    else if (event.key === 'End') next = weekMode ? weeks[weeks.length - 1][0] : getWeekDates(value)[6];
    else return;
    event.preventDefault();
    moveCursor(next, weekMode && (event.key === 'Home' || event.key === 'End'));
  }

  return (
    <dialog ref={dialogRef} className="agenda-calendar-dialog" aria-labelledby="agenda-calendar-title" aria-describedby="agenda-calendar-help"
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('button:not(:disabled), select'))
          .filter((element) => element.tabIndex >= 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
      }}>
      <div className="agenda-calendar-heading">
        <h2 id="agenda-calendar-title" className="text-xl font-semibold">{rangeMode ? 'Elegir período' : weekMode ? 'Elegir semana' : 'Elegir día'}</h2>
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Cerrar calendario" onClick={dismiss}><X size={20} aria-hidden="true" /></Button>
      </div>
      <p id="agenda-calendar-help" className="mt-3 text-sm text-muted">{rangeMode ? 'Elegí el inicio y después el fin en este calendario. Solo días cerrados, hasta ayer.' : weekMode ? 'Elegí una fila de lunes a domingo. Se conserva el mismo día de la semana para el resumen.' : 'Elegí el día que querés consultar.'}</p>

      {rangeMode ? <div className="history-calendar-selection" role="status" aria-atomic="true">
        <p><span>Desde · inicio</span><strong>{formatFullDate(rangeStart)}</strong></p>
        <p><span>Hasta · fin</span><strong>{rangeEnd === null ? 'Elegí la fecha de fin' : formatFullDate(rangeEnd)}</strong></p>
      </div> : null}
      <div className="agenda-calendar-month-controls">
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Mes anterior" disabled={month <= MIN_AGENDA_DATE.slice(0, 7)} onClick={() => browseMonth(shiftMonth(displayDate, -1))}><ChevronLeft size={18} aria-hidden="true" /></Button>
        <div className="agenda-calendar-field"><label htmlFor="agenda-calendar-month-select">Mes</label><select id="agenda-calendar-month-select" value={parseLocalDate(displayDate).getMonth()} onChange={(event) => browseMonth(shiftMonth(displayDate, Number(event.target.value) - parseLocalDate(displayDate).getMonth()))}>
          {MONTHS.map((label, index) => <option key={label} value={index} disabled={`${year}-${String(index + 1).padStart(2, '0')}` > maxDate.slice(0, 7)}>{label}</option>)}
        </select></div>
        <div className="agenda-calendar-field"><label htmlFor="agenda-calendar-year-select">Año</label><select id="agenda-calendar-year-select" value={year} onChange={(event) => browseMonth(shiftMonth(displayDate, (Number(event.target.value) - year) * 12))}>
          {years.map((value) => <option key={value} value={value}>{value}</option>)}
        </select></div>
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Mes siguiente" disabled={month >= maxDate.slice(0, 7)} onClick={() => browseMonth(shiftMonth(displayDate, 1))}><ChevronRight size={18} aria-hidden="true" /></Button>
      </div>
      <p className="sr-only" id="agenda-calendar-month" aria-live="polite" aria-atomic="true">{monthLabel}</p>

      {weekMode ? (
        <div className="agenda-calendar-weeks" role="group" aria-labelledby="agenda-calendar-month">
          <div className="agenda-calendar-weekdays" aria-hidden="true">{WEEKDAYS.map((name) => <span key={name}>{name.slice(0, 2)}</span>)}</div>
          {weeks.map((dates) => (
            <button key={dates[0]} type="button" className="agenda-calendar-week" aria-label={`Elegir semana: ${formatWeekRange(dates)}`}
              aria-pressed={selectedWeek === dates[0]} data-calendar-focus={cursorWeek === dates[0]}
              onKeyDown={(event) => handleCalendarKey(event, dates[0])} onClick={() => choose(dates[0])}>
              {dates.map((value) => <span key={value} aria-hidden="true" data-outside={value.slice(0, 7) !== month} data-today={value === today}>{parseLocalDate(value).getDate()}</span>)}
            </button>
          ))}
        </div>
      ) : (
        <table className="agenda-calendar-days" role="grid" aria-multiselectable={rangeMode || undefined} aria-labelledby="agenda-calendar-month">
          <thead><tr>{WEEKDAYS.map((name) => <th key={name} scope="col" abbr={name}>{name.slice(0, 2)}</th>)}</tr></thead>
          <tbody>{weeks.map((dates) => (
            <tr key={dates[0]}>{dates.map((value) => (
              <td key={value} aria-selected={rangeMode ? value >= rangeStart && value <= (rangeEnd ?? rangeStart) : value === selectedDate}>
                <button type="button" aria-label={formatFullDate(value) + (rangeMode && value === rangeStart ? ', inicio del período' : '') + (rangeMode && value === rangeEnd ? ', fin del período' : '')} aria-current={value === today ? 'date' : undefined}
                  className="agenda-calendar-day" data-selected={rangeMode ? value === rangeStart || value === rangeEnd : value === selectedDate}
                  data-range={rangeMode && rangeEnd !== null && value >= rangeStart && value <= rangeEnd}
                  data-endpoint={rangeMode && (value === rangeStart || value === rangeEnd)} data-outside={value.slice(0, 7) !== month}
                  data-calendar-focus={value === cursor} tabIndex={value === cursor ? 0 : -1}
                  disabled={value < MIN_AGENDA_DATE || value > maxDate}
                  onKeyDown={(event) => handleCalendarKey(event, value)} onClick={() => choose(value)}>
                  {parseLocalDate(value).getDate()}
                </button>
              </td>
            ))}</tr>
          ))}</tbody>
        </table>
      )}
      <p className="mt-3 text-sm text-muted">{weekMode ? 'Flechas: otra semana.' : 'Flechas: otro día.'} RePág/AvPág: otro mes.</p>
      <div className="agenda-calendar-actions"><Button appearance="brand" variant="secondary" onClick={dismiss}>Cancelar</Button>
        {props.view === 'range' ? <Button appearance="brand" disabled={rangeEnd === null || rangeEnd > maxDate} onClick={() => {
          if (rangeEnd === null || rangeEnd > maxDate) return;
          props.onRangeSelect({ start_date: rangeStart, end_date: rangeEnd });
          dismiss();
        }}>Aplicar período</Button> : null}
      </div>
    </dialog>
  );
}
