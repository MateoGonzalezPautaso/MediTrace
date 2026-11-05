import { ArrowLeft, BellRing, CalendarClock, CircleCheck, CircleSlash, Clock, Package, Pill, RefreshCw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useCaredPerson } from '../../hooks/useCaredPerson';
import type { CaredPersonOverview, CaregiverAlert, SharedDose, SharedStock, SharedTreatment } from '../../types/caregiver';
import { describeStock } from '../../utils/medication';
import { parseRouteId } from '../../utils/routeId';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { formatFrequency, formatPeriod, formatQuantity } from '../../utils/treatment';
import { formatTimeInZone } from '../../utils/zonedTime';
import { formatFullDate } from '../agenda/agendaCalendar';
import { PERMISSIONS } from './permissions';

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** «Lo que comparte» (HU22): what a person the account cares for shares, and nothing else. */
export function CaredPersonPage() {
  const id = parseRouteId(useParams<{ id: string }>().id);
  // Another person starts from scratch, without showing the previous one.
  return <CaredPersonContent key={id ?? 'invalid'} id={id} />;
}

function CaredPersonContent({ id }: { id: number | null }) {
  const { person, isLoading, notFound, loadError, reload } = useCaredPerson(id);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const restoreHeadingFocus = useRef(false);

  const attachHeading = useCallback((heading: HTMLHeadingElement | null) => {
    headingRef.current = heading;
    if (heading && restoreHeadingFocus.current) {
      heading.focus();
      restoreHeadingFocus.current = false;
    }
  }, []);

  function handleReload() {
    headingRef.current?.focus();
    restoreHeadingFocus.current = true;
    reload();
  }

  const isReady = person !== null && !isLoading;

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content caregiver-page focus:outline-none">
      <Link to="/personas-que-cuido" className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver a Personas que cuido
      </Link>

      {isReady ? (
        <SharedInformation person={person} headingRef={attachHeading} onReload={handleReload} />
      ) : (
        <>
          <h1 ref={attachHeading} tabIndex={-1} className="mt-6 rounded text-3xl font-semibold tracking-tight sm:text-4xl">
            Lo que te comparte
          </h1>
          {isLoading ? null : notFound ? (
            <div className="mt-8" role="alert">
              <Alert tone="error" title="No encontramos a esa persona entre las que cuidás.">
                <p>Puede que ya no tengas acceso a esta información. Volvé a Personas que cuido para consultar los vínculos disponibles.</p>
              </Alert>
            </div>
          ) : loadError !== null ? (
            <div className="mt-8 flex flex-col items-start gap-4" role="alert">
              <Alert tone="error" title="No pudimos cargar lo que te comparte"><p>{loadError}</p></Alert>
              <Button appearance="brand" variant="secondary" onClick={handleReload}>Reintentar</Button>
            </div>
          ) : null}
        </>
      )}

      <div role="status" aria-atomic="true" className={isLoading ? 'mt-8 text-muted' : 'sr-only'}>
        {isLoading ? 'Cargando lo que te comparte…' : isReady ? `Información de ${person.full_name} actualizada.` : ''}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Ante cualquier duda, consultá a un profesional de salud.</p>
      </footer>
    </main>
  );
}

function SharedInformation({ person, headingRef, onReload }: {
  person: CaredPersonOverview;
  headingRef: (heading: HTMLHeadingElement | null) => void;
  onReload: () => void;
}) {
  const shared = PERMISSIONS.filter(({ key }) => person.permissions[key]);
  const notShared = PERMISSIONS.filter(({ key }) => !person.permissions[key]);
  const browserZone = browserTimeZone();
  const otherZone = browserZone !== undefined && !isSameTimeZone(browserZone, person.timezone);

  return (
    <>
      <div className="agenda-page-heading mt-6">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="rounded text-3xl font-semibold tracking-tight break-words sm:text-4xl">
            {person.full_name}
          </h1>
          <p className="mt-1 text-muted break-words">{person.email}</p>
          <p className="mt-2 max-w-2xl text-muted">
            Ves solo lo que {person.full_name} eligió compartir con vos, tal como está ahora.
            {otherZone ? ` Los días y horarios están en su zona horaria (${person.timezone}).` : ''}
          </p>
        </div>
        <Button appearance="brand" variant="secondary" onClick={onReload}>
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          Actualizar
        </Button>
      </div>

      {person.sharing_paused ? (
        <div className="caregiver-notice">
          <Alert tone="info" title={`Por ahora ${person.full_name} no comparte su información`}>
            <p>
              Tiene que aceptar las condiciones de privacidad vigentes de MediTrace. Cuando lo haga, vas a volver a ver lo que te comparte.
            </p>
          </Alert>
        </div>
      ) : shared.length === 0 ? (
        <div className="caregiver-state mt-8">
          <h2 className="text-lg font-semibold">{person.full_name} todavía no comparte nada con vos</h2>
          <p className="mt-2 text-muted">Esa persona elige qué información ves. Cuando lo haga, aparece acá.</p>
        </div>
      ) : (
        <div className="caregiver-shared">
          {person.active_treatments !== null ? <TreatmentsSection treatments={person.active_treatments} /> : null}
          {person.upcoming_doses !== null ? <UpcomingSection doses={person.upcoming_doses} timeZone={person.timezone} /> : null}
          {person.skipped_doses !== null ? <SkippedSection doses={person.skipped_doses} /> : null}
          {person.stock !== null ? <StockSection items={person.stock} timeZone={person.timezone} /> : null}
          {person.dose_alerts !== null ? <AlertsSection alerts={person.dose_alerts} person={person} /> : null}
        </div>
      )}

      {!person.sharing_paused && shared.length > 0 && notShared.length > 0 ? (
        <p className="mt-6 text-sm text-muted">
          No te comparte: {new Intl.ListFormat('es', { type: 'conjunction' }).format(notShared.map(({ label }) => label.toLowerCase()))}.
        </p>
      ) : null}
    </>
  );
}

function SharedSection({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="caregiver-item">
      <h2 id={id} className="flex items-center gap-3 text-xl font-semibold">
        <span className="caregiver-item-icon"><Icon className="size-5 shrink-0" aria-hidden="true" /></span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function TreatmentsSection({ treatments }: { treatments: SharedTreatment[] }) {
  return (
    <SharedSection id="compartido-tratamientos" icon={Pill} title="Tratamientos activos">
      {treatments.length === 0 ? (
        <p className="text-muted">No tiene tratamientos activos.</p>
      ) : (
        <ul className="caregiver-shared-list" role="list">
          {treatments.map((treatment, index) => (
            <li key={`${treatment.medication_name}-${index}`}>
              <p className="font-semibold break-words">{treatment.medication_name}</p>
              <p className="text-sm text-muted break-words">{treatment.presentation}</p>
              <p className="mt-1 text-sm">
                {formatQuantity(treatment.quantity)} por toma · {formatFrequency(treatment.schedule_type === 'as_needed' ? null : treatment.frequency_hours)}
                {treatment.times.length > 0 ? ` · ${treatment.times.join(', ')}` : ''}
              </p>
              <p className="text-sm text-muted">{formatPeriod(treatment)}</p>
            </li>
          ))}
        </ul>
      )}
    </SharedSection>
  );
}

function UpcomingSection({ doses, timeZone }: { doses: SharedDose[]; timeZone: string }) {
  const days = new Map<string, SharedDose[]>();
  for (const dose of doses) days.set(dose.local_date, [...(days.get(dose.local_date) ?? []), dose]);

  return (
    <SharedSection id="compartido-proximas" icon={CalendarClock} title="Próximas tomas">
      <p className="mb-4 text-sm text-muted">Las pendientes de los próximos 7 días.</p>
      {doses.length === 0 ? (
        <p className="text-muted">No tiene tomas pendientes en los próximos 7 días.</p>
      ) : (
        [...days].map(([day, items]) => (
          <div key={day} className="caregiver-shared-day">
            <h3 className="font-semibold">{capitalize(formatFullDate(day))}</h3>
            <ul className="caregiver-shared-list" role="list">
              {items.map((dose) => (
                <li key={dose.scheduled_at + dose.medication_name}>
                  <p>
                    <span className="font-semibold tabular-nums">{dose.local_time}</span>{' '}
                    {dose.medication_name}, {formatQuantity(dose.quantity)}
                  </p>
                  {dose.status === 'postponed' && dose.remind_at !== null ? (
                    <p className="text-sm text-muted">Pospuesta: se le recuerda a las {formatTimeInZone(dose.remind_at, timeZone)}.</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </SharedSection>
  );
}

function SkippedSection({ doses }: { doses: SharedDose[] }) {
  return (
    <SharedSection id="compartido-omitidas" icon={CircleSlash} title="Tomas omitidas">
      <p className="mb-4 text-sm text-muted">Las que registró como omitidas en los últimos 30 días.</p>
      {doses.length === 0 ? (
        <p className="text-muted">No registró tomas omitidas en los últimos 30 días.</p>
      ) : (
        <ul className="caregiver-shared-list" role="list">
          {doses.map((dose) => (
            <li key={dose.scheduled_at + dose.medication_name}>
              <p>
                <span className="font-semibold">{capitalize(formatFullDate(dose.local_date))}</span>, {dose.local_time}
              </p>
              <p className="text-sm">{dose.medication_name}, {formatQuantity(dose.quantity)}</p>
              <p className="text-sm text-muted">
                {dose.skip_reason_label !== null ? `Motivo: ${dose.skip_reason_label}` : 'Sin motivo indicado'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </SharedSection>
  );
}

/** Day an instant falls on in the person's time zone, e.g. "3 de noviembre de 2026". */
function formatDayInZone(instant: string, timeZone: string): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  try {
    return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' }).format(parsed);
  }
}

function StockSection({ items, timeZone }: { items: SharedStock[]; timeZone: string }) {
  return (
    <SharedSection id="compartido-stock" icon={Package} title="Stock de medicamentos">
      <p className="mb-4 text-sm text-muted">Lo que la persona indicó que le queda de cada medicamento.</p>
      {items.length === 0 ? (
        <p className="text-muted">No tiene medicamentos cargados.</p>
      ) : (
        <ul className="caregiver-shared-list" role="list">
          {items.map((item, index) => (
            <li key={`${item.medication_name}-${index}`}>
              <p className="font-semibold break-words">{item.medication_name}</p>
              <p className="text-sm text-muted break-words">{item.presentation}</p>
              <p className="text-sm">Cantidad disponible: {describeStock(item.stock_quantity)}</p>
              {item.stock_updated_at !== null ? (
                <p className="text-sm text-muted">Actualizado el {formatDayInZone(item.stock_updated_at, timeZone)}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SharedSection>
  );
}

/** «12 de octubre, 21:30» in the person's time zone. */
function formatInstant(instant: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone }).format(new Date(instant));
  return `${day}, ${formatTimeInZone(instant, timeZone)}`;
}

function AlertsSection({ alerts, person }: { alerts: CaregiverAlert[]; person: CaredPersonOverview }) {
  return (
    <SharedSection id="compartido-alertas" icon={BellRing} title="Alertas de tomas sin registrar">
      <p className="mb-4 text-sm text-muted">
        Te avisamos cuando una toma sigue sin registrar una hora después de su horario. Te llegan por las notificaciones y el
        correo que tengas activados en <Link to="/privacidad" className="rounded font-semibold text-focus underline underline-offset-4">Configuración y privacidad</Link>.
        Que no esté registrada no significa que no la haya tomado.
      </p>
      {alerts.length === 0 ? (
        <p className="text-muted">No hubo alertas en los últimos 7 días.</p>
      ) : (
        <ul className="caregiver-shared-list" role="list">
          {alerts.map((alert) => (
            <li key={alert.id}>
              <p>
                <span className="font-semibold">{capitalize(formatFullDate(alert.local_date))}</span>, {alert.local_time}
              </p>
              <p className="text-sm">{alert.medication_name}, {formatQuantity(alert.quantity)}</p>
              {alert.postponed_to !== null ? (
                <p className="text-sm text-muted">La había pospuesto para las {alert.postponed_to}.</p>
              ) : null}
              <AlertStatus alert={alert} timeZone={person.timezone} />
              <p className="text-sm text-muted">
                {alert.last_sync_at !== null
                  ? `Última sincronización de su MediTrace antes del aviso: ${formatInstant(alert.last_sync_at, person.timezone)}.`
                  : 'No había registro de que su MediTrace se hubiera conectado en los días anteriores al aviso.'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </SharedSection>
  );
}

/** The current status of the dose, with icon and text: the color is never the only cue. */
function AlertStatus({ alert, timeZone }: { alert: CaregiverAlert; timeZone: string }) {
  const pending = alert.status === 'not_registered' || alert.status === 'postponed';
  const Icon = pending ? Clock : CircleCheck;
  return (
    <p className="mt-1 flex items-center gap-2 text-sm font-semibold">
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {pending
        ? 'Todavía sin registrar'
        : `Registrada después del aviso: ${alert.status_label.toLowerCase()}${alert.registered_at !== null ? ` (${formatInstant(alert.registered_at, timeZone)})` : ''}`}
    </p>
  );
}
