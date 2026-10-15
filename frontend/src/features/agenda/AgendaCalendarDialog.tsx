import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { clampAgendaDate, dateInSelectedWeek, formatFullDate, formatWeekRange, getMonthWeeks, getWeekDates, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate, shiftDate, shiftMonth } from './agendaCalendar';
import type { AgendaView } from './useAgendaView';

interface AgendaCalendarDialogProps {
  selectedDate: string;
  today: string;
  view: AgendaView;
  onSelect: (value: string) => void;
  onDismiss: () => void;
}

const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MONTHS = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(new Date(2026, index, 1)));

export function AgendaCalendarDialog({ selectedDate, today, view, onSelect, onDismiss }: AgendaCalendarDialogProps) {
  const [cursor, setCursor] = useState(selectedDate);
  const [displayDate, setDisplayDate] = useState(selectedDate);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusCalendar = useRef(false);
  const weekMode = view === 'week';
  const weeks = getMonthWeeks(displayDate);
  const month = displayDate.slice(0, 7);
  const year = parseLocalDate(displayDate).getFullYear();
  const selectedWeek = getWeekDates(selectedDate)[0];
  const cursorWeek = getWeekDates(cursor)[0];
  const monthLabel = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(parseLocalDate(displayDate));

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
    dialogRef.current?.close();
    onSelect(weekMode ? dateInSelectedWeek(value, selectedDate) : value);
    onDismiss();
  }

  function moveCursor(value: string, keepMonth = false) {
    const next = clampAgendaDate(value);
    if (!keepMonth) setDisplayDate(next);
    focusCalendar.current = next !== cursor;
    setCursor(next);
    if (next === cursor) dialogRef.current?.querySelector<HTMLButtonElement>('[data-calendar-focus="true"]')?.focus();
  }

  function browseMonth(value: string) {
    focusCalendar.current = false;
    setDisplayDate(value);
    setCursor(value);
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
        <h2 id="agenda-calendar-title" className="text-xl font-semibold">{weekMode ? 'Elegir semana' : 'Elegir día'}</h2>
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Cerrar calendario" onClick={dismiss}><X size={20} aria-hidden="true" /></Button>
      </div>
      <p id="agenda-calendar-help" className="mt-3 text-sm text-muted">{weekMode ? 'Elegí una fila de lunes a domingo. Se conserva el mismo día de la semana para el resumen.' : 'Elegí el día que querés consultar.'}</p>

      <div className="agenda-calendar-month-controls">
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Mes anterior" disabled={month <= MIN_AGENDA_DATE.slice(0, 7)} onClick={() => browseMonth(shiftMonth(displayDate, -1))}><ChevronLeft size={18} aria-hidden="true" /></Button>
        <div className="agenda-calendar-field"><label htmlFor="agenda-calendar-month-select">Mes</label><select id="agenda-calendar-month-select" value={parseLocalDate(displayDate).getMonth()} onChange={(event) => browseMonth(shiftMonth(displayDate, Number(event.target.value) - parseLocalDate(displayDate).getMonth()))}>
          {MONTHS.map((label, index) => <option key={label} value={index}>{label}</option>)}
        </select></div>
        <div className="agenda-calendar-field"><label htmlFor="agenda-calendar-year-select">Año</label><select id="agenda-calendar-year-select" value={year} onChange={(event) => browseMonth(shiftMonth(displayDate, (Number(event.target.value) - year) * 12))}>
          {Array.from({ length: 201 }, (_, index) => 1900 + index).map((value) => <option key={value} value={value}>{value}</option>)}
        </select></div>
        <Button appearance="brand" variant="secondary" className="agenda-calendar-icon min-w-11 p-2" aria-label="Mes siguiente" disabled={month >= MAX_AGENDA_DATE.slice(0, 7)} onClick={() => browseMonth(shiftMonth(displayDate, 1))}><ChevronRight size={18} aria-hidden="true" /></Button>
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
        <table className="agenda-calendar-days" role="grid" aria-labelledby="agenda-calendar-month">
          <thead><tr>{WEEKDAYS.map((name) => <th key={name} scope="col" abbr={name}>{name.slice(0, 2)}</th>)}</tr></thead>
          <tbody>{weeks.map((dates) => (
            <tr key={dates[0]}>{dates.map((value) => (
              <td key={value} aria-selected={value === selectedDate}>
                <button type="button" aria-label={formatFullDate(value)} aria-current={value === today ? 'date' : undefined}
                  className="agenda-calendar-day" data-selected={value === selectedDate} data-outside={value.slice(0, 7) !== month}
                  data-calendar-focus={value === cursor} tabIndex={value === cursor ? 0 : -1}
                  disabled={value < MIN_AGENDA_DATE || value > MAX_AGENDA_DATE}
                  onKeyDown={(event) => handleCalendarKey(event, value)} onClick={() => choose(value)}>
                  {parseLocalDate(value).getDate()}
                </button>
              </td>
            ))}</tr>
          ))}</tbody>
        </table>
      )}
      <p className="mt-3 text-sm text-muted">{weekMode ? 'Flechas: otra semana.' : 'Flechas: otro día.'} RePág/AvPág: otro mes.</p>
      <div className="agenda-calendar-actions"><Button appearance="brand" variant="secondary" onClick={dismiss}>Cancelar</Button></div>
    </dialog>
  );
}
