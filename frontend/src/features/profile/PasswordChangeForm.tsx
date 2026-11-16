import { KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { changePassword } from '../../services/accountService';
import { extractErrorMessage, extractValidationIssues, fieldErrorsFromIssues, issueRootField } from '../../services/errors';
import { MAX_PASSWORD_BYTES, PASSWORD_TOO_LONG_MESSAGE, utf8ByteLength } from '../../utils/credentials';

type Field = 'current' | 'next' | 'confirmation';
const MIN_PASSWORD_LENGTH = 8;
const FIELD_ORDER: Field[] = ['current', 'next', 'confirmation'];
const API_FIELDS: Record<string, Field> = { current_password: 'current', new_password: 'next' };

function validate(values: Record<Field, string>): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (values.current === '') errors.current = 'Escribí tu contraseña actual.';
  if (values.next.length < MIN_PASSWORD_LENGTH) errors.next = `La contraseña nueva tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  else if (utf8ByteLength(values.next) > MAX_PASSWORD_BYTES) errors.next = PASSWORD_TOO_LONG_MESSAGE;
  else if (values.next === values.current) errors.next = 'Elegí una contraseña distinta de la actual.';
  if (values.confirmation !== values.next) errors.confirmation = 'Las dos contraseñas nuevas no coinciden.';
  return errors;
}

interface PasswordChangeFormProps {
  /** After a change: how many sessions of other devices were closed. */
  onChanged: (closedSessions: number) => void;
}

/**
 * «Cambiar la contraseña» opens the form; Escape or «Cancelar» close it and the
 * focus goes back to that button. Paste and password managers work as usual.
 */
export function PasswordChangeForm({ onChanged }: PasswordChangeFormProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [values, setValues] = useState<Record<Field, string>>({ current: '', next: '', confirmation: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const [fieldFailures, setFieldFailures] = useState(0);
  const alertRef = useFocusOnFailure(failureCount);
  const openRef = useRef<HTMLButtonElement>(null);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const focusOpenAfterClose = useRef(false);
  const firstInvalid = useRef<Field | null>(null);

  useEffect(() => {
    if (isOpen) currentRef.current?.focus();
    else if (focusOpenAfterClose.current) {
      focusOpenAfterClose.current = false;
      openRef.current?.focus();
    }
  }, [isOpen]);

  // The fields are disabled while saving: the first invalid one takes the focus once enabled.
  useEffect(() => {
    const inputs: Record<Field, HTMLInputElement | null> = {
      current: currentRef.current, next: nextRef.current, confirmation: confirmationRef.current,
    };
    if (fieldFailures > 0 && firstInvalid.current !== null) inputs[firstInvalid.current]?.focus();
  }, [fieldFailures]);

  function reset() {
    setValues({ current: '', next: '', confirmation: '' });
    setErrors({});
    setFormError(null);
  }

  function close() {
    reset();
    focusOpenAfterClose.current = true;
    setIsOpen(false);
  }

  function showFieldErrors(found: Partial<Record<Field, string>>) {
    setErrors(found);
    firstInvalid.current = FIELD_ORDER.find((field) => found[field] !== undefined) ?? null;
    setFieldFailures((count) => count + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(values);
    if (Object.keys(found).length > 0) {
      showFieldErrors(found);
      return;
    }
    setIsSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const result = await changePassword({ current_password: values.current, new_password: values.next });
      reset();
      setIsOpen(false);
      onChanged(result.closed_sessions);
    } catch (error: unknown) {
      const fieldErrors = fieldErrorsFromIssues(extractValidationIssues(error), (issue) => API_FIELDS[issueRootField(issue) ?? '']);
      if (Object.keys(fieldErrors).length > 0) showFieldErrors(fieldErrors);
      else {
        setFormError(extractErrorMessage(error));
        setFailureCount((count) => count + 1);
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !isSaving) {
      event.preventDefault();
      close();
    }
  }

  function change(field: Field, next: string) {
    setValues((current) => ({ ...current, [field]: next }));
  }

  if (!isOpen) {
    return (
      <Button ref={openRef} appearance="brand" variant="secondary" className="mt-3" onClick={() => setIsOpen(true)}>
        <KeyRound size={18} aria-hidden="true" />Cambiar la contraseña
      </Button>
    );
  }

  return (
    <form className="profile-password-form" noValidate onSubmit={(event) => void handleSubmit(event)} onKeyDown={handleKeyDown}>
      <TextField label="Contraseña actual" name="current_password" type="password" autoComplete="current-password"
        value={values.current} onChange={(next) => change('current', next)} error={errors.current}
        isSubmitting={isSaving} inputRef={currentRef} appearance="brand" passwordVisibilityLabel="contraseña actual" />
      <TextField label="Contraseña nueva" name="new_password" type="password" autoComplete="new-password"
        value={values.next} onChange={(next) => change('next', next)} error={errors.next} hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
        isSubmitting={isSaving} inputRef={nextRef} appearance="brand" passwordVisibilityLabel="contraseña nueva" />
      <TextField label="Repetí la contraseña nueva" name="new_password_confirmation" type="password" autoComplete="new-password"
        value={values.confirmation} onChange={(next) => change('confirmation', next)} error={errors.confirmation}
        isSubmitting={isSaving} inputRef={confirmationRef} appearance="brand" passwordVisibilityLabel="contraseña repetida" />
      <p className="text-sm text-muted">Al cambiarla se cierran las sesiones de tus otros dispositivos. Esta sigue abierta.</p>
      {formError !== null ? (
        <Alert tone="error" title="No pudimos cambiar tu contraseña" focusRef={alertRef}><p>{formError}</p></Alert>
      ) : null}
      <div className="profile-inline-actions">
        <Button type="submit" appearance="brand" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Cambiar la contraseña'}</Button>
        <Button appearance="brand" variant="secondary" disabled={isSaving} onClick={close}>Cancelar</Button>
      </div>
    </form>
  );
}
