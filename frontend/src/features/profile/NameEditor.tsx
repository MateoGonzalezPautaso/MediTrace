import { Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuth } from '../../context/AuthContext';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { updateAccount } from '../../services/accountService';
import { extractErrorMessage, extractValidationIssues, issueMessage, issueRootField } from '../../services/errors';
import type { User } from '../../types/user';
import { MAX_FULL_NAME_LENGTH } from '../../utils/credentials';

/**
 * The name of the account, edited in place: «Editar» opens a field with «Guardar»
 * and «Cancelar». Escape cancels, and the focus goes back to «Editar» either way.
 */
export function NameEditor({ user }: { user: User }) {
  const { updateUser } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(user.full_name);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [failureCount, setFailureCount] = useState(0);
  const [fieldFailures, setFieldFailures] = useState(0);
  const alertRef = useFocusOnFailure(failureCount);
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusEditAfterClose = useRef(false);

  useEffect(() => {
    if (isEditing) inputRef.current?.focus();
    else if (focusEditAfterClose.current) {
      focusEditAfterClose.current = false;
      editRef.current?.focus();
    }
  }, [isEditing]);

  // The field is disabled while saving: it takes the focus once it is enabled again.
  useEffect(() => {
    if (fieldFailures > 0) inputRef.current?.focus();
  }, [fieldFailures]);

  function open() {
    setValue(user.full_name);
    setFieldError(undefined);
    setFormError(null);
    setStatus('');
    setIsEditing(true);
  }

  function close() {
    focusEditAfterClose.current = true;
    setIsEditing(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = value.trim();
    if (name.length < 2) {
      setFieldError('Escribí tu nombre y apellido.');
      setFieldFailures((count) => count + 1);
      return;
    }
    if (name === user.full_name) {
      close();
      return;
    }
    setIsSaving(true);
    setFieldError(undefined);
    setFormError(null);
    try {
      const updated = await updateAccount({ full_name: name });
      updateUser?.(updated);
      setStatus('Guardamos tu nombre.');
      close();
    } catch (error: unknown) {
      const issue = extractValidationIssues(error).find((item) => issueRootField(item) === 'full_name');
      if (issue !== undefined) {
        setFieldError(issueMessage(issue));
        setFieldFailures((count) => count + 1);
      } else {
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

  return (
    <div className="profile-name">
      {isEditing ? (
        <form className="profile-inline-form" noValidate onSubmit={(event) => void handleSubmit(event)} onKeyDown={handleKeyDown}>
          <TextField label="Nombre completo" name="full_name" autoComplete="name" value={value} onChange={setValue}
            error={fieldError} isSubmitting={isSaving} inputRef={inputRef} maxLength={MAX_FULL_NAME_LENGTH} appearance="brand"
            hint="Así aparece en la barra superior, en tus resúmenes y para tus cuidadores." />
          {formError !== null ? (
            <Alert tone="error" title="No pudimos guardar tu nombre" focusRef={alertRef}><p>{formError}</p></Alert>
          ) : null}
          <div className="profile-inline-actions">
            <Button type="submit" appearance="brand" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Guardar'}</Button>
            <Button appearance="brand" variant="secondary" disabled={isSaving} onClick={close}>Cancelar</Button>
          </div>
        </form>
      ) : (
        <div className="profile-name-row">
          <span>{user.full_name}</span>
          <button ref={editRef} type="button" className="profile-text-button" onClick={open}>
            <Pencil size={16} aria-hidden="true" />Editar{' '}<span className="sr-only">el nombre</span>
          </button>
        </div>
      )}
      <p role="status" className="profile-status">{status}</p>
    </div>
  );
}
