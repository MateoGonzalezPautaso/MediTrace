import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ConsentCheckbox } from '../../components/ui/ConsentCheckbox';
import { TextField } from '../../components/ui/TextField';
import { MIN_PASSWORD_LENGTH, useRegisterForm } from '../../hooks/useRegisterForm';
import type { RegisterFormField } from '../../hooks/useRegisterForm';
import { usePrivacyNotice } from '../../hooks/usePrivacyNotice';
import { PrivacyNotice } from '../privacy/PrivacyNotice';
import { AuthLayout } from './AuthLayout';

export function RegisterPage() {
  const {
    notice,
    isLoading: isNoticeLoading,
    loadError: noticeError,
    reload: reloadNotice,
  } = usePrivacyNotice();
  const {
    values,
    errors,
    formError,
    isSubmitting,
    registeredUser,
    submitAttempt,
    firstInvalidField,
    handleChange,
    handleConsentChange,
    handleSubmit,
  } = useRegisterForm(notice?.policy_version ?? null);

  const emailRef = useRef<HTMLInputElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const passwordConfirmationRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  const fieldRefs = useMemo<Record<RegisterFormField, RefObject<HTMLInputElement | null>>>(
    () => ({
      email: emailRef,
      firstName: firstNameRef,
      lastName: lastNameRef,
      password: passwordRef,
      passwordConfirmation: passwordConfirmationRef,
      consent: consentRef,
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
    if (registeredUser !== null) {
      successRef.current?.focus();
    }
  }, [registeredUser]);

  if (registeredUser !== null) {
    return (
      <AuthLayout variant="register">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Tu cuenta está lista</h1>
        <div
          ref={successRef}
          tabIndex={-1}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <Alert tone="success" title="Tu cuenta fue creada correctamente">
            <p>
              Registramos la cuenta asociada a{' '}
              <span className="font-semibold break-all">{registeredUser.email}</span>. Ya
              podés acceder a MediTrace para gestionar tus tratamientos.
            </p>
            <p className="mt-2">
              Registramos tu aceptación de las condiciones de privacidad versión{' '}
              <span className="font-semibold">{notice?.policy_version}</span>. Guardamos
              la fecha y hora de esa aceptación; la podés consultar y revocar en cualquier
              momento desde{' '}
              <span className="font-semibold">Privacidad y consentimiento</span>.
            </p>
          </Alert>
          <Button appearance="brand" asChild className="mt-6 w-full">
            <Link to="/login">Iniciar sesión</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const cannotSubmit = isNoticeLoading || noticeError !== null;

  return (
    <AuthLayout
      variant="register"
      privacyAction={
        <a
          href="#registro-privacidad"
          className="inline-flex min-h-11 items-center rounded text-base font-medium text-on-brand underline decoration-accent underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          Leer el aviso de privacidad
        </a>
      }
    >
      <p className="mb-6 text-xs font-semibold tracking-wide text-focus">CUENTA PERSONAL</p>
      <h1 id="registro-titulo" className="text-3xl font-semibold tracking-tight text-ink">
        Creá tu cuenta
      </h1>
      <p className="mt-6 text-base text-muted">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <form
        noValidate
        aria-labelledby="registro-titulo"
        onSubmit={(event) => void handleSubmit(event)}
        className="mt-8 flex flex-col gap-6"
      >
        <div className="grid gap-6 min-[40rem]:grid-cols-2">
          <TextField
            appearance="brand"
            label="Nombre"
            name="firstName"
            autoComplete="given-name"
            value={values.firstName}
            onChange={(next) => handleChange('firstName', next)}
            error={errors.firstName}
            isSubmitting={isSubmitting}
            inputRef={firstNameRef}
          />
          <TextField
            appearance="brand"
            label="Apellido"
            name="lastName"
            autoComplete="family-name"
            value={values.lastName}
            onChange={(next) => handleChange('lastName', next)}
            error={errors.lastName}
            isSubmitting={isSubmitting}
            inputRef={lastNameRef}
          />
        </div>

        <TextField
          appearance="brand"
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

        <div className="grid gap-6 min-[40rem]:grid-cols-2">
          <TextField
            appearance="brand"
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="new-password"
            hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
            value={values.password}
            onChange={(next) => handleChange('password', next)}
            error={errors.password}
            isSubmitting={isSubmitting}
            inputRef={passwordRef}
          />
          <TextField
            appearance="brand"
            label="Repetir contraseña"
            name="passwordConfirmation"
            type="password"
            autoComplete="new-password"
            passwordVisibilityLabel="confirmación de contraseña"
            value={values.passwordConfirmation}
            onChange={(next) => handleChange('passwordConfirmation', next)}
            error={errors.passwordConfirmation}
            isSubmitting={isSubmitting}
            inputRef={passwordConfirmationRef}
          />
        </div>

        <section
          id="registro-privacidad"
          aria-label="Condiciones de privacidad"
          tabIndex={-1}
          className="scroll-mt-6 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <div role="status" aria-atomic="true">
            {isNoticeLoading ? (
              <p className="text-muted">Cargando las condiciones de privacidad…</p>
            ) : null}
            {noticeError !== null ? (
              <Alert tone="error" title="No pudimos cargar las condiciones" className="bg-danger-surface text-danger ring-0 [&>svg]:text-danger">
                <p>{noticeError}</p>
              </Alert>
            ) : null}
          </div>
          {noticeError !== null ? (
            <Button appearance="brand" variant="secondary" className="mt-3" onClick={reloadNotice}>
              Reintentar
            </Button>
          ) : null}
          {notice !== null ? (
            <PrivacyNotice notice={notice} appearance="brand" heading="Antes de aceptar: qué datos tratamos y para qué" />
          ) : null}
        </section>

        {notice !== null ? (
          <>
            <ConsentCheckbox
              checked={values.consent}
              onChange={handleConsentChange}
              policyVersion={notice.policy_version}
              error={errors.consent}
              disabled={isSubmitting}
              inputRef={consentRef}
            />
            <Alert tone="info" title="Tu aceptación se registra al crear la cuenta" className="bg-brand/5 text-ink ring-0 [&>svg]:text-ink">
              <p>
                Se guardarán la fecha y hora de aceptación y la versión {notice.policy_version} de
                estas condiciones. Todavía no otorgaste tu consentimiento.
              </p>
            </Alert>
          </>
        ) : null}

        <div aria-live="assertive" aria-atomic="true" className={formError === null ? 'sr-only' : undefined}>
          {formError !== null ? (
            <Alert tone="error" title="No pudimos crear la cuenta" className="bg-danger-surface text-danger ring-0 [&>svg]:text-danger">
              <p>{formError}</p>
            </Alert>
          ) : null}
        </div>

        <Button appearance="brand" type="submit" disabled={isSubmitting || cannotSubmit}>
          {isSubmitting ? 'Creando cuenta…' : 'Crear cuenta'}
        </Button>
      </form>

      <p className="mt-6 text-sm leading-relaxed text-muted">
        Para crear la cuenta, completá los datos obligatorios y aceptá el consentimiento.
        Podés consultarlo y revocarlo desde Privacidad y consentimiento al iniciar sesión.
      </p>
      <Link
        to="/login"
        className="mt-5 inline-flex min-h-11 items-center rounded text-sm font-semibold text-focus underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
      >
        Ya tengo cuenta · Iniciar sesión
      </Link>
    </AuthLayout>
  );
}
