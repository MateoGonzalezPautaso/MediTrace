import { ChevronLeft, ChevronRight, Construction, Package, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { useDayDoses } from '../../hooks/useDayDoses';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { AgendaDaySummary } from './AgendaDaySummary';
import { AgendaDoseList } from './AgendaDoseList';
import { AgendaPeriodPicker } from './AgendaPeriodPicker';
import { AgendaWeek } from './AgendaWeek';
import { AgendaWeekSupport } from './AgendaWeekSupport';
import { clampAgendaDate, formatFullDate, formatWeekRange, getWeekDates, localDateValue, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate, shiftDate } from './agendaCalendar';
import { useAgendaView } from './useAgendaView';
import { formatTimeInZone } from '../../utils/zonedTime';

export function AgendaPage() {
  const today = localDateValue(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const { view, changeView } = useAgendaView();
  const { day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses, replaceDose } = useDayDoses(selectedDate);
  const dayIsAvailable = day !== null && day.date <= day.available_until;
  const doseCount = dayIsAvailable ? day.doses.length : null;
  const nextReminder = dayIsAvailable ? day.doses.filter((dose) => dose.status === 'postponed' && dose.remind_at !== null).sort((a, b) => Date.parse(a.remind_at!) - Date.parse(b.remind_at!))[0] ?? null : null;
  const dayHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusDayOnOpen = useRef(false);
  const date = parseLocalDate(selectedDate);
  const isToday = selectedDate === today;
  const dateLabel = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const weekDates = getWeekDates(selectedDate);
  const isWeekView = view === 'week';
  const previousDisabled = (isWeekView ? weekDates[0] : selectedDate) <= MIN_AGENDA_DATE;
  const nextDisabled = (isWeekView ? weekDates[6] : selectedDate) >= MAX_AGENDA_DATE;

  useEffect(() => {
    if (focusDayOnOpen.current && view === 'day') {
      focusDayOnOpen.current = false;
      dayHeadingRef.current?.focus();
    }
  }, [view, selectedDate]);

  function moveDate(offset: number) {
    const nextValue = shiftDate(selectedDate, offset);
    setSelectedDate(clampAgendaDate(nextValue));
  }

  function openDay(value: string) {
    focusDayOnOpen.current = true;
    setSelectedDate(value);
    changeView('day');
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{isWeekView ? 'Tu agenda semanal' : isToday ? 'Tu agenda de hoy' : 'Tu agenda diaria'}</h1>
          {!isWeekView && <p className="mt-2 text-muted"><span className="agenda-date-label">{dateLabel}</span> · organizá tu día.</p>}
        </div>
      </div>

      <div className="agenda-toolbar" data-view={view}>
        <div className="agenda-view-switch" role="group" aria-label="Vista de la agenda">
          <Button appearance="brand" className="transition-none" variant={isWeekView ? 'secondary' : 'primary'} aria-pressed={!isWeekView} onClick={() => changeView('day')}>Día</Button>
          <Button appearance="brand" className="transition-none" variant={isWeekView ? 'primary' : 'secondary'} aria-pressed={isWeekView} onClick={() => changeView('week')}>Semana</Button>
        </div>
        <div className="agenda-period-navigation" role="group" aria-label={isWeekView ? 'Navegar por semanas' : 'Navegar por días'}>
          <Button appearance="brand" variant="secondary" className="agenda-day-button min-w-11 px-2" aria-label={isWeekView ? 'Semana anterior' : 'Día anterior'}
            disabled={previousDisabled} onClick={() => moveDate(isWeekView ? -7 : -1)}><ChevronLeft size={20} aria-hidden="true" /></Button>
          <AgendaPeriodPicker selectedDate={selectedDate} today={today} view={view} onSelect={setSelectedDate} />
          <Button appearance="brand" variant="secondary" className="agenda-day-button min-w-11 px-2" aria-label={isWeekView ? 'Semana siguiente' : 'Día siguiente'}
            disabled={nextDisabled} onClick={() => moveDate(isWeekView ? 7 : 1)}><ChevronRight size={20} aria-hidden="true" /></Button>
        </div>
        <Button appearance="brand" variant="secondary" className="px-3" onClick={() => setSelectedDate(today)}>{isWeekView ? 'Esta semana' : 'Hoy'}</Button>
      </div>
      <p id="agenda-period-title" className="sr-only" aria-live="polite" aria-atomic="true">
        {isWeekView ? `Semana del ${formatWeekRange(weekDates)}. Día seleccionado: ${formatFullDate(selectedDate)}.` : formatFullDate(selectedDate)}
      </p>

      {!isWeekView && <section className="agenda-progress-notice" aria-labelledby="agenda-progress-title">
        <Construction size={22} aria-hidden="true" className="shrink-0" />
        <div>
          <h2 id="agenda-progress-title" className="font-semibold">Trabajo en progreso</h2>
          <p className="mt-1 text-sm">Ya podés ver las tomas que se generan con los horarios de tus tratamientos y registrar las que tomaste y posponerlas. Registrar una omisión, los recordatorios y el stock todavía no están disponibles.</p>
        </div>
      </section>}

      {isWeekView && <AgendaWeek dates={weekDates} selectedDate={selectedDate} today={today}
        selectedDay={{ day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses }} onSelectDay={setSelectedDate} onOpenDay={openDay} />}

      {!isWeekView && <div className="agenda-columns">
        <div className="min-w-0">
          <section className="agenda-reminder" aria-labelledby="agenda-reminder-title">
            <p className="agenda-eyebrow">Próximo recordatorio</p>
            <h2 id="agenda-reminder-title" className="mt-3 text-2xl font-semibold">Tus recordatorios, en un solo lugar</h2>
            {nextReminder !== null && day !== null ? (
              <p className="mt-2 text-on-brand-muted">
                Pospusiste la toma de las {nextReminder.local_time} de {nextReminder.medication.name}. Te la recordamos a las{' '}
                <time dateTime={nextReminder.remind_at!}>{formatTimeInZone(nextReminder.remind_at!, day.timezone)}</time>.
              </p>
            ) : (
              <p className="mt-2 text-on-brand-muted">Cuando pospongas una toma, acá vas a ver cuándo te la recordamos. Los avisos automáticos todavía no están disponibles.</p>
            )}
            <p className="mt-5 text-sm text-on-brand-muted">Posponer solo cambia el recordatorio, no tu tratamiento ni el registro de la toma.</p>
          </section>

          <section className="agenda-card agenda-dose-list mt-6" aria-labelledby="agenda-doses-title">
            <h2 id="agenda-doses-title" ref={dayHeadingRef} tabIndex={-1} aria-describedby="agenda-period-title" className="agenda-eyebrow text-focus focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
              {doseCount === null || doseCount === 0 ? 'Tomas programadas' : `${doseCount} ${doseCount === 1 ? 'toma programada' : 'tomas programadas'}`}
            </h2>
            {day !== null && !isSameTimeZone(day.timezone, browserTimeZone() ?? day.timezone) && (
              <p className="mt-2 text-sm text-muted">Los horarios se muestran en la zona horaria de tu cuenta ({day.timezone}).</p>
            )}
            <AgendaDoseList day={day} isLoading={dosesLoading} loadError={dosesError} onRetry={reloadDoses} onDoseRegistered={replaceDose} onDosePostponed={replaceDose} />
            <div className="agenda-registration-preview">
              <p id="agenda-register-help" className="text-sm text-muted">Posponer una toma y registrar una omisión todavía no están disponibles.</p>
              <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Otros registros, en progreso" aria-describedby="agenda-register-help">
                <Button appearance="brand" variant="secondary" disabled>Omitida</Button>
              </div>
            </div>
          </section>

          <section className="mt-6" aria-labelledby="agenda-as-needed-title">
            <h2 id="agenda-as-needed-title" className="text-xl font-semibold">Según necesidad</h2>
            <p id="agenda-as-needed-help" className="mt-2 text-sm text-muted">Las tomas sin horario fijo no generan pendientes. Su consulta y registro están en progreso.</p>
            <Button appearance="brand" variant="secondary" disabled className="mt-3" aria-describedby="agenda-as-needed-help">
              <Plus size={20} aria-hidden="true" /> Registrar toma según necesidad
            </Button>
          </section>
        </div>

        <aside className="agenda-summary" aria-label="Resumen del día y ayuda">
          <AgendaDaySummary selectedDate={selectedDate} day={day} loadError={dosesError} />

          <div className="agenda-stock">
            <section className="agenda-stock-panel" aria-labelledby="agenda-stock-title">
              <Package size={22} className="shrink-0" aria-hidden="true" />
              <div>
                <h2 id="agenda-stock-title" className="font-semibold">Stock · en progreso</h2>
                <p id="agenda-stock-help" className="mt-1 text-sm text-muted">Los avisos de stock y la gestión de reposición todavía no están disponibles.</p>
              </div>
            </section>
            <Button appearance="brand" variant="secondary" disabled className="w-full" aria-describedby="agenda-stock-help">Gestionar reposición</Button>
          </div>

          <section className="agenda-card" aria-labelledby="agenda-choice-title">
            <h2 id="agenda-choice-title" className="text-xl font-semibold">Vos decidís</h2>
            <p className="mt-3 text-sm text-muted">Cuando el registro esté disponible, vas a poder agregar un motivo opcional al registrar una omisión. Tu historia conservará lo que informás, no supondrá lo que pasó.</p>
            <p className="mt-4 text-sm font-semibold text-focus">Historial · en progreso</p>
          </section>
        </aside>
      </div>}
      {isWeekView && <AgendaWeekSupport selectedDate={selectedDate} day={day} loadError={dosesError} />}
      <footer className="agenda-footer">
        Los registros son autorreportes: no verifican la ingesta. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.
      </footer>
    </main>
  );
}
