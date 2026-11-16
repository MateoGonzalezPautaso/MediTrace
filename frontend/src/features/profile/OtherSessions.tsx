import { LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { closeOtherSessions, getSessionsSummary } from '../../services/accountService';
import { extractErrorMessage } from '../../services/errors';

function sessionsText(count: number): string {
  return count === 1 ? '1 sesión abierta en otro dispositivo o navegador' : `${count} sesiones abiertas en otros dispositivos o navegadores`;
}

interface OtherSessionsProps {
  /** Grows when something else closed sessions (a password change): the count is read again. */
  revision: number;
  onClosed: () => void;
}

/**
 * How many other sessions are open, and a way to close them after a confirmation.
 * The API only counts them: it keeps no device names, so none are listed.
 */
export function OtherSessions({ revision, onClosed }: OtherSessionsProps) {
  const [count, setCount] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [failureCount, setFailureCount] = useState(0);
  const alertRef = useFocusOnFailure(failureCount);
  const openRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusAfter = useRef<'open' | 'status' | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSessionsSummary()
      .then((summary) => {
        if (!cancelled) {
          setCount(summary.other_sessions);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      });
    return () => { cancelled = true; };
  }, [revision]);

  useEffect(() => {
    if (isConfirming) confirmRef.current?.focus();
    else if (focusAfter.current === 'open') openRef.current?.focus();
    else if (focusAfter.current === 'status') statusRef.current?.focus();
    focusAfter.current = null;
  }, [isConfirming]);

  function cancel() {
    focusAfter.current = 'open';
    setIsConfirming(false);
  }

  async function confirm() {
    setIsClosing(true);
    setCloseError(null);
    try {
      const result = await closeOtherSessions();
      setCount(0);
      setStatus(result.closed_sessions === 1 ? 'Cerramos 1 sesión.' : `Cerramos ${result.closed_sessions} sesiones.`);
      // The button that opened the confirmation is gone with nothing left to close.
      focusAfter.current = 'status';
      setIsConfirming(false);
      onClosed();
    } catch (error: unknown) {
      setCloseError(extractErrorMessage(error));
      setFailureCount((current) => current + 1);
    } finally {
      setIsClosing(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !isClosing) {
      event.preventDefault();
      cancel();
    }
  }

  return (
    <div className="profile-sessions">
      {loadError !== null ? <p className="mt-2 text-muted">No pudimos saber cuántas sesiones tenés abiertas. {loadError}</p> : null}
      {count === null && loadError === null ? <p className="mt-2 text-muted">Buscando tus sesiones…</p> : null}
      {count === 0 ? <p className="mt-2">No tenés sesiones abiertas en otros dispositivos.</p> : null}
      {count !== null && count > 0 ? (
        <>
          <p className="mt-2">Tenés {sessionsText(count)}.</p>
          {isConfirming ? (
            <div className="profile-confirm" role="group" aria-labelledby="cerrar-sesiones-titulo" onKeyDown={handleKeyDown}>
              <p id="cerrar-sesiones-titulo" className="font-semibold">¿Cerrar {count === 1 ? 'esa sesión' : `esas ${count} sesiones`}?</p>
              <p className="mt-1 text-sm">
                Esos dispositivos ya no van a poder renovar la sesión y en unos minutos van a tener que volver a iniciarla.
                Esta sesión sigue abierta.
              </p>
              {closeError !== null ? (
                <Alert tone="error" title="No pudimos cerrar las sesiones" focusRef={alertRef} className="mt-3"><p>{closeError}</p></Alert>
              ) : null}
              <div className="profile-inline-actions">
                <Button ref={confirmRef} appearance="brand" disabled={isClosing} onClick={() => void confirm()}>
                  {isClosing ? 'Cerrando…' : 'Cerrar las sesiones'}
                </Button>
                <Button appearance="brand" variant="secondary" disabled={isClosing} onClick={cancel}>Cancelar</Button>
              </div>
            </div>
          ) : (
            <Button ref={openRef} appearance="brand" variant="secondary" className="mt-3" onClick={() => { setStatus(''); setIsConfirming(true); }}>
              <LogOut size={18} aria-hidden="true" />Cerrar las otras sesiones
            </Button>
          )}
        </>
      ) : null}
      <p ref={statusRef} role="status" tabIndex={-1} className="profile-status focus:outline-none">{status}</p>
    </div>
  );
}
