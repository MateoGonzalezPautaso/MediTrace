import { CircleCheck, Clock, RefreshCw, UserRound } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { UseSummaryShareAccessesResult } from '../../hooks/useSummaryShareAccesses';
import type { SummaryShareLinkAccesses } from '../../types/summaryShare';
import { formatTimestamp } from '../../utils/date';

function accessCount(count: number): string {
  if (count === 0) return 'Sin accesos';
  return count === 1 ? '1 acceso' : `${count} accesos`;
}

/**
 * HU29: when each link of this version was opened, and the name the reader typed.
 * Read-only: there is nothing to edit or delete here, by design.
 */
export function SummaryShareAccesses({ accesses }: { accesses: UseSummaryShareAccessesResult }) {
  const { links, isLoading, loadError, reload } = accesses;
  const id = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (loadError) errorRef.current?.focus(); }, [loadError]);
  const total = links?.reduce((sum, link) => sum + link.access_count, 0) ?? 0;

  return (
    <section className="summary-panel summary-accesses mt-6" aria-labelledby={`${id}-title`} aria-busy={isLoading}>
      <div className="summary-accesses-heading">
        <h2 id={`${id}-title`} className="text-xl font-semibold">Enlaces y accesos</h2>
        <Button appearance="brand" variant="secondary" disabled={isLoading} onClick={reload}>
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          Actualizar
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted">
        Cada vez que alguien abre un enlace de esta versión queda registrado con la fecha, la hora y el nombre que escribió.
        MediTrace no verifica ese nombre ni guarda la IP ni el correo de quien lo abre. Este registro no se puede modificar
        ni borrar.
      </p>

      <div role="status" aria-atomic="true" className="mt-4 text-sm text-muted">
        {isLoading ? 'Cargando los accesos…' : links ? `${links.length === 1 ? '1 enlace' : `${links.length} enlaces`}, ${accessCount(total).toLowerCase()} en total.` : ''}
      </div>

      {loadError ? (
        <div className="mt-4 flex flex-col items-start gap-4" role="alert">
          <Alert tone="error" title="No pudimos cargar los accesos" focusRef={errorRef}><p>{loadError}</p></Alert>
        </div>
      ) : null}

      {links && links.length === 0 ? (
        <div className="summary-empty mt-4">
          <p className="font-semibold">Todavía no creaste enlaces para esta versión.</p>
          <p className="mt-1 text-sm text-muted">Cuando crees uno y alguien lo abra, vas a ver acá cuándo y con qué nombre.</p>
        </div>
      ) : null}

      {links && links.length > 0 ? (
        <ul className="summary-share-list mt-4">
          {links.map((link, index) => <ShareLinkItem key={link.id} link={link} number={links.length - index} />)}
        </ul>
      ) : null}
    </section>
  );
}

function ShareLinkItem({ link, number }: { link: SummaryShareLinkAccesses; number: number }) {
  const id = useId();
  const active = link.status === 'active';
  const StatusIcon = active ? CircleCheck : Clock;
  return (
    <li className="summary-share" data-status={link.status}>
      <div className="summary-share-heading">
        <h3 id={`${id}-title`} className="font-semibold">Enlace {number}</h3>
        <p className="summary-share-status">
          <StatusIcon className="size-4 shrink-0" aria-hidden="true" />
          {link.status_label}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted">
        Creado el <time dateTime={link.created_at}>{formatTimestamp(link.created_at)}</time>
        {' · '}{active ? 'Vence' : 'Venció'} el <time dateTime={link.expires_at}>{formatTimestamp(link.expires_at)}</time>
      </p>
      <p className="mt-3 font-semibold">{accessCount(link.access_count)}</p>
      {link.accesses.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{active ? 'Nadie abrió este enlace todavía.' : 'Nadie abrió este enlace antes de que venciera.'}</p>
      ) : (
        <ol className="summary-access-list mt-2" aria-label={`Accesos al enlace ${number}, del más reciente al más antiguo`}>
          {link.accesses.map((access, index) => (
            <li key={`${access.accessed_at}-${index}`} className="summary-access">
              <UserRound className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="summary-access-name">{access.viewer_name ?? 'Sin nombre registrado'}</span>
                <span className="text-sm text-muted"> · <time dateTime={access.accessed_at}>{formatTimestamp(access.accessed_at)}</time></span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
