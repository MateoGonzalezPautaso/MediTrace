import { ChevronLeft, ChevronRight, Construction, Package } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import { AuthContext } from '../../context/AuthContext';
import { useDayDoses } from '../../hooks/useDayDoses';
import { useNextReminder } from '../../hooks/useNextReminder';
import { useStockAlerts } from '../../hooks/useStockAlerts';
import type { Dose } from '../../types/dose';
import { doseInstant } from '../../utils/dose';
import { browserTimeZone } from '../../utils/timeZone';
import { PendingInvitationsNotice } from '../caregivers/PendingInvitationsNotice';
import { historyDate } from '../doses/historyDates';
import { StockAlertsNotice } from '../stock/StockAlertsNotice';
import { StockStatusText } from '../stock/StockStatusText';
import { AsNeededSection } from './AsNeededSection';
import { AgendaDaySummary } from './AgendaDaySummary';
import { AgendaDosesSection } from './AgendaDosesSection';
import { AgendaNextReminder } from './AgendaNextReminder';
import { AgendaPeriodPicker } from './AgendaPeriodPicker';
import { AgendaWeek } from './AgendaWeek';
import { AgendaWeekSupport } from './AgendaWeekSupport';
import { clampAgendaDate, formatFullDate, formatWeekRange, getWeekDates, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate, shiftDate } from './agendaCalendar';
import { useAgendaView } from './useAgendaView';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** `/agenda?fecha=AAAA-MM-DD&toma=ID`: el enlace de un recordatorio (HU11) abre ese día en la vista Día. */
function reminderTarget(params: URLSearchParams): { date: string; doseId: number | null } | null {
  const date = params.get('fecha');
  if (date === null || !DATE_PATTERN.test(date) || Number.isNaN(parseLocalDate(date).getTime())) return null;
  const doseId = Number(params.get('toma'));
  return { date: clampAgendaDate(date), doseId: Number.isInteger(doseId) && doseId > 0 ? doseId : null };
}

export function AgendaPage() {
  // «Hoy» is the day of the account's calendar, not the device's: someone who travels,
  // or a browser in another zone, must still see the account's today.
  const accountZone = useContext(AuthContext)?.user?.timezone ?? browserTimeZone() ?? 'UTC';
  const [searchParams, setSearchParams] = useSearchParams();
  const [opening] = useState(() => reminderTarget(searchParams));
  const [selectedDate, setSelectedDate] = useState(() => opening?.date ?? historyDate(new Date(), accountZone));
  const { view, changeView } = useAgendaView(opening === null ? undefined : 'day');
  const { day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses, replaceDose } = useDayDoses(selectedDate);
  // The backend's answer wins: it is the account's today at the moment of the request.
  const today = day?.today ?? historyDate(new Date(), accountZone);
  const [doseUpdates, setDoseUpdates] = useState(0);
  const nextReminder = useNextReminder(doseUpdates);
  // A taken dose deducts the stock and may open (or an undo close) a low-stock alert (HU19–HU20).
  const { reload: reloadStockAlerts } = useStockAlerts();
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
    // The link was read once: a reload of the page should not jump back to that dose.
    if (opening !== null) setSearchParams(new URLSearchParams(), { replace: true });
  }, [opening, setSearchParams]);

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

  function handleDoseUpdated(dose: Dose) {
    replaceDose(dose);
    setDoseUpdates((current) => current + 1);
    reloadStockAlerts();
  }

  function handleAsNeededRegistered(dose: Dose) {
    setSelectedDate(historyDate(doseInstant(dose), day?.timezone ?? browserTimeZone() ?? 'UTC'));
    reloadDoses();
    setDoseUpdates((current) => current + 1);
    reloadStockAlerts();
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

      <PendingInvitationsNotice />
      <StockAlertsNotice />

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
          <p className="mt-1 text-sm">Ya podés ver las tomas que se generan con los horarios de tus tratamientos, recibir sus recordatorios y registrar si las tomaste, las omitiste o las pospusiste. En Stock y reposición ves cuánto te queda de cada medicamento y sus avisos de stock bajo; cada toma realizada que registrás la descuenta.</p>
        </div>
      </section>}

      {isWeekView && <AgendaWeek dates={weekDates} selectedDate={selectedDate} today={today}
        selectedDay={{ day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses }} onSelectDay={setSelectedDate} onOpenDay={openDay} />}

      {isWeekView && <AgendaDosesSection day={day} isLoading={dosesLoading} loadError={dosesError} onRetry={reloadDoses} onDoseRegistered={handleDoseUpdated} onDosePostponed={handleDoseUpdated} />}

      {!isWeekView && <div className="agenda-columns">
        <div className="min-w-0">
          <AgendaNextReminder today={today} next={nextReminder.next} isLoading={nextReminder.isLoading} error={nextReminder.error} onRetry={nextReminder.reload} />

          <AgendaDosesSection day={day} isLoading={dosesLoading} loadError={dosesError} onRetry={reloadDoses} onDoseRegistered={handleDoseUpdated}
            onDosePostponed={handleDoseUpdated} headingRef={dayHeadingRef} targetDoseId={opening?.doseId ?? null} />

          <AsNeededSection ready={day !== null} timeZone={day?.timezone ?? browserTimeZone() ?? 'UTC'} onRegistered={handleAsNeededRegistered} />
        </div>

        <aside className="agenda-summary" aria-label="Resumen del día y ayuda">
          <AgendaDaySummary selectedDate={selectedDate} day={day} loadError={dosesError} />

          <div className="agenda-stock">
            <section className="agenda-stock-panel" aria-labelledby="agenda-stock-title">
              <Package size={22} className="shrink-0" aria-hidden="true" />
              <div>
                <h2 id="agenda-stock-title" className="font-semibold">Stock y reposición</h2>
                <StockStatusText className="mt-1 text-sm font-semibold" />
                <p id="agenda-stock-help" className="mt-1 text-sm text-muted">La cantidad disponible se descuenta al registrar cada toma realizada. Si definís un umbral, te avisamos cuando queden pocas tomas.</p>
              </div>
            </section>
            <Button asChild appearance="brand" variant="secondary" className="w-full"><Link to="/stock" aria-describedby="agenda-stock-help">Ver stock y reposición</Link></Button>
          </div>

          <section className="agenda-card" aria-labelledby="agenda-choice-title">
            <h2 id="agenda-choice-title" className="text-xl font-semibold">Vos decidís</h2>
            <p className="mt-3 text-sm text-muted">Al registrar una omisión podés agregar un motivo, si querés. Tu historia conserva lo que informás y no supone lo que pasó: una toma sin registro nunca se marca como omitida.</p>
            <Link to="/historial" className="history-text-link mt-4">Consultar historial de tomas</Link>
          </section>
        </aside>
      </div>}
      {isWeekView && <AgendaWeekSupport today={today} selectedDate={selectedDate} day={day} loadError={dosesError} nextReminder={nextReminder} onAsNeededRegistered={handleAsNeededRegistered} />}
      <footer className="agenda-footer">
        Los registros son autorreportes: no verifican la ingesta. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.
      </footer>
    </main>
  );
}
