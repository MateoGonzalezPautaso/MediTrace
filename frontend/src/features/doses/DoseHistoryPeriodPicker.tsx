import { CalendarDays, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import type { DoseHistoryPeriod } from '../../types/dose';
import { formatEffectiveDate } from '../../utils/date';
import { AgendaCalendarDialog } from '../agenda/AgendaCalendarDialog';
import { clampAgendaDate, shiftDate } from '../agenda/agendaCalendar';
import { isHistoryPeriod } from './historyDates';

interface DoseHistoryPeriodPickerProps {
  period: DoseHistoryPeriod;
  timeZone: string;
  today: string;
  maxDate: string;
  errorMessageId?: string;
  onConfirm: (period: DoseHistoryPeriod) => void;
}

export function DoseHistoryPeriodPicker({ period, timeZone, today, maxDate, errorMessageId, onConfirm }: DoseHistoryPeriodPickerProps) {
  const [calendarMax, setCalendarMax] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (errorMessageId !== undefined) triggerRef.current?.focus();
  }, [errorMessageId]);
  // The previous month is relative to today (including when yesterday was last month).
  const monthEnd = shiftDate(`${today.slice(0, 7)}-01`, -1);
  const presets = [
    { label: 'Últimos 7 días', value: { start_date: clampAgendaDate(shiftDate(maxDate, -6)), end_date: maxDate } },
    { label: 'Últimos 30 días', value: { start_date: clampAgendaDate(shiftDate(maxDate, -29)), end_date: maxDate } },
    { label: 'Mes anterior', value: { start_date: `${monthEnd.slice(0, 7)}-01`, end_date: monthEnd } },
  ];

  return <>
    <div className="history-period-controls">
      <div className="min-w-0">
        <h2 id="history-period-title" className="agenda-eyebrow text-muted">Período</h2>
        <Button asChild appearance="brand" variant="secondary" className="history-range-trigger mt-2">
          <button ref={triggerRef} type="button" aria-haspopup="dialog" aria-expanded={calendarMax !== null} aria-invalid={errorMessageId !== undefined || undefined}
          aria-describedby={['history-period-help', errorMessageId].filter(Boolean).join(' ')}
          onClick={() => setCalendarMax(maxDate)}>
          <CalendarDays size={19} aria-hidden="true" />
          <span>{formatEffectiveDate(period.start_date)} — {formatEffectiveDate(period.end_date)}</span>
          <ChevronDown size={17} aria-hidden="true" />
          </button>
        </Button>
      </div>
      <div className="history-presets" role="group" aria-label="Períodos rápidos">
        {presets.map(({ label, value }) => <Button key={label} appearance="brand" variant="secondary"
          aria-pressed={period.start_date === value.start_date && period.end_date === value.end_date}
          disabled={!isHistoryPeriod(value, maxDate)} onClick={() => onConfirm(value)}>{label}</Button>)}
      </div>
    </div>
    <p id="history-period-help" className="mt-3 text-sm text-muted">Días cerrados, hasta el {formatEffectiveDate(maxDate)}. Incluye ambos días. Fechas y horarios de tu cuenta: {timeZone}.</p>
    {calendarMax !== null ? <AgendaCalendarDialog view="range" selectedDate={period.end_date} selectedRange={period}
      today={today} maxDate={calendarMax} onRangeSelect={onConfirm}
      onDismiss={() => { setCalendarMax(null); triggerRef.current?.focus(); }} /> : null}
  </>;
}
