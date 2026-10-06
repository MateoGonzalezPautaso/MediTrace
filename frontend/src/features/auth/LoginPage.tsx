import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import { useLoginForm } from '../../hooks/useLoginForm';
import type { LoginFormField } from '../../hooks/useLoginForm';

export function LoginPage() {
  const { user, status, logout } = useAuth();
  const {
    values,
    errors,
    formError,
    isSubmitting,
    submitAttempt,
    firstInvalidField,
    handleChange,
    handleSubmit,
  } = useLoginForm();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  const fieldRefs = useMemo<Record<LoginFormField, RefObject<HTMLInputElement | null>>>(
    () => ({
      email: emailRef,
      password: passwordRef,
    }),
    [],
  );

  useEffect(() => {
    if (firstInvalidField === null) {
      return;
    }
    fieldRefs[firstInvalidField].current?.focus();
  }, [fieldRefs, firstInvalidField, submitAttempt]);

  useEffect(() => {
    if (status === 'authenticated' && user !== null) {
      successRef.current?.focus();
    }
  }, [status, user]);

  if (status === 'restoring') {
    return (
      <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
        <p aria-live="polite" className="text-slate-700">
          Verificando tu sesión…
        </p>
      </main>
    );
  }

  if (user !== null) {
    return (
      <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
        <div
          ref={successRef}
          tabIndex={-1}
          className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
        >
          <Alert tone="success" title="Iniciaste sesión correctamente">
            <p>
              Estás conectado como{' '}
              <span className="font-semibold break-all">{user.email}</span>.
            </p>
          </Alert>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/medicamentos">Ir a mis medicamentos</Link>
            </Button>

            <Button asChild variant="secondary">
              <Link to="/privacidad">Privacidad y consentimiento</Link>
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={isLoggingOut}
              onClick={() => {
                setIsLoggingOut(true);
                void logout().finally(() => setIsLoggingOut(false));
              }}
            >
              {isLoggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300">
        <h1 id="login-titulo" className="text-2xl font-bold text-slate-900">
          Iniciar sesión
        </h1>
        <p className="mt-2 text-slate-700">
          Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
        </p>

        <form
          noValidate
          aria-labelledby="login-titulo"
          onSubmit={(event) => void handleSubmit(event)}
          className="mt-6 flex flex-col gap-6"
        >
          <TextField
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(next) => handleChange('email', next)}
            error={errors.email}
            isSubmitting={isSubmitting}
            inputRef={emailRef}
          />

          <TextField
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="current-password"
            value={values.password}
            onChange={(next) => handleChange('password', next)}
            error={errors.password}
            isSubmitting={isSubmitting}
            inputRef={passwordRef}
          />

          <div aria-live="assertive">
            {formError !== null ? <Alert tone="error" title={formError} /> : null}
          </div>

          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Iniciando sesión…' : 'Iniciar sesión'}
          </Button>

          <p className="text-slate-700">
            ¿No tenés una cuenta?{' '}
            <Link
              to="/registro"
              className="rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
            >
              Creá una cuenta
            </Link>
            .
          </p>
        </form>
      </div>
    </main>
  );
}
