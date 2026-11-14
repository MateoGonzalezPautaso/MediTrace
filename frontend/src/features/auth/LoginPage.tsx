import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useLoginForm } from '../../hooks/useLoginForm';
import type { LoginFormField } from '../../hooks/useLoginForm';
import { getInvitedEmail, getLoginDestination } from '../../utils/authNavigation';
import { AuthLayout } from './AuthLayout';

export function LoginPage() {
  const { status, accountDeleted } = useAuth();
  const location = useLocation();
  const invitedEmail = getInvitedEmail(location.state);
  const {
    values,
    errors,
    formError,
    isSubmitting,
    submitAttempt,
    failedSubmitCount,
    firstInvalidField,
    handleChange,
    handleSubmit,
  } = useLoginForm(invitedEmail ?? '');
  const formErrorRef = useFocusOnFailure(failedSubmitCount);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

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

  if (status === 'restoring') {
    return (
      <AuthLayout>
        <h1 className="text-3xl font-semibold tracking-tight">Iniciá sesión</h1>
        <p role="status" className="mt-6 text-muted">
          Verificando tu sesión…
        </p>
      </AuthLayout>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to={getLoginDestination(location.state)} replace />;
  }

  return (
    <AuthLayout>
      <p className="mb-5 text-xs font-semibold tracking-wide text-focus uppercase">
        Bienvenida a tu espacio
      </p>
      <h1 id="login-titulo" className="text-3xl font-semibold tracking-tight text-ink">
        Iniciá sesión
      </h1>
      <p className="mt-5 text-base text-muted">
        Entrá para consultar tus medicamentos y tratamientos.
      </p>
      <p className="mt-2 text-sm text-muted">
        Los campos marcados con <span aria-hidden="true">*</span><span className="sr-only">un asterisco</span> son obligatorios.
      </p>
      {accountDeleted ? <div className="mt-6" role="status"><Alert tone="success" title="Cuenta eliminada"><p>Eliminamos tu cuenta y los datos asociados. Ya no podés iniciar sesión con esa cuenta.</p></Alert></div> : null}
      {invitedEmail !== null ? (
        <div className="mt-6">
          <Alert tone="info" title="Te invitaron a ser cuidador">
            <p>
              La invitación es para {invitedEmail}. Iniciá sesión con esa cuenta para verla o, si todavía no la tenés,
              creala con ese mismo correo.
            </p>
          </Alert>
        </div>
      ) : null}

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
            <Alert
              tone="error"
              title="No pudimos iniciar sesión"
              focusRef={formErrorRef}
              className="bg-danger-surface text-danger ring-0 focus-visible:outline-focus [&>svg]:text-danger"
            >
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
          <Link to="/registro" state={location.state}>Crear cuenta</Link>
        </Button>
      </div>

      <p className="mt-8 text-sm leading-relaxed text-muted">
        Al ingresar accedés a la información de tu propia cuenta. Los terceros solo
        consultan lo que autorizás. No compartas tu contraseña.
      </p>
    </AuthLayout>
  );
}
