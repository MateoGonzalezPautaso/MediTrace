import { ChevronDown, CircleCheck, Clock, Eye, Info, RefreshCw, UserRound } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { UseSummaryShareAccessesResult } from '../../hooks/useSummaryShareAccesses';
import type { SummaryShareAccess, SummaryShareLinkAccesses } from '../../types/summaryShare';
import { formatTimestamp } from '../../utils/date';

function accessCount(count: number): string {
  if (count === 0) return 'Sin accesos';
  return count === 1 ? '1 acceso' : `${count} accesos`;
}

function viewerName(access: SummaryShareAccess): string {
  return access.viewer_name ?? 'Sin nombre registrado';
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
  const summary = links ? `${links.length === 1 ? '1 enlace' : `${links.length} enlaces`}, ${accessCount(total).toLowerCase()} en total.` : '';

  return (
    <section className="summary-panel summary-accesses" aria-labelledby={`${id}-title`} aria-busy={isLoading}>
      <div className="summary-accesses-heading">
        <div className="summary-share-panel-heading">
          <span className="summary-section-icon"><Eye className="size-5 shrink-0" aria-hidden="true" /></span>
          <h2 id={`${id}-title`} className="text-xl font-semibold">Enlaces y accesos</h2>
        </div>
        <Button appearance="brand" variant="secondary" className="summary-compact-button" disabled={isLoading} onClick={reload}>
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          Actualizar
        </Button>
      </div>
      <div role="status" aria-atomic="true" className="mt-1 text-sm text-muted">
        {isLoading ? 'Cargando los accesos…' : summary}
      </div>

      {loadError ? (
        <div className="mt-4" role="alert">
          <Alert tone="error" title="No pudimos cargar los accesos" focusRef={errorRef}><p>{loadError}</p></Alert>
        </div>
      ) : null}

      {links && links.length === 0 ? (
        <div className="summary-empty mt-4">
          <p className="font-semibold">Todavía no creaste enlaces para esta versión.</p>
          <p className="mt-1 text-sm text-muted">Cuando alguien abra un enlace, vas a ver acá su nombre y cuándo lo abrió.</p>
        </div>
      ) : null}

      {links && links.length > 0 ? (
        <ul className="summary-share-list mt-4">
          {links.map((link, index) => <ShareLinkItem key={link.id} link={link} number={links.length - index} />)}
        </ul>
      ) : null}

      <p className="summary-accesses-note">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        <span>
          El nombre lo escribe quien abre el enlace: MediTrace no lo verifica ni guarda su IP o correo. Este registro no se
          puede modificar ni borrar.
        </span>
      </p>
    </section>
  );
}

function ShareLinkItem({ link, number }: { link: SummaryShareLinkAccesses; number: number }) {
  const active = link.status === 'active';
  const StatusIcon = active ? CircleCheck : Clock;
  const [latest] = link.accesses;
  return (
    <li className="summary-share" data-status={link.status}>
      <div className="summary-share-heading">
        <h3 className="font-semibold">Enlace {number}</h3>
        <p className="summary-share-status">
          <StatusIcon className="size-4 shrink-0" aria-hidden="true" />
          {link.status_label}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted">
        Creado el <time dateTime={link.created_at}>{formatTimestamp(link.created_at)}</time>
        <br />
        {active ? 'Vence' : 'Venció'} el <time dateTime={link.expires_at}>{formatTimestamp(link.expires_at)}</time>
      </p>

      {latest === undefined ? (
        <p className="summary-share-latest summary-share-latest-empty">
          {active ? 'Nadie abrió este enlace todavía.' : 'Nadie abrió este enlace antes de que venciera.'}
        </p>
      ) : (
        <p className="summary-share-latest">
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm text-muted">{link.access_count === 1 ? 'Único acceso' : 'Último acceso'}</span>
            <span className="summary-access-name">{viewerName(latest)}</span>
            <span className="text-sm text-muted"> · <time dateTime={latest.accessed_at}>{formatTimestamp(latest.accessed_at)}</time></span>
          </span>
        </p>
      )}

      {link.access_count > 1 ? (
        <details className="summary-access-details">
          <summary>
            Ver los {link.access_count} accesos
            <ChevronDown className="summary-access-chevron size-4 shrink-0" aria-hidden="true" />
          </summary>
          <ol className="summary-access-list" aria-label={`Accesos al enlace ${number}, del más reciente al más antiguo`}>
            {link.accesses.map((access, index) => (
              <li key={`${access.accessed_at}-${index}`} className="summary-access">
                <span className="summary-access-name">{viewerName(access)}</span>
                <time className="text-sm text-muted" dateTime={access.accessed_at}>{formatTimestamp(access.accessed_at)}</time>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </li>
  );
}
