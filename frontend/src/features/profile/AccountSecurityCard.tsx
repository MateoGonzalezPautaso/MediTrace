import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { SCANNED_ACTIVITY_EVENTS, useRecentLogins } from '../../hooks/useRecentLogins';
import { AccountActivityItem } from '../privacy/AccountActivityItem';
import { OtherSessions } from './OtherSessions';
import { PasswordChangeForm } from './PasswordChangeForm';

/** How many events the card lists; the rest are in «Actividad de tu cuenta». */
const SHOWN_EVENTS = 5;

/**
 * The password, the open sessions and the latest security events, so the person
 * can spot an access they do not recognize and act on it from the same place.
 */
export function AccountSecurityCard() {
  const { events, isLoading, loadError, reload } = useRecentLogins();
  const [sessionsRevision, setSessionsRevision] = useState(0);
  const [passwordNotice, setPasswordNotice] = useState<{ text: string; key: number } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const focusAfterRetry = useRef(false);

  useEffect(() => {
    if (isLoading || !focusAfterRetry.current) return;
    focusAfterRetry.current = false;
    if (loadError !== null) errorRef.current?.focus();
    else headingRef.current?.focus();
  }, [isLoading, loadError]);

  // The form closes after the change: the confirmation takes the focus.
  useEffect(() => {
    if (passwordNotice !== null) noticeRef.current?.focus();
  }, [passwordNotice]);

  function retry() {
    focusAfterRetry.current = true;
    reload();
  }

  function handlePasswordChanged(closedSessions: number) {
    const text = closedSessions === 0
      ? 'No había otras sesiones abiertas.'
      : `También cerramos ${closedSessions === 1 ? '1 sesión' : `${closedSessions} sesiones`} de otros dispositivos.`;
    setPasswordNotice((current) => ({ text, key: (current?.key ?? 0) + 1 }));
    setSessionsRevision((current) => current + 1);
    reload();
  }

  const failures = events?.filter((event) => event.outcome === 'failure').length ?? 0;

  return (
    <section className="privacy-card profile-card" aria-labelledby="perfil-seguridad">
      <h2 id="perfil-seguridad" ref={headingRef} tabIndex={-1} className="privacy-card-title focus:outline-none">Seguridad de la cuenta</h2>

      <div className="profile-subsection">
        <h3 className="font-semibold">Contraseña</h3>
        {passwordNotice !== null ? (
          <Alert tone="success" title="Cambiaste tu contraseña" focusRef={noticeRef} className="mt-3"><p>{passwordNotice.text}</p></Alert>
        ) : null}
        <PasswordChangeForm onChanged={handlePasswordChanged} />
      </div>

      <div className="profile-subsection">
        <h3 className="font-semibold">Sesiones abiertas</h3>
        <OtherSessions revision={sessionsRevision} onClosed={reload} />
      </div>

      <div className="profile-subsection">
        <h3 className="font-semibold">Actividad de seguridad</h3>
        <p className="mt-1 text-sm text-muted">
          Los inicios de sesión y los cambios de seguridad más recientes, también los que no se completaron. Si no reconocés
          alguno, cambiá tu contraseña.
        </p>

        <div aria-live="polite">
          {isLoading ? <p className="mt-3 text-muted">Cargando la actividad de seguridad…</p> : null}
        </div>

        {loadError !== null ? (
          <Alert tone="error" title="No pudimos cargar la actividad de seguridad" focusRef={errorRef} className="mt-3">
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
            <ol className="activity-list" aria-label="Actividad de seguridad reciente">
              {events.slice(0, SHOWN_EVENTS).map((event) => <AccountActivityItem key={event.id} event={event} />)}
            </ol>
          </>
        ) : null}

        <Link to="/privacidad" className="history-text-link">Ver toda la actividad en Privacidad y consentimiento</Link>
      </div>
    </section>
  );
}
