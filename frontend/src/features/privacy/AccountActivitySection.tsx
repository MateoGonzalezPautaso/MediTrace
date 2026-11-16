import { useEffect, useRef } from 'react';
import { ChevronDown, ShieldAlert } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useAccountActivity } from '../../hooks/useAccountActivity';
import type { AccountActivityEvent } from '../../types/activity';
import { formatTimestamp } from '../../utils/date';

// Failure codes the backend records today; any other one falls back to the generic text.
const FAILURE_DETAILS: Record<string, string> = {
  invalid_credentials: 'No se completó: la contraseña era incorrecta.',
  account_disabled: 'No se completó: la cuenta estaba desactivada.',
  refresh_token_reused: 'Por seguridad, cerramos esa sesión.',
};

function failureDetail(event: AccountActivityEvent): string {
  return (event.reason !== null ? FAILURE_DETAILS[event.reason] : undefined) ?? 'No se completó.';
}

function eventDomId(id: string): string {
  return `actividad-${id}`;
}

export function AccountActivitySection() {
  const activity = useAccountActivity();
  const { events, isLoading, isLoadingMore, loadError, loadMoreError, hasMore } = activity;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const moreErrorRef = useRef<HTMLDivElement>(null);
  // Ids shown before «Ver más actividad»: the focus goes to the first new one.
  const shownBeforeMore = useRef<Set<string> | null>(null);
  const focusAfterRetry = useRef(false);

  useEffect(() => {
    if (isLoading || !focusAfterRetry.current) return;
    focusAfterRetry.current = false;
    if (loadError !== null) errorRef.current?.focus();
    else headingRef.current?.focus();
  }, [isLoading, loadError]);

  useEffect(() => {
    if (isLoadingMore || shownBeforeMore.current === null) return;
    const shown = shownBeforeMore.current;
    shownBeforeMore.current = null;
    if (loadMoreError !== null) {
      moreErrorRef.current?.focus();
      return;
    }
    const firstAdded = events?.find((event) => !shown.has(event.id));
    if (firstAdded) document.getElementById(eventDomId(firstAdded.id))?.focus();
    else headingRef.current?.focus();
  }, [events, isLoadingMore, loadMoreError]);

  function retry() {
    focusAfterRetry.current = true;
    activity.reload();
  }

  function loadMore(isRetry = false) {
    shownBeforeMore.current = new Set(events?.map((event) => event.id) ?? []);
    if (isRetry) activity.retryLoadMore();
    else activity.loadMore();
  }

  return (
    <section id="actividad-de-la-cuenta" className="privacy-card" aria-labelledby="activity-title">
      <h3 id="activity-title" ref={headingRef} tabIndex={-1} className="privacy-card-title">Actividad de tu cuenta</h3>
      <p className="mt-1 text-sm text-muted">
        Los inicios de sesión, también los que no se completaron, y las acciones sobre tus datos, de la más reciente
        a la más antigua. Sirve para que detectes un acceso que no reconocés. Es de solo lectura.
      </p>

      <div aria-live="polite">
        {isLoading ? <p className="mt-3 text-muted">Cargando tu actividad…</p> : null}
      </div>

      {loadError !== null ? (
        <Alert tone="error" title="No pudimos cargar tu actividad" focusRef={errorRef} className="mt-3">
          <p>{loadError}</p>
          <Button appearance="brand" variant="secondary" className="mt-3" onClick={retry}>Reintentar</Button>
        </Alert>
      ) : null}

      {events !== null && events.length === 0 ? (
        <p className="mt-3 text-muted">Todavía no hay actividad registrada.</p>
      ) : null}

      {events !== null && events.length > 0 ? (
        <ol className="activity-list" aria-label="Actividad de tu cuenta, de la más reciente a la más antigua">
          {events.map((event) => (
            <li key={event.id} id={eventDomId(event.id)} tabIndex={-1} className="activity-event" data-outcome={event.outcome}>
              <time dateTime={event.created_at} className="activity-time">{formatTimestamp(event.created_at)}</time>
              <p className="font-semibold text-ink">{event.action_label}</p>
              {event.outcome === 'failure' ? (
                <p className="activity-failure">
                  <ShieldAlert size={16} aria-hidden="true" className="shrink-0" />
                  <span>{failureDetail(event)}</span>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      {loadMoreError !== null ? (
        <Alert tone="error" title="No pudimos cargar más actividad" focusRef={moreErrorRef} className="mt-4">
          <p>{loadMoreError}</p>
          <p>La actividad que ya cargaste sigue disponible.</p>
          <Button appearance="brand" variant="secondary" className="mt-3" onClick={() => loadMore(true)}>Reintentar carga</Button>
        </Alert>
      ) : hasMore || isLoadingMore ? (
        <div className="activity-load-more" aria-busy={isLoadingMore}>
          <Button appearance="brand" variant="secondary" disabled={isLoadingMore} onClick={() => loadMore()}>
            {isLoadingMore ? 'Cargando más…' : 'Ver más actividad'}<ChevronDown size={18} aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </section>
  );
}
