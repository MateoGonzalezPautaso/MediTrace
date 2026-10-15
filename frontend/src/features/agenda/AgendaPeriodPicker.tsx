import { ChevronDown } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { AgendaCalendarDialog } from './AgendaCalendarDialog';
import { formatFullDate, formatWeekRange, getWeekDates, parseLocalDate } from './agendaCalendar';
import type { AgendaView } from './useAgendaView';

interface AgendaPeriodPickerProps {
  selectedDate: string;
  today: string;
  view: AgendaView;
  onSelect: (value: string) => void;
}

export function AgendaPeriodPicker({ selectedDate, today, view, onSelect }: AgendaPeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const weekMode = view === 'week';
  const label = weekMode ? formatWeekRange(getWeekDates(selectedDate)) : new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }).format(parseLocalDate(selectedDate));

  return (
    <>
      <Button asChild appearance="brand" variant="secondary" className="agenda-period-trigger px-3">
        <button ref={triggerRef} type="button" aria-label={weekMode ? `Cambiar semana: ${label}` : `Cambiar día: ${formatFullDate(selectedDate)}`}
          aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          {label}<ChevronDown size={16} aria-hidden="true" />
        </button>
      </Button>
      {open && <AgendaCalendarDialog selectedDate={selectedDate} today={today} view={view} onSelect={onSelect}
        onDismiss={() => { setOpen(false); triggerRef.current?.focus(); }} />}
    </>
  );
}
