import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useSharedSummary } from '../../hooks/useSharedSummary';
import { formatTimestamp } from '../../utils/date';
import { SummarySections } from './SummarySections';

export function SharedSummaryPage() {
  const token = useLocation().hash.slice(1);
  return <SharedSummaryContent key={token} token={token} />;
}

function SharedSummaryContent({ token }: { token: string }) {
  const { summary, error, loading, reload, valid } = useSharedSummary(token);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex, nofollow, noarchive'; document.head.append(meta);
    const referrer = document.createElement('meta');
    referrer.name = 'referrer'; referrer.content = 'no-referrer'; document.head.append(referrer);
    return () => { meta.remove(); referrer.remove(); };
  }, []);
  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content summary-page mx-auto w-full max-w-5xl px-4 py-8 focus:outline-none sm:px-8">
      <img src={logo} alt="MediTrace" className="mb-8 h-auto w-44 max-w-full" />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Resumen compartido</h1>
      <p className="mt-3 text-muted">Acceso temporal de solo lectura. Esta página no permite modificar la información.</p>
      <p className="mt-2 text-sm text-muted">Se registra la fecha y hora de cada consulta exitosa, sin tu IP ni tu identidad.</p>
      <div role="status" className="mt-6">{loading ? 'Cargando resumen…' : summary ? `Versión ${summary.version} cargada.` : ''}</div>
      {error ? <div className="mt-6 flex flex-col items-start gap-4" role="alert">
        <Alert tone="error" title={error} focusRef={errorRef} />
        {valid ? <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar</Button> : null}
      </div> : null}
      {summary ? <>
        <p className="mt-4">Versión {summary.version} · Generado el {formatTimestamp(summary.generated_at)}</p>
        <p className="mt-2 text-sm text-muted">Este acceso vence el <time dateTime={summary.expires_at}>{formatTimestamp(summary.expires_at)}</time> (zona horaria de este dispositivo).</p>
        <section className="summary-panel summary-detail-panel mt-6" aria-labelledby="shared-summary-content">
          <h2 id="shared-summary-content" className="sr-only">Contenido del resumen compartido</h2>
          <div className="summary-sections"><SummarySections content={summary} shared /></div>
        </section>
      </> : null}
      <footer className="agenda-footer"><p>MediTrace no realiza diagnósticos ni ajusta dosis. Los registros son autorreportes. Ante cualquier duda, consultá a un profesional de salud.</p></footer>
    </main>
  );
}
