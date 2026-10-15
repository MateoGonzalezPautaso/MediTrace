import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const REDIRECT_DELAY_SECONDS = 5;

export function RegistrationCountdown() {
  const navigate = useNavigate();
  const [secondsRemaining, setSecondsRemaining] = useState(REDIRECT_DELAY_SECONDS);

  useEffect(() => {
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
  }, [navigate]);

  return (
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
        <p className="mt-1 text-sm text-muted">También podés entrar ahora con el botón.</p>
      </div>
    </div>
  );
}
