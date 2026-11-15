import { ArrowLeft, CalendarClock, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useGeneratedSummary } from '../../hooks/useGeneratedSummary';
import { useSummaryShareAccesses } from '../../hooks/useSummaryShareAccesses';
import type { GeneratedSummary } from '../../types/summary';
import { formatTimestamp } from '../../utils/date';
import { parseUuidRouteId } from '../../utils/routeId';
import { CATEGORIES } from './categories';
import { SummarySections } from './SummarySections';
import { SummaryShareAccesses } from './SummaryShareAccesses';
import { SummarySharePanel } from './SummarySharePanel';

/** One immutable generated version (HU26): what it included, and when it was created. */
export function GeneratedSummaryPage() {
  const id = parseUuidRouteId(useParams<{ id: string }>().id);
  // Another version starts from scratch, without showing the previous one.
  return <GeneratedSummaryContent key={id ?? 'invalid'} id={id} />;
}

function GeneratedSummaryContent({ id }: { id: string | null }) {
  const { summary, isLoading, notFound, loadError, reload } = useGeneratedSummary(id);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const restoreHeadingFocus = useRef(false);

  const attachHeading = useCallback((heading: HTMLHeadingElement | null) => {
    headingRef.current = heading;
    if (heading && restoreHeadingFocus.current) {
      heading.focus();
      restoreHeadingFocus.current = false;
    }
  }, []);

  useEffect(() => {
    if (loadError !== null) errorRef.current?.focus();
  }, [loadError]);

  function handleReload() {
    restoreHeadingFocus.current = true;
    reload();
  }

  const isReady = summary !== null && !isLoading;

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content summary-page focus:outline-none">
      <Link to="/resumenes" className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver a resúmenes
      </Link>

      {isReady ? (
        <GeneratedSummaryDetail summary={summary} headingRef={attachHeading} />
      ) : (
        <>
          <h1 ref={attachHeading} tabIndex={-1} className="mt-6 rounded text-3xl font-semibold tracking-tight sm:text-4xl">
            Resumen generado
          </h1>
          {isLoading ? null : notFound ? (
            <div className="mt-8" role="alert">
              <Alert tone="error" title="No encontramos ese resumen.">
                <p>Puede que no exista o que sea de otra cuenta. Volvé a resúmenes para consultar las versiones disponibles.</p>
              </Alert>
            </div>
          ) : loadError !== null ? (
            <div className="mt-8 flex flex-col items-start gap-4" role="alert">
              <Alert tone="error" title="No pudimos cargar el resumen" focusRef={errorRef}>
                <p>{loadError}</p>
              </Alert>
              <Button appearance="brand" variant="secondary" onClick={handleReload}>
                <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                Reintentar
              </Button>
            </div>
          ) : null}
        </>
      )}

      <div role="status" aria-atomic="true" className={isLoading ? 'mt-8 text-muted' : 'sr-only'}>
        {isLoading ? 'Cargando el resumen generado…' : isReady ? `Resumen generado, versión ${summary.version}, cargado.` : ''}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Ante cualquier duda, consultá a un profesional de salud.</p>
      </footer>
    </main>
  );
}

function GeneratedSummaryDetail({ summary, headingRef }: {
  summary: GeneratedSummary;
  headingRef: (heading: HTMLHeadingElement | null) => void;
}) {
  const accesses = useSummaryShareAccesses(summary.id);
  const included = CATEGORIES.filter(({ key }) => summary.selection.categories[key]);
  return (
    <>
      <header className="summary-detail-header">
        <div className="summary-detail-title">
          <h1 ref={headingRef} tabIndex={-1} className="rounded text-3xl font-semibold tracking-tight sm:text-4xl">
            Resumen generado
          </h1>
          <span className="summary-version-tag">Versión {summary.version}</span>
        </div>
        <p className="summary-detail-meta">
          <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
          <span>Generado el <time dateTime={summary.generated_at}>{formatTimestamp(summary.generated_at)}</time></span>
        </p>
        <p className="summary-detail-meta">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          <span>
            Esta es una copia del resumen tal como estaba en ese momento. No cambia aunque después edites tus medicamentos
            o tratamientos.
          </span>
        </p>
        {included.length > 0 ? (
          <div className="summary-detail-includes">
            <p id="summary-detail-includes" className="text-sm font-semibold">Incluye</p>
            <ul className="summary-chip-list" role="list" aria-labelledby="summary-detail-includes">
              {included.map(({ key, label }) => <li key={key} className="summary-chip">{label}</li>)}
            </ul>
          </div>
        ) : null}
      </header>

      <div className="summary-detail-layout">
        {/* Share first, the document, then who opened the links: the reading order on a phone.
            From 64rem the document takes the left column and the other two stack on the right. */}
        <SummarySharePanel key={summary.id} summaryId={summary.id} onLinkCreated={accesses.reload} />
        <section aria-labelledby="resumen-contenido" className="summary-panel summary-detail-panel">
          <h2 id="resumen-contenido" className="sr-only">Contenido de la versión {summary.version}</h2>
          <div className="summary-sections">
            <SummarySections content={summary} />
          </div>
        </section>
        <SummaryShareAccesses accesses={accesses} />
      </div>
    </>
  );
}
