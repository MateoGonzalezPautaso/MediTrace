import { ArrowLeft, ChevronDown, History, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useDoseHistory } from '../../hooks/useDoseHistory';
import type { DoseHistoryPeriod } from '../../types/dose';
import { DoseHistoryList } from './DoseHistoryList';
import { DoseHistoryPeriodPicker } from './DoseHistoryPeriodPicker';
import { DoseHistorySummary } from './DoseHistorySummary';
import { historyDate, historyIssueField, initialHistoryPeriod, isHistoryPeriod, lastHistoryDate } from './historyDates';

export function DoseHistoryPage() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? 'America/Argentina/Buenos_Aires';
  const [params, setParams] = useSearchParams();
  const [initial] = useState(() => {
    const fallback = initialHistoryPeriod(timeZone);
    if (!params.has('start_date') && !params.has('end_date')) return { period: fallback, invalid: false };
    const requested = { start_date: params.get('start_date') ?? '', end_date: params.get('end_date') ?? '' };
    return isHistoryPeriod(requested, lastHistoryDate(timeZone)) ? { period: requested, invalid: false } : { period: fallback, invalid: true };
  });
  const [invalidPeriod, setInvalidPeriod] = useState(initial.invalid);
  const query = useDoseHistory(initial.invalid ? null : initial.period);
  const { history, period, isLoading, loadError, validationIssues } = query;
  const resultRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  const focusMore = useRef<Set<number> | null>(null);
  const moreErrorRef = useRef<HTMLDivElement>(null);
  const hasFieldError = validationIssues.some((issue) => historyIssueField(issue) !== undefined);

  useEffect(() => {
    if (isLoading) return;
    if (loadError !== null && !hasFieldError) errorRef.current?.focus();
    else if (history !== null && focusResult.current) resultRef.current?.focus();
    focusResult.current = false;
  }, [isLoading, loadError, history, hasFieldError]);

  useEffect(() => {
    if (query.isLoadingMore) return;
    if (query.loadMoreError !== null) moreErrorRef.current?.focus();
    else if (history !== null && focusMore.current !== null) {
      const firstAdded = history.doses.find((dose) => !focusMore.current?.has(dose.id));
      if (firstAdded) document.getElementById(`history-dose-${firstAdded.id}`)?.focus();
      else resultRef.current?.focus();
      focusMore.current = null;
    }
  }, [history, query.isLoadingMore, query.loadMoreError]);

  function confirm(confirmed: DoseHistoryPeriod) {
    setInvalidPeriod(false);
    focusMore.current = null;
    focusResult.current = true;
    setParams({ start_date: confirmed.start_date, end_date: confirmed.end_date }, { replace: true });
    query.selectPeriod(confirmed);
  }

  function retryQuery() {
    focusResult.current = true;
    query.reload();
  }

  function loadMore(retry = false) {
    focusMore.current = new Set(history?.doses.map((dose) => dose.id) ?? []);
    if (retry) query.retryLoadMore();
    else query.loadMore();
  }

  const consentLimited = history?.generation_limited_by_consent === true;
  const maxDate = history?.last_selectable_date ?? lastHistoryDate(timeZone);

  return (
    <main id="contenido-principal" className="agenda-content history-content">
      <header className="agenda-page-heading">
        <div>
          <p className="agenda-eyebrow text-focus">Tus registros</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Historial y seguimiento</h1>
          <p className="mt-2 text-muted">Una mirada general y el detalle de tus tomas, en un solo lugar.</p>
        </div>
        <Button asChild appearance="brand" variant="secondary"><Link to="/agenda"><ArrowLeft size={18} aria-hidden="true" />Volver a la agenda</Link></Button>
      </header>

      <aside className="history-guidance" aria-labelledby="history-guidance-title">
        <Info size={21} aria-hidden="true" className="shrink-0" />
        <div><h2 id="history-guidance-title" className="font-semibold">Sin registro no significa omitida</h2>
          <p className="mt-1 text-sm text-muted">Una toma solo figura como omitida si vos lo registraste. Una pospuesta tampoco cuenta como realizada.</p></div>
      </aside>

      <section className="history-filter" aria-labelledby="history-period-title">
        <DoseHistoryPeriodPicker period={period ?? initial.period} timeZone={history?.timezone ?? timeZone}
          today={history?.today ?? historyDate(new Date(), timeZone)} maxDate={maxDate} errorMessageId={invalidPeriod || hasFieldError ? 'history-period-error' : undefined} onConfirm={confirm} />
      </section>

      {invalidPeriod || loadError !== null ? <div id="history-period-error"><Alert tone="error" title={invalidPeriod ? 'El período del enlace no es válido' : 'No pudimos consultar tu historial'} className="mt-5" focusRef={errorRef}>
        <p>{invalidPeriod ? 'Elegí un período de días cerrados: hasta ayer, en la zona horaria de tu cuenta.' : loadError}</p>
        {invalidPeriod || hasFieldError ? <p>Revisá el período desde el calendario o elegí un período rápido.</p> : <Button appearance="brand" variant="secondary" className="mt-3" onClick={retryQuery}>Reintentar</Button>}
      </Alert></div> : null}
      <div role="status" className={isLoading ? 'history-query-status text-sm text-muted' : 'sr-only'}>
        {isLoading ? 'Consultando tus tomas…' : query.isLoadingMore ? 'Cargando más tomas…' : loadError !== null ? 'La consulta no se pudo completar.' : query.loadMoreError !== null ? 'No se pudieron cargar más tomas. Las tomas visibles se conservaron.' : history !== null ? `Mostrando ${history.doses.length} de ${history.summary.total} tomas.` : ''}
      </div>
      <div className="mt-6" aria-busy={isLoading}>
        {history !== null ? <>
          {consentLimited ? <Alert tone="info" title="Se muestran las tomas guardadas" className="mb-5">
            <p>No se completaron nuevas tomas porque falta un consentimiento vigente. Los resultados pueden estar incompletos.</p>
            <Link className="history-text-link" to="/privacidad">Revisar mi consentimiento</Link>
          </Alert> : null}
          <DoseHistorySummary summary={history.summary} />
          <section className="history-results" aria-labelledby="history-results-title">
            <div className="history-summary-heading">
              <h2 ref={resultRef} tabIndex={-1} id="history-results-title" className="history-results-heading text-xl font-semibold">Detalle de las tomas</h2>
              {history.doses.length > 0 ? <p className="text-sm text-muted">Mostrando {history.doses.length} de {history.summary.total} tomas</p> : null}
            </div>
            <p className="mt-1 text-sm text-muted">De la más reciente a la más antigua, por horario programado o por fecha y hora de la toma según necesidad. Las tomas de la misma fecha y hora comparten un punto.</p>
            {history.doses.length > 0 ? <DoseHistoryList doses={history.doses} timeZone={history.timezone} /> : <div className="history-empty">
              <History size={30} aria-hidden="true" className="text-focus" />
              <h3 className="mt-3 text-lg font-semibold">{consentLimited ? 'No hay tomas guardadas para mostrar' : 'No hay tomas programadas en este período'}</h3>
              <p className="mt-2 text-muted">{consentLimited ? 'La consulta tiene las limitaciones indicadas arriba. Esto no confirma que el período no tenga tomas.' : 'Podés consultar otro período para ver sus registros.'}</p>
            </div>}
            {query.loadMoreError !== null ? <Alert tone="error" title="No pudimos cargar más tomas" className="mt-6" focusRef={moreErrorRef}>
              <p>{query.loadMoreError}</p><p>Las tomas que ya cargaste siguen disponibles.</p>
              <Button appearance="brand" variant="secondary" className="mt-3" onClick={() => loadMore(true)}>Reintentar carga</Button>
            </Alert> : query.hasMore ? <div className="history-load-more" aria-busy={query.isLoadingMore}>
              <Button appearance="brand" variant="secondary" disabled={query.isLoadingMore} onClick={() => loadMore()}>
                {query.isLoadingMore ? 'Cargando más…' : 'Cargar más'}<ChevronDown size={18} aria-hidden="true" />
              </Button>
              <p className="text-sm text-muted">Las nuevas tomas se suman a esta misma línea de tiempo.</p>
            </div> : null}
          </section>
        </> : null}
      </div>
      <footer className="agenda-footer">Los registros son autorreportes: no verifican la ingesta ni constituyen una evaluación clínica. La fecha de registro indica cuándo informaste la toma. MediTrace no realiza diagnósticos ni ajusta dosis; no sustituye la consulta profesional ni los canales de urgencia.</footer>
    </main>
  );
}
