import { Ban, ChevronDown, CircleCheck, Clock, Eye, Info, Link2Off, RefreshCw, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import type { UseSummaryShareAccessesResult } from '../../hooks/useSummaryShareAccesses';
import { extractErrorMessage } from '../../services/errors';
import type { SummaryShareAccess, SummaryShareLinkAccesses } from '../../types/summaryShare';
import { formatTimestamp } from '../../utils/date';

// The status is said with an icon and the API's text, never with color alone.
const STATUS_ICONS = { active: CircleCheck, revoked: Ban, expired: Clock } as const;

const NOBODY_OPENED = {
  active: 'Nadie abrió este enlace todavía.',
  revoked: 'Nadie abrió este enlace antes de que lo revocaras.',
  expired: 'Nadie abrió este enlace antes de que venciera.',
} as const;

function accessCount(count: number): string {
  if (count === 0) return 'Sin accesos';
  return count === 1 ? '1 acceso' : `${count} accesos`;
}

function viewerName(access: SummaryShareAccess): string {
  return access.viewer_name ?? 'Sin nombre registrado';
}

/**
 * HU29: when each link of this version was opened, and the name the reader typed.
 * The accesses are read-only: there is nothing to edit or delete here, by design.
 * HU28: an active link can be revoked; it stops opening and keeps its accesses.
 */
export function SummaryShareAccesses({ accesses }: { accesses: UseSummaryShareAccessesResult }) {
  const { links, isLoading, loadError, reload, revoke } = accesses;
  const [notice, setNotice] = useState<string | null>(null);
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
        <Button appearance="brand" variant="secondary" className="summary-compact-button" disabled={isLoading} onClick={() => { setNotice(null); reload(); }}>
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          Actualizar
        </Button>
      </div>
      <div role="status" aria-atomic="true" className="mt-1 text-sm text-muted">
        {isLoading ? 'Cargando los accesos…' : [summary, notice].filter(Boolean).join(' ')}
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
          {links.map((link, index) => (
            <ShareLinkItem
              key={link.id}
              link={link}
              number={links.length - index}
              onRevoke={async (number) => {
                setNotice(null);
                await revoke(link.id);
                setNotice(`Revocaste el enlace ${number}: ya no da acceso al resumen.`);
              }}
            />
          ))}
        </ul>
      ) : null}

      <p className="summary-accesses-note">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        <span>
          El nombre lo escribe quien abre el enlace: MediTrace no lo verifica ni guarda su IP o correo. Este registro no se
          puede modificar ni borrar, tampoco al revocar un enlace.
        </span>
      </p>
    </section>
  );
}

interface ShareLinkItemProps {
  link: SummaryShareLinkAccesses;
  number: number;
  onRevoke: (number: number) => Promise<void>;
}

function ShareLinkItem({ link, number, onRevoke }: ShareLinkItemProps) {
  const active = link.status === 'active';
  const StatusIcon = STATUS_ICONS[link.status];
  const [latest] = link.accesses;
  const [isConfirming, setIsConfirming] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [failureCount, setFailureCount] = useState(0);
  const [revokedHere, setRevokedHere] = useState(false);
  const errorRef = useFocusOnFailure(failureCount);
  const itemRef = useRef<HTMLLIElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (isConfirming) {
      // Start on the safe option.
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="keep"]')?.focus();
    } else if (wasConfirming.current && failureCount === 0 && active) {
      // Closed without revoking: back to the button that opened it.
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="revoke"]')?.focus();
    }
    wasConfirming.current = isConfirming;
  }, [isConfirming, failureCount, active]);

  // Revoked: the button is gone, so the focus goes to the link it belonged to.
  useEffect(() => { if (revokedHere) headingRef.current?.focus(); }, [revokedHere]);

  async function confirmRevoke() {
    setIsWorking(true);
    setActionError(null);
    try {
      await onRevoke(number);
      setIsConfirming(false);
      setRevokedHere(true);
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setIsConfirming(false);
      setFailureCount((current) => current + 1);
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <li ref={itemRef} className="summary-share" data-status={link.status}>
      <div className="summary-share-heading">
        <h3 ref={headingRef} tabIndex={-1} className="rounded font-semibold">Enlace {number}</h3>
        <p className="summary-share-status">
          <StatusIcon className="size-4 shrink-0" aria-hidden="true" />
          {link.status_label}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted">
        Creado el <time dateTime={link.created_at}>{formatTimestamp(link.created_at)}</time>
        <br />
        {link.status === 'revoked' && link.revoked_at !== null ? (
          <>Revocado el <time dateTime={link.revoked_at}>{formatTimestamp(link.revoked_at)}</time></>
        ) : (
          <>{active ? 'Vence' : 'Venció'} el <time dateTime={link.expires_at}>{formatTimestamp(link.expires_at)}</time></>
        )}
      </p>

      {latest === undefined ? (
        <p className="summary-share-latest summary-share-latest-empty">{NOBODY_OPENED[link.status]}</p>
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

      <div aria-live="assertive">
        {actionError !== null ? (
          <div className="mt-3">
            <Alert tone="error" title="No pudimos revocar el enlace" focusRef={errorRef}><p>{actionError}</p></Alert>
          </div>
        ) : null}
      </div>

      {active && isConfirming ? (
        <div
          role="group"
          aria-label={`Confirmar la revocación del enlace ${number}`}
          className="summary-share-confirmation"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !isWorking) {
              event.preventDefault();
              setIsConfirming(false);
            }
          }}
        >
          <p className="font-semibold">¿Querés revocar el enlace {number}?</p>
          <p className="text-sm">
            Quien lo tenga ya no va a poder abrir el resumen. Los accesos que ya hubo siguen en este registro. Para volver a
            compartir esta versión, creá un enlace nuevo.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" data-action="keep" variant="secondary" disabled={isWorking} onClick={() => setIsConfirming(false)}>
              No, mantenerlo
            </Button>
            <Button appearance="brand" className="bg-danger hover:bg-danger" disabled={isWorking} onClick={() => void confirmRevoke()}>
              {isWorking ? 'Revocando…' : 'Sí, revocar enlace'}
            </Button>
          </div>
        </div>
      ) : active ? (
        <div className="summary-share-revoke">
          <Button
            appearance="brand"
            variant="secondary"
            data-action="revoke"
            className="summary-compact-button"
            aria-label={`Revocar enlace ${number}`}
            onClick={() => {
              setActionError(null);
              setFailureCount(0);
              setIsConfirming(true);
            }}
          >
            <Link2Off className="size-4 shrink-0" aria-hidden="true" />
            Revocar enlace
          </Button>
        </div>
      ) : null}
    </li>
  );
}
