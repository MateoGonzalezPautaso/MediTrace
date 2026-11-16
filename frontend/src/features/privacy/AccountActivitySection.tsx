import { useEffect, useRef, useState } from 'react';
import { History } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useAccountActivity } from '../../hooks/useAccountActivity';
import { AccountActivityDialog } from './AccountActivityDialog';
import { AccountActivityItem } from './AccountActivityItem';

/** How many events the card shows; the rest are read in the dialog. */
const ACTIVITY_PREVIEW_SIZE = 5;

export function AccountActivitySection() {
  const activity = useAccountActivity();
  const { events, isLoading, isLoadingMore, loadError, loadMoreError, hasMore } = activity;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const focusAfterRetry = useRef(false);

  useEffect(() => {
    if (isLoading || !focusAfterRetry.current) return;
    focusAfterRetry.current = false;
    if (loadError !== null) errorRef.current?.focus();
    else headingRef.current?.focus();
  }, [isLoading, loadError]);

  function retry() {
    focusAfterRetry.current = true;
    activity.reload();
  }

  function loadMore(isRetry: boolean) {
    if (isRetry) activity.retryLoadMore();
    else activity.loadMore();
  }

  const preview = events?.slice(0, ACTIVITY_PREVIEW_SIZE) ?? [];
  const hasHiddenEvents = events !== null && (events.length > ACTIVITY_PREVIEW_SIZE || hasMore);

  return (
    <section id="actividad-de-la-cuenta" className="privacy-card" aria-labelledby="activity-title">
      <h3 id="activity-title" ref={headingRef} tabIndex={-1} className="privacy-card-title">Actividad de tu cuenta</h3>
      <p className="mt-1 text-sm text-muted">
        Los inicios de sesión, también los que no se completaron, y las acciones sobre tus datos. Sirve para que
        detectes un acceso que no reconocés. Es de solo lectura.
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

      {preview.length > 0 ? (
        <ol className="activity-list" aria-label="Actividad más reciente de tu cuenta">
          {preview.map((event) => <AccountActivityItem key={event.id} event={event} />)}
        </ol>
      ) : null}

      {hasHiddenEvents ? (
        <div className="activity-more">
          <p className="text-sm text-muted">Mostramos los {ACTIVITY_PREVIEW_SIZE} eventos más recientes.</p>
          <Button appearance="brand" variant="secondary" aria-haspopup="dialog" onClick={() => setIsDialogOpen(true)}>
            <History size={18} aria-hidden="true" />Ver toda la actividad
          </Button>
        </div>
      ) : null}

      {isDialogOpen && events !== null ? (
        <AccountActivityDialog events={events} hasMore={hasMore} isLoadingMore={isLoadingMore} loadMoreError={loadMoreError}
          onLoadMore={loadMore} onClose={() => setIsDialogOpen(false)} />
      ) : null}
    </section>
  );
}
