import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { MAX_VIEWER_NAME_LENGTH, useSharedSummary } from '../../hooks/useSharedSummary';
import { formatTimestamp } from '../../utils/date';
import { SummarySections } from './SummarySections';

export function SharedSummaryPage() {
  const token = useLocation().hash.slice(1);
  return <SharedSummaryContent key={token} token={token} />;
}

function SharedSummaryContent({ token }: { token: string }) {
  const shared = useSharedSummary(token);
  const { summary, error, loading, reload, valid, viewerName } = shared;
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex, nofollow, noarchive'; document.head.append(meta);
    const referrer = document.createElement('meta');
    referrer.name = 'referrer'; referrer.content = 'no-referrer'; document.head.append(referrer);
    return () => { meta.remove(); referrer.remove(); };
  }, []);
  const asksName = valid && viewerName === null;
  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content summary-page mx-auto w-full max-w-5xl px-4 py-8 focus:outline-none sm:px-8">
      <img src={logo} alt="MediTrace" className="mb-8 h-auto w-44 max-w-full" />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Resumen compartido</h1>
      <p className="mt-3 text-muted">Acceso temporal de solo lectura. Esta página no permite modificar la información.</p>
      {asksName ? <ViewerNameForm shared={shared} /> : null}
      <div role="status" className="mt-6">{loading ? 'Cargando resumen…' : summary ? `Versión ${summary.version} cargada.` : ''}</div>
      {error ? <div className="mt-6 flex flex-col items-start gap-4" role="alert">
        <Alert tone="error" title={error} focusRef={errorRef} />
        {valid && viewerName !== null ? <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar</Button> : null}
      </div> : null}
      {summary ? <>
        <p className="mt-4">Versión {summary.version} · Generado el {formatTimestamp(summary.generated_at)}</p>
        <p className="mt-2 text-sm text-muted">Este acceso vence el <time dateTime={summary.expires_at}>{formatTimestamp(summary.expires_at)}</time> (zona horaria de este dispositivo).</p>
        <p className="mt-2 text-sm text-muted">Esta consulta quedó registrada a nombre de «{viewerName}».</p>
        <section className="summary-panel summary-detail-panel mt-6" aria-labelledby="shared-summary-content">
          <h2 id="shared-summary-content" className="sr-only">Contenido del resumen compartido</h2>
          <div className="summary-sections"><SummarySections content={summary} shared /></div>
        </section>
      </> : null}
      <footer className="agenda-footer"><p>MediTrace no realiza diagnósticos ni ajusta dosis. Los registros son autorreportes. Ante cualquier duda, consultá a un profesional de salud.</p></footer>
    </main>
  );
}

/** HU29: the reader says who they are before the summary is shown and the access recorded. */
function ViewerNameForm({ shared }: { shared: ReturnType<typeof useSharedSummary> }) {
  const [name, setName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { nameError, open, clearNameError } = shared;
  // Coming back with an error from the server, the field is where to fix it.
  useEffect(() => { if (nameError) inputRef.current?.focus(); }, [nameError]);
  return (
    <section className="summary-panel mt-6" aria-labelledby="shared-summary-name-title">
      <h2 id="shared-summary-name-title" className="text-xl font-semibold">Antes de ver el resumen</h2>
      <p className="mt-2 text-sm text-muted">
        Contanos quién sos. Quien te compartió el enlace va a ver tu nombre junto a la fecha y la hora de cada consulta.
        No registramos tu IP ni tu correo.
      </p>
      <form noValidate aria-label="Identificarte para ver el resumen" className="mt-4 flex flex-col items-start gap-4"
        onSubmit={(event) => { event.preventDefault(); if (!open(name)) inputRef.current?.focus(); }}>
        <TextField appearance="brand" name="viewer_name" label="Tu nombre" autoComplete="name" value={name}
          onChange={(value) => { setName(value); clearNameError(); }} error={nameError} inputRef={inputRef}
          maxLength={MAX_VIEWER_NAME_LENGTH} hint="Por ejemplo, tu nombre y apellido, o «Dra. Ruiz»." />
        <Button appearance="brand" type="submit">Ver resumen</Button>
      </form>
    </section>
  );
}
