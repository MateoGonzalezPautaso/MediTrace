import { CalendarDays, ChevronLeft, ChevronRight, Construction, Package, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { useDayDoses } from '../../hooks/useDayDoses';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { AgendaDoseList } from './AgendaDoseList';
import { AgendaWeek } from './AgendaWeek';
import { formatFullDate, formatWeekRange, getWeekDates, localDateValue, MAX_AGENDA_DATE, MIN_AGENDA_DATE, parseLocalDate, shiftDate } from './agendaCalendar';
import { DOSE_STATUS_ORDER, DOSE_STATUS_STYLES } from './doseStatus';
import { useAgendaView } from './useAgendaView';

export function AgendaPage() {
  const today = localDateValue(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const { view, changeView } = useAgendaView();
  const { day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses, replaceDose } = useDayDoses(selectedDate);
  const dayIsAvailable = day !== null && day.date <= day.available_until;
  const doseCount = dayIsAvailable ? day.doses.length : null;
  const dayHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusDayOnOpen = useRef(false);
  const date = parseLocalDate(selectedDate);
  const isToday = selectedDate === today;
  const dateLabel = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const shortDate = new Intl.DateTimeFormat('es-AR').format(date);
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
    setSelectedDate(nextValue < MIN_AGENDA_DATE ? MIN_AGENDA_DATE : nextValue > MAX_AGENDA_DATE ? MAX_AGENDA_DATE : nextValue);
  }

  function openDay(value: string) {
    focusDayOnOpen.current = true;
    setSelectedDate(value);
    changeView('day');
  }

  const periodLabel = (
    <p id="agenda-period-title" className={isWeekView ? 'agenda-week-period-label' : 'agenda-period-label'} aria-live="polite" aria-atomic="true">
      {isWeekView ? <><span className="sr-only">Semana del </span>{formatWeekRange(weekDates)}</> : <>{isToday ? 'Hoy · ' : ''}<time dateTime={selectedDate}>{shortDate}</time></>}
    </p>
  );

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{isWeekView ? 'Tu agenda semanal' : isToday ? 'Tu agenda de hoy' : 'Tu agenda diaria'}</h1>
          {!isWeekView && <p className="mt-2 text-muted"><span className="agenda-date-label">{dateLabel}</span> · organizá tu día.</p>}
        </div>
        <div className="agenda-date-picker">
          <label htmlFor="agenda-date" className="inline-flex items-center gap-2 text-sm font-semibold">
            <CalendarDays size={18} aria-hidden="true" /> Elegir fecha
          </label>
          <input id="agenda-date" type="date" value={selectedDate} min={MIN_AGENDA_DATE} max={MAX_AGENDA_DATE}
            onChange={(event) => {
              const value = event.target.value;
              if (value && value >= MIN_AGENDA_DATE && value <= MAX_AGENDA_DATE) setSelectedDate(value);
            }} />
        </div>
      </div>

      <div className="agenda-toolbar" data-view={view}>
        <div className="agenda-view-switch" role="group" aria-label="Vista de la agenda">
          <Button appearance="brand" className="transition-none" variant={isWeekView ? 'secondary' : 'primary'} aria-pressed={!isWeekView} onClick={() => changeView('day')}>Día</Button>
          <Button appearance="brand" className="transition-none" variant={isWeekView ? 'primary' : 'secondary'} aria-pressed={isWeekView} onClick={() => changeView('week')}>Semana</Button>
        </div>
        <div className="agenda-period-navigation" role="group" aria-label={isWeekView ? 'Navegar por semanas' : 'Navegar por días'}>
          <Button appearance="brand" variant="secondary" className="agenda-day-button px-2" aria-label={isWeekView ? 'Semana anterior' : 'Día anterior'}
            disabled={previousDisabled} onClick={() => moveDate(isWeekView ? -7 : -1)}><ChevronLeft size={20} aria-hidden="true" /></Button>
          {isWeekView ? periodLabel : <Button appearance="brand" variant="secondary" className="px-3" onClick={() => setSelectedDate(today)}>Hoy</Button>}
          <Button appearance="brand" variant="secondary" className="agenda-day-button px-2" aria-label={isWeekView ? 'Semana siguiente' : 'Día siguiente'}
            disabled={nextDisabled} onClick={() => moveDate(isWeekView ? 7 : 1)}><ChevronRight size={20} aria-hidden="true" /></Button>
          {isWeekView && <Button appearance="brand" variant="secondary" className="px-3" onClick={() => setSelectedDate(today)}>Hoy</Button>}
        </div>
        {!isWeekView && periodLabel}
      </div>

      {!isWeekView && <section className="agenda-progress-notice" aria-labelledby="agenda-progress-title">
        <Construction size={22} aria-hidden="true" className="shrink-0" />
        <div>
          <h2 id="agenda-progress-title" className="font-semibold">Trabajo en progreso</h2>
          <p className="mt-1 text-sm">Ya podés ver las tomas que se generan con los horarios de tus tratamientos y registrar las que tomaste. Posponer, registrar una omisión, los recordatorios y el stock todavía no están disponibles.</p>
        </div>
      </section>}

      {isWeekView && <AgendaWeek dates={weekDates} selectedDate={selectedDate} today={today}
        selectedDay={{ day, isLoading: dosesLoading, loadError: dosesError, reload: reloadDoses }} onOpenDay={openDay} />}

      {!isWeekView && <div className="agenda-columns">
        <div className="min-w-0">
          <section className="agenda-reminder" aria-labelledby="agenda-reminder-title">
            <p className="agenda-eyebrow">Próximo recordatorio</p>
            <h2 id="agenda-reminder-title" className="mt-3 text-2xl font-semibold">Tus recordatorios, en un solo lugar</h2>
            <p className="mt-2 text-on-brand-muted">El próximo recordatorio aparecerá acá cuando esta función esté disponible.</p>
            <p className="mt-5 text-sm text-on-brand-muted">Posponer solo cambia el recordatorio, no tu tratamiento.</p>
          </section>

          <section className="agenda-card agenda-dose-list mt-6" aria-labelledby="agenda-doses-title">
            <h2 id="agenda-doses-title" ref={dayHeadingRef} tabIndex={-1} aria-describedby="agenda-period-title" className="agenda-eyebrow text-focus focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
              {doseCount === null || doseCount === 0 ? 'Tomas programadas' : `${doseCount} ${doseCount === 1 ? 'toma programada' : 'tomas programadas'}`}
            </h2>
            {day !== null && !isSameTimeZone(day.timezone, browserTimeZone() ?? day.timezone) && (
              <p className="mt-2 text-sm text-muted">Los horarios se muestran en la zona horaria de tu cuenta ({day.timezone}).</p>
            )}
            <AgendaDoseList day={day} isLoading={dosesLoading} loadError={dosesError} onRetry={reloadDoses} onDoseRegistered={replaceDose} />
            <div className="agenda-registration-preview">
              <p id="agenda-register-help" className="text-sm text-muted">Posponer una toma y registrar una omisión todavía no están disponibles.</p>
              <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Otros registros, en progreso" aria-describedby="agenda-register-help">
                <Button appearance="brand" variant="secondary" disabled>Posponer</Button>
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
          <section className="agenda-card" aria-labelledby="agenda-summary-title">
            <h2 id="agenda-summary-title" className="text-xl font-semibold">El día en registros</h2>
            <p className="mt-2 text-sm text-muted"><time dateTime={selectedDate}>{formatFullDate(selectedDate)}</time></p>
            <p className="mt-3 text-sm text-muted">{doseCount === null
              ? dosesError !== null ? 'No pudimos cargar el recuento.' : day !== null ? 'Tomas aún no generadas para esta fecha.' : 'Cargando el recuento…'
              : `${doseCount} ${doseCount === 1 ? 'programada' : 'programadas'}`}</p>
            <dl className="mt-5 space-y-5">
              {DOSE_STATUS_ORDER.map((status) => {
                const { label, Icon, className } = DOSE_STATUS_STYLES[status];
                return (
                  <div key={status} className="flex items-center justify-between gap-3">
                    <dt className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {label}</dt>
                    <dd className="text-xl font-semibold">
                      {!dayIsAvailable
                        ? <><span aria-hidden="true">—</span><span className="sr-only">No disponible</span></>
                        : day.doses.filter((dose) => dose.status === status).length}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p className="mt-6 text-sm text-muted">Sin registro no significa omitida. Incluye también las tomas futuras del día.</p>
          </section>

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
      {isWeekView && <p className="text-sm text-muted">Posponer, registrar una omisión, recordatorios y stock: en desarrollo.</p>}
      <footer className="agenda-footer">
        {isWeekView && <p className="mb-2">Sin registro no significa omitida.</p>}
        Los registros son autorreportes: no verifican la ingesta. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.
      </footer>
    </main>
  );
}
