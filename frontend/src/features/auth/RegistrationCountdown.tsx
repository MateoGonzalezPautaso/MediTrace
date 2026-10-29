import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Button } from '../../components/ui/Button';

// WCAG 2.2.1: at least 20 seconds, enough to hear the message and reach «Quedarme».
export const REDIRECT_DELAY_SECONDS = 20;

/**
 * After a registration: goes to login after twenty seconds, unless the person stops
 * it to keep reading (WCAG 2.2.1). The login link is always there to go earlier.
 */
export function RegistrationCountdown() {
  const navigate = useNavigate();
  const [secondsRemaining, setSecondsRemaining] = useState(REDIRECT_DELAY_SECONDS);
  const [isStopped, setIsStopped] = useState(false);
  const loginRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (isStopped) return undefined;
    const deadline = Date.now() + REDIRECT_DELAY_SECONDS * 1000;
    const intervalId = window.setInterval(() => {
      setSecondsRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    const timeoutId = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, REDIRECT_DELAY_SECONDS * 1000);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [navigate, isStopped]);

  function stay() {
    setIsStopped(true);
    // The button goes away: the focus moves to the only action left.
    loginRef.current?.focus();
  }

  return (
    <>
      {isStopped ? null : (
        <div className="mt-6 flex flex-wrap items-center gap-4 text-ink">
          <div aria-hidden="true" className="relative grid size-16 shrink-0 place-items-center">
            <svg viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90" fill="none">
              <circle cx="32" cy="32" r="28" strokeWidth="4" className="stroke-agenda-border" />
              <circle
                cx="32"
                cy="32"
                r="28"
                pathLength="1"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="1"
                strokeDashoffset={1 - secondsRemaining / REDIRECT_DELAY_SECONDS}
                className="registration-countdown-ring stroke-focus"
                style={{ animationDuration: `${REDIRECT_DELAY_SECONDS}s` }}
              />
            </svg>
            <span className="text-xl font-semibold tabular-nums">{secondsRemaining}</span>
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <p role="timer" aria-live="off" className="font-semibold">
              Te llevamos a iniciar sesión en {secondsRemaining}{' '}
              {secondsRemaining === 1 ? 'segundo' : 'segundos'}.
            </p>
            <p className="mt-1 text-sm text-muted">Si necesitás más tiempo para leer, podés quedarte en esta página.</p>
          </div>
          <Button appearance="brand" variant="secondary" className="w-full" onClick={stay}>
            Quedarme en esta página
          </Button>
        </div>
      )}
      <p role="status" className={isStopped ? 'mt-6 text-sm text-muted' : 'sr-only'}>
        {isStopped ? 'Te quedás en esta página. Entrá cuando quieras con «Iniciar sesión».' : ''}
      </p>
      <Button appearance="brand" asChild className="mt-6 w-full">
        <Link ref={loginRef} to="/login">Iniciar sesión</Link>
      </Button>
    </>
  );
}
