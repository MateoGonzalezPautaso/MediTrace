import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import { useLoginForm } from '../../hooks/useLoginForm';
import type { LoginFormField } from '../../hooks/useLoginForm';
import { LoginLayout } from './LoginLayout';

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
      <LoginLayout>
        <h1 className="text-3xl font-semibold tracking-tight">Iniciá sesión</h1>
        <p role="status" className="mt-6 text-muted">
          Verificando tu sesión…
        </p>
      </LoginLayout>
    );
  }

  if (user !== null) {
    return (
      <LoginLayout>
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Tu sesión está iniciada</h1>
        <div
          ref={successRef}
          tabIndex={-1}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <Alert tone="success" title="Iniciaste sesión correctamente">
            <p>
              Estás conectado como{' '}
              <span className="font-semibold break-all">{user.email}</span>.
            </p>
          </Alert>

          <div className="mt-6 flex flex-col gap-3">
            <nav aria-label="Secciones" className="flex flex-col gap-3">
              <Button appearance="brand" asChild>
                <Link to="/medicamentos">Ir a mis medicamentos</Link>
              </Button>
              <div className="grid gap-3 sm:grid-cols-2">
                <Button appearance="brand" asChild variant="secondary">
                  <Link to="/tratamientos">Mis tratamientos</Link>
                </Button>
                <Button appearance="brand" asChild variant="secondary">
                  <Link to="/tratamientos/nuevo">Crear tratamiento</Link>
                </Button>
              </div>
              <Button appearance="brand" asChild variant="secondary">
                <Link to="/privacidad">Privacidad y consentimiento</Link>
              </Button>
            </nav>

            <Button
              appearance="brand"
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
      </LoginLayout>
    );
  }

  return (
    <LoginLayout>
      <p className="mb-5 text-xs font-semibold tracking-wide text-focus">
        BIENVENIDA A TU ESPACIO
      </p>
      <h1 id="login-titulo" className="text-3xl font-semibold tracking-tight text-ink">
        Iniciá sesión
      </h1>
      <p className="mt-5 text-base text-muted">
        Entrá para consultar tus medicamentos y tratamientos.
      </p>
      <p className="mt-2 text-sm text-muted">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <form
        noValidate
        aria-labelledby="login-titulo"
        onSubmit={(event) => void handleSubmit(event)}
        className="mt-6 flex flex-col gap-6"
      >
        <TextField
          appearance="brand"
          label="Correo electrónico"
          name="email"
          type="email"
          autoComplete="email"
          hint="Usá el correo con el que creaste tu cuenta."
          value={values.email}
          onChange={(next) => handleChange('email', next)}
          error={errors.email}
          isSubmitting={isSubmitting}
          inputRef={emailRef}
        />

        <TextField
          appearance="brand"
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

        <div aria-live="assertive" aria-atomic="true" className={formError === null ? 'sr-only' : undefined}>
          {formError !== null ? (
            <Alert tone="error" title="No pudimos iniciar sesión" className="bg-danger-surface text-danger ring-0 [&>svg]:text-danger">
              <p>{formError}</p>
            </Alert>
          ) : null}
        </div>

        <Button appearance="brand" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Iniciando sesión…' : 'Iniciar sesión'}
        </Button>
      </form>

      <div className="mt-6">
        <p className="mb-4 text-base">¿Todavía no tenés cuenta?</p>
        <Button appearance="brand" asChild variant="secondary" className="w-full">
          <Link to="/registro">Crear cuenta</Link>
        </Button>
      </div>

      <p className="mt-8 text-sm leading-relaxed text-muted">
        Al ingresar accedés a la información de tu propia cuenta. Los terceros solo
        consultan lo que autorizás. No compartas tu contraseña.
      </p>
    </LoginLayout>
  );
}
