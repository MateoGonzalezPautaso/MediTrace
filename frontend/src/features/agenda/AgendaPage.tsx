import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock3, Construction, MinusCircle, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';

function localDateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseLocalDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

const RECORD_STATES = [
  { label: 'Realizada', Icon: CheckCircle2, className: 'agenda-status-done' },
  { label: 'Omitida', Icon: MinusCircle, className: 'agenda-status-skipped' },
  { label: 'Pospuesta', Icon: Clock3, className: 'agenda-status-delayed' },
  { label: 'No registrada', Icon: Circle, className: 'agenda-status-pending' },
];

export function AgendaPage() {
  const today = localDateValue(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const date = parseLocalDate(selectedDate);
  const isToday = selectedDate === today;
  const dateLabel = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const shortDate = new Intl.DateTimeFormat('es-AR').format(date);

  function moveDate(offset: number) {
    const nextDate = parseLocalDate(selectedDate);
    nextDate.setDate(nextDate.getDate() + offset);
    const nextValue = localDateValue(nextDate);
    if (nextValue >= '1900-01-01' && nextValue <= '2100-12-31') setSelectedDate(nextValue);
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{isToday ? 'Tu agenda de hoy' : 'Tu agenda diaria'}</h1>
          <p className="mt-2 text-muted"><span className="agenda-date-label">{dateLabel}</span> · organizá tu día.</p>
        </div>
        <div className="agenda-date-picker">
          <label htmlFor="agenda-date" className="inline-flex items-center gap-2 text-sm font-semibold">
            <CalendarDays size={18} aria-hidden="true" /> Elegir fecha
          </label>
          <input id="agenda-date" type="date" value={selectedDate} min="1900-01-01" max="2100-12-31"
            onChange={(event) => {
              const value = event.target.value;
              if (value && value >= '1900-01-01' && value <= '2100-12-31') setSelectedDate(value);
            }} />
        </div>
      </div>

      <section className="agenda-progress-notice" aria-labelledby="agenda-progress-title">
        <Construction size={22} aria-hidden="true" className="shrink-0" />
        <div>
          <h2 id="agenda-progress-title" className="font-semibold">Trabajo en progreso</h2>
          <p className="mt-1 text-sm">La agenda todavía no está conectada. Podés elegir una fecha; las tomas, los registros, los recordatorios y el stock aún no están disponibles.</p>
        </div>
      </section>

      <div className="agenda-columns">
        <div className="min-w-0">
          <section className="agenda-reminder" aria-labelledby="agenda-reminder-title">
            <p className="agenda-eyebrow">Próximo recordatorio</p>
            <h2 id="agenda-reminder-title" className="mt-3 text-2xl font-semibold">Tus recordatorios, en un solo lugar</h2>
            <p className="mt-2 text-on-brand-muted">El próximo recordatorio aparecerá acá cuando esta función esté disponible.</p>
            <p className="mt-5 text-sm text-on-brand-muted">Posponer solo cambia el recordatorio, no tu tratamiento.</p>
          </section>

          <div className="agenda-day-navigation">
            <Button appearance="brand" variant="secondary" className="agenda-day-button px-2" aria-label="Día anterior"
              disabled={selectedDate === '1900-01-01'} onClick={() => moveDate(-1)}><ChevronLeft size={20} aria-hidden="true" /></Button>
            <h2 className="min-w-0 text-lg font-semibold sm:text-xl" aria-live="polite" aria-atomic="true">
              {isToday ? 'Hoy · ' : ''}<time dateTime={selectedDate}>{shortDate}</time>
            </h2>
            {!isToday && <Button appearance="brand" variant="secondary" className="px-3" onClick={() => setSelectedDate(today)}>Hoy</Button>}
            <Button appearance="brand" variant="secondary" className="agenda-day-button ml-auto px-2" aria-label="Día siguiente"
              disabled={selectedDate === '2100-12-31'} onClick={() => moveDate(1)}><ChevronRight size={20} aria-hidden="true" /></Button>
          </div>

          <section className="agenda-card agenda-dose-list" aria-labelledby="agenda-doses-title">
            <h2 id="agenda-doses-title" className="agenda-eyebrow text-focus">Tomas programadas</h2>
            <div className="agenda-dose-placeholder">
              <span className="agenda-empty-icon"><CalendarDays size={28} aria-hidden="true" /></span>
              <h3 className="mt-4 text-xl font-semibold">La agenda se está preparando</h3>
              <p className="mt-2 max-w-md text-muted">Todavía no podemos mostrar las tomas de esta fecha. Esto no significa que no tengas tratamientos ni tomas programadas.</p>
              <Button asChild appearance="brand" variant="secondary" className="mt-5"><Link to="/tratamientos">Ver mis tratamientos</Link></Button>
            </div>
            <div className="agenda-registration-preview">
              <p id="agenda-register-help" className="text-sm text-muted">El registro de tomas está en progreso. Estas acciones todavía no están disponibles.</p>
              <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Registro de tomas, en progreso" aria-describedby="agenda-register-help">
                <Button appearance="brand" disabled>Registrar realizada</Button>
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
            <p className="mt-3 text-sm text-muted">Recuento todavía no disponible.</p>
            <dl className="mt-5 space-y-5">
              {RECORD_STATES.map(({ label, Icon, className }) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className={`agenda-status ${className}`}><Icon size={17} aria-hidden="true" /> {label}</dt>
                  <dd className="text-xl font-semibold"><span aria-hidden="true">—</span><span className="sr-only">No disponible</span></dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-sm text-muted">Sin registro no significa omitida. Incluye también las tomas futuras del día.</p>
          </section>

          <section className="agenda-stock-panel" aria-labelledby="agenda-stock-title">
            <Package size={22} className="shrink-0" aria-hidden="true" />
            <div>
              <h2 id="agenda-stock-title" className="font-semibold">Stock · en progreso</h2>
              <p id="agenda-stock-help" className="mt-1 text-sm text-muted">Los avisos de stock y la gestión de reposición todavía no están disponibles.</p>
            </div>
          </section>
          <Button appearance="brand" variant="secondary" disabled className="w-full" aria-describedby="agenda-stock-help">Gestionar reposición</Button>

          <section className="agenda-card" aria-labelledby="agenda-choice-title">
            <h2 id="agenda-choice-title" className="text-xl font-semibold">Vos decidís</h2>
            <p className="mt-3 text-sm text-muted">Cuando el registro esté disponible, vas a poder agregar un motivo opcional al registrar una omisión. Tu historia conservará lo que informás, no supondrá lo que pasó.</p>
            <p className="mt-4 text-sm font-semibold text-focus">Historial · en progreso</p>
          </section>
        </aside>
      </div>
      <footer className="agenda-footer">
        Los registros son autorreportes: no verifican la ingesta. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.
      </footer>
    </main>
  );
}
