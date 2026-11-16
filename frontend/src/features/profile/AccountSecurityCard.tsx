import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { SCANNED_ACTIVITY_EVENTS, useRecentLogins } from '../../hooks/useRecentLogins';
import { AccountActivityItem } from '../privacy/AccountActivityItem';

/** How many sign-ins the card lists; the rest are in «Actividad de tu cuenta». */
const SHOWN_SIGN_INS = 5;

/**
 * The latest sign-ins, so the person can spot one they do not recognize. Failed
 * attempts are counted and keep the same wording as «Actividad de tu cuenta».
 * It only informs: changing the password or closing other sessions does not exist yet.
 */
export function AccountSecurityCard() {
  const { events, isLoading, loadError, reload } = useRecentLogins();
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
    reload();
  }

  const failures = events?.filter((event) => event.outcome === 'failure').length ?? 0;

  return (
    <section className="privacy-card profile-card" aria-labelledby="perfil-seguridad">
      <h2 id="perfil-seguridad" ref={headingRef} tabIndex={-1} className="privacy-card-title focus:outline-none">Seguridad de la cuenta</h2>
      <p className="mt-1 text-sm text-muted">
        Los inicios de sesión más recientes, también los que no se completaron. Si no reconocés alguno, revisá toda la actividad de tu cuenta.
      </p>

      <div aria-live="polite">
        {isLoading ? <p className="mt-3 text-muted">Cargando los inicios de sesión…</p> : null}
      </div>

      {loadError !== null ? (
        <Alert tone="error" title="No pudimos cargar los inicios de sesión" focusRef={errorRef} className="mt-3">
          <p>{loadError}</p>
          <Button appearance="brand" variant="secondary" className="mt-3" onClick={retry}>Reintentar</Button>
        </Alert>
      ) : null}

      {events !== null && events.length === 0 ? (
        <p className="mt-3 text-muted">No hay inicios de sesión entre los últimos {SCANNED_ACTIVITY_EVENTS} registros de tu actividad.</p>
      ) : null}

      {events !== null && events.length > 0 ? (
        <>
          <p className="profile-security-summary" data-failures={failures > 0 ? 'yes' : 'no'}>
            {failures > 0
              ? <ShieldAlert size={18} aria-hidden="true" className="shrink-0" />
              : <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />}
            <span>
              {failures === 0 && 'Ningún intento sin completar entre tus registros recientes.'}
              {failures === 1 && '1 intento sin completar entre tus registros recientes.'}
              {failures > 1 && `${failures} intentos sin completar entre tus registros recientes.`}
            </span>
          </p>
          <ol className="activity-list" aria-label="Inicios de sesión recientes">
            {events.slice(0, SHOWN_SIGN_INS).map((event) => <AccountActivityItem key={event.id} event={event} />)}
          </ol>
        </>
      ) : null}

      <Link to="/privacidad" className="history-text-link">Ver toda la actividad en Privacidad y consentimiento</Link>
    </section>
  );
}
