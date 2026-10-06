import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { MIN_PASSWORD_LENGTH, useRegisterForm } from '../../hooks/useRegisterForm';
import type { RegisterFormField } from '../../hooks/useRegisterForm';

export function RegisterPage() {
  const {
    values,
    errors,
    formError,
    isSubmitting,
    registeredUser,
    submitAttempt,
    firstInvalidField,
    handleChange,
    handleSubmit,
  } = useRegisterForm();

  const emailRef = useRef<HTMLInputElement>(null);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  const fieldRefs = useMemo<Record<RegisterFormField, RefObject<HTMLInputElement | null>>>(
    () => ({
      email: emailRef,
      fullName: fullNameRef,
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
    if (registeredUser !== null) {
      successRef.current?.focus();
    }
  }, [registeredUser]);

  if (registeredUser !== null) {
    return (
      <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
        <div
          ref={successRef}
          tabIndex={-1}
          className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
        >
          <Alert tone="success" title="Tu cuenta fue creada correctamente">
            <p>
              Registramos la cuenta asociada a{' '}
              <span className="font-semibold break-all">{registeredUser.email}</span>. Ya
              podés acceder a MediTrace para gestionar tus tratamientos.
            </p>
          </Alert>
        </div>
      </main>
    );
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300">
        <h1 id="registro-titulo" className="text-2xl font-bold text-slate-900">
          Crear tu cuenta
        </h1>
        <p className="mt-2 text-slate-700">
          Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
        </p>

        <form
          noValidate
          aria-labelledby="registro-titulo"
          onSubmit={(event) => void handleSubmit(event)}
          className="mt-6 flex flex-col gap-6"
        >
          <TextField
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
            hint="Usá el correo al que querés recibir avisos de tus tratamientos."
            value={values.email}
            onChange={(next) => handleChange('email', next)}
            error={errors.email}
            isSubmitting={isSubmitting}
            inputRef={emailRef}
          />

          <TextField
            label="Nombre completo"
            name="fullName"
            autoComplete="name"
            value={values.fullName}
            onChange={(next) => handleChange('fullName', next)}
            error={errors.fullName}
            isSubmitting={isSubmitting}
            inputRef={fullNameRef}
          />

          <TextField
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="new-password"
            hint={`Necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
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
            {isSubmitting ? 'Creando cuenta…' : 'Crear cuenta'}
          </Button>
        </form>
      </div>
    </main>
  );
}