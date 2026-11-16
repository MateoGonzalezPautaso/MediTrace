import { ChevronDown, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { AccountActivityEvent } from '../../types/activity';
import { AccountActivityItem } from './AccountActivityItem';

interface AccountActivityDialogProps {
  events: AccountActivityEvent[];
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;
  onLoadMore: (isRetry: boolean) => void;
  onClose: () => void;
}

function eventDomId(id: string): string {
  return `actividad-completa-${id}`;
}

/**
 * The whole account activity, over the page. Only the list scrolls: the title
 * and «Cerrar» stay in view, and the page behind does not move.
 */
export function AccountActivityDialog({
  events, hasMore, isLoadingMore, loadMoreError, onLoadMore, onClose,
}: AccountActivityDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const moreErrorRef = useRef<HTMLDivElement>(null);
  // Ids shown before «Ver más actividad»: the focus goes to the first new one.
  const shownBeforeMore = useRef<Set<string> | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    // The list takes the focus: the arrow keys scroll it right away.
    listRef.current?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (isLoadingMore || shownBeforeMore.current === null) return;
    const shown = shownBeforeMore.current;
    shownBeforeMore.current = null;
    if (loadMoreError !== null) {
      moreErrorRef.current?.focus();
      return;
    }
    const firstAdded = events.find((event) => !shown.has(event.id));
    if (firstAdded) document.getElementById(eventDomId(firstAdded.id))?.focus();
    else listRef.current?.focus();
  }, [events, isLoadingMore, loadMoreError]);

  function loadMore(isRetry = false) {
    shownBeforeMore.current = new Set(events.map((event) => event.id));
    onLoadMore(isRetry);
  }

  return (
    <dialog ref={dialogRef} className="activity-dialog" aria-labelledby="activity-dialog-title"
      aria-describedby="activity-dialog-help"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          onClose();
        }
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <div className="activity-dialog-heading">
        <div>
          <h2 id="activity-dialog-title" className="text-xl font-semibold">Actividad de tu cuenta</h2>
          <p id="activity-dialog-help" className="mt-1 text-sm text-muted">De la más reciente a la más antigua. Es de solo lectura.</p>
        </div>
        <Button appearance="brand" variant="secondary" className="w-11 min-w-11 p-2" aria-label="Cerrar la actividad de tu cuenta"
          onClick={onClose}><X size={20} aria-hidden="true" /></Button>
      </div>

      {/* The scrolling list is focusable so the keyboard can scroll it, and it has a name. */}
      <div ref={listRef} role="region" aria-label="Toda la actividad de tu cuenta (desplazable)" tabIndex={0} className="activity-dialog-body">
        <ol className="activity-list" aria-label="Actividad de tu cuenta, de la más reciente a la más antigua">
          {events.map((event) => <AccountActivityItem key={event.id} event={event} id={eventDomId(event.id)} />)}
        </ol>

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
        ) : <p className="activity-end">No hay actividad más antigua.</p>}
      </div>
    </dialog>
  );
}
