import { ArrowLeft, ChevronLeft, ChevronRight, History, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useDoseHistory } from '../../hooks/useDoseHistory';
import { formatEffectiveDate } from '../../utils/date';
import { DoseHistoryList } from './DoseHistoryList';
import { DoseHistoryPeriodForm } from './DoseHistoryPeriodForm';
import { historyIssueField, initialHistoryPeriod } from './historyDates';

export function DoseHistoryPage() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? 'America/Argentina/Buenos_Aires';
  const [initialPeriod] = useState(() => initialHistoryPeriod(timeZone));
  const query = useDoseHistory(initialPeriod);
  const { history, period, isLoading, loadError, validationIssues } = query;
  const resultRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  const hasFieldError = validationIssues.some((issue) => historyIssueField(issue) !== undefined);

  useEffect(() => {
    if (isLoading) return;
    if (loadError !== null && !hasFieldError) errorRef.current?.focus();
    else if (history !== null && focusResult.current) resultRef.current?.focus();
    focusResult.current = false;
  }, [isLoading, loadError, hasFieldError, history]);

  const consentLimited = history?.generation_limited_by_consent === true;
  const futureLimited = history !== null && history.end_date > history.available_until;
  const limited = consentLimited || futureLimited;

  function navigatePage(action: () => void) {
    focusResult.current = true;
    action();
  }

  return (
    <main id="contenido-principal" className="agenda-content history-content">
      <header className="agenda-page-heading">
        <div>
          <p className="agenda-eyebrow text-focus">Tus registros</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Historial de tomas</h1>
          <p className="mt-2 text-muted">Consultá qué registraste para las tomas de un período.</p>
        </div>
        <Button asChild appearance="brand" variant="secondary"><Link to="/agenda"><ArrowLeft size={18} aria-hidden="true" />Volver a la agenda</Link></Button>
      </header>

      <section className="history-filter" aria-labelledby="history-period-title">
        <h2 id="history-period-title" className="text-lg font-semibold">Elegí el período</h2>
        <p className="mt-1 text-sm text-muted">Incluye ambos días. Fechas y horarios de tu cuenta: {history?.timezone ?? timeZone}.</p>
        <DoseHistoryPeriodForm initialPeriod={initialPeriod} isLoading={isLoading} validationIssues={validationIssues}
          onConfirm={(confirmed) => { focusResult.current = true; query.selectPeriod(confirmed); }} />
      </section>

      <aside className="history-guidance" aria-labelledby="history-guidance-title">
        <Info size={21} aria-hidden="true" className="shrink-0" />
        <div><h2 id="history-guidance-title" className="font-semibold">Sin registro no significa omitida</h2>
          <p className="mt-1 text-sm text-muted">Una toma solo figura como omitida si vos lo registraste. El historial muestra el estado guardado de cada toma.</p></div>
      </aside>

      <section className="history-results" aria-labelledby="history-results-title" aria-busy={isLoading}>
        <h2 ref={resultRef} tabIndex={-1} id="history-results-title" className="history-results-heading text-xl font-semibold">{period === null ? 'Tomas del período' : `Del ${formatEffectiveDate(period.start_date)} al ${formatEffectiveDate(period.end_date)}`}</h2>
        <p className="mt-1 text-sm text-muted">De la más reciente a la más antigua, según la hora programada o la fecha y hora de la toma según necesidad.</p>
        <div role="status" className="mt-4 text-sm text-muted">
          {isLoading ? 'Consultando tus tomas…' : loadError !== null ? 'La consulta no se pudo completar.' : history !== null ? `Página ${query.page}. ${history.doses.length} ${history.doses.length === 1 ? 'toma en esta página' : 'tomas en esta página'}.` : ''}
        </div>
        {loadError !== null ? <Alert tone="error" title="No pudimos consultar tu historial" className="mt-4" focusRef={errorRef}>
          <p>{loadError}</p>{hasFieldError ? <p>Revisá las fechas y volvé a consultar.</p> : <Button appearance="brand" variant="secondary" className="mt-3" onClick={() => navigatePage(query.reload)}>Reintentar</Button>}
        </Alert> : null}
        {history !== null ? <>
          {consentLimited ? <Alert tone="info" title="Se muestran las tomas guardadas" className="mt-4">
            <p>No se completaron nuevas tomas porque falta un consentimiento vigente. Los resultados pueden estar incompletos.</p>
            <Link className="history-text-link" to="/privacidad">Revisar mi consentimiento</Link>
          </Alert> : null}
          {futureLimited ? <Alert tone="info" title="Parte del período todavía no está disponible" className="mt-4">
            <p>Las tomas nuevas se generan hasta el {formatEffectiveDate(history.available_until)}. Se muestran los registros existentes; volvé a consultar más cerca de la fecha.</p>
          </Alert> : null}
          {history.doses.length > 0 ? <DoseHistoryList doses={history.doses} timeZone={history.timezone} /> : <div className="history-empty">
            <History size={30} aria-hidden="true" className="text-focus" />
            <h3 className="mt-3 text-lg font-semibold">{limited ? 'No hay tomas guardadas para mostrar' : query.offset > 0 ? 'No hay más tomas en esta página' : 'No hay tomas programadas en este período'}</h3>
            <p className="mt-2 text-muted">{limited ? 'La consulta tiene las limitaciones indicadas arriba. Esto no confirma que el período no tenga tomas.' : 'Podés consultar otro período para ver sus registros.'}</p>
          </div>}
          {query.hasPreviousPage || query.hasNextPage ? <nav aria-label="Páginas del historial" className="history-pagination">
            <Button appearance="brand" variant="secondary" disabled={!query.hasPreviousPage || isLoading} onClick={() => navigatePage(query.previousPage)}><ChevronLeft size={18} aria-hidden="true" />Anterior</Button>
            <p className="text-sm text-muted">Página {query.page} · hasta {query.limit} tomas por página</p>
            <Button appearance="brand" variant="secondary" disabled={!query.hasNextPage || isLoading} onClick={() => navigatePage(query.nextPage)}>Siguiente<ChevronRight size={18} aria-hidden="true" /></Button>
          </nav> : null}
        </> : null}
      </section>
      <footer className="agenda-footer">Los registros son autorreportes: no verifican la ingesta. La fecha de registro indica cuándo informaste la toma. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.</footer>
    </main>
  );
}
