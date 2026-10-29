import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../services/errors';
import { confirmReminderEmail } from '../../services/reminderService';
import { AuthLayout } from '../auth/AuthLayout';

type Result = { kind: 'loading' } | { kind: 'confirmed'; email: string } | { kind: 'failed'; message: string };

const MISSING_TOKEN = 'El enlace está incompleto. Abrilo de nuevo desde el correo o pedí uno nuevo desde Configuración y privacidad.';

/**
 * Página del enlace que confirma el correo de los recordatorios (HU11). Es pública:
 * el correo se puede abrir en otro dispositivo, sin la sesión iniciada.
 */
export function ConfirmEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const { status } = useAuth();
  const [result, setResult] = useState<Result>(token === '' ? { kind: 'failed', message: MISSING_TOKEN } : { kind: 'loading' });
  // El código sirve una sola vez: StrictMode monta dos veces y no tiene que gastarlo dos.
  const sent = useRef(false);

  useEffect(() => {
    if (token === '' || sent.current) return;
    sent.current = true;
    confirmReminderEmail(token)
      .then((confirmed) => setResult({ kind: 'confirmed', email: confirmed.email }))
      .catch((error: unknown) => setResult({ kind: 'failed', message: extractErrorMessage(error) }));
  }, [token]);

  const next = status === 'authenticated'
    ? { to: '/privacidad', label: 'Ir a Configuración y privacidad' }
    : { to: '/login', label: 'Ir a iniciar sesión' };

  return (
    <AuthLayout>
      <h1 className="text-3xl font-semibold tracking-tight">Confirmar el correo de los recordatorios</h1>
      <div className="mt-6" aria-live="polite">
        {result.kind === 'loading' ? <p role="status">Confirmando tu correo…</p> : null}
        {result.kind === 'confirmed' ? (
          <Alert tone="success" title="Listo, confirmaste tu correo">
            <p>Desde ahora los recordatorios de tus tomas también llegan a {result.email}.</p>
          </Alert>
        ) : null}
        {result.kind === 'failed' ? (
          <Alert tone="error" title="No pudimos confirmar el correo">
            <p>{result.message}</p>
          </Alert>
        ) : null}
      </div>
      {result.kind !== 'loading' ? (
        <p className="mt-6"><Link to={next.to} className="inline-flex min-h-11 items-center rounded font-semibold text-focus underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">{next.label}</Link></p>
      ) : null}
    </AuthLayout>
  );
}
