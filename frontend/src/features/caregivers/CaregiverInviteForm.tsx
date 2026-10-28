import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import {
  extractErrorMessage,
  extractValidationIssues,
  isConsentRequiredError,
  issueMessage,
  issueRootField,
} from '../../services/errors';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { EMAIL_PATTERN } from '../../utils/credentials';

function validateInvitationEmail(value: string): string | null {
  const email = value.trim();
  if (email === '') return 'Ingresá el correo de la persona que querés invitar.';
  if (!EMAIL_PATTERN.test(email)) return 'El correo electrónico no tiene un formato válido.';
  return null;
}

export interface CaregiverInviteFormProps {
  onInvite: (email: string) => Promise<void>;
}

export function CaregiverInviteForm({ onInvite }: CaregiverInviteFormProps) {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const formErrorRef = useFocusOnFailure(failedSubmitCount);

  // A rejected email, from the form or from the server, takes the focus back to the field.
  useEffect(() => {
    if (fieldError !== null) emailRef.current?.focus();
  }, [fieldError, submitAttempt]);

  // After sending, the field is enabled again and empty, ready for another person.
  useEffect(() => {
    if (successCount > 0) emailRef.current?.focus();
  }, [successCount]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitAttempt((current) => current + 1);
    setFormError(null);
    setRequiresConsent(false);

    const localError = validateInvitationEmail(email);
    if (localError !== null) {
      setFieldError(localError);
      return;
    }

    setFieldError(null);
    setIsSubmitting(true);
    try {
      await onInvite(email.trim());
      setEmail('');
      setSuccessCount((current) => current + 1);
    } catch (error) {
      const issue = extractValidationIssues(error).find((item) => issueRootField(item) === 'email');
      if (issue !== undefined) {
        setFieldError(issueMessage(issue));
      } else {
        setFormError(extractErrorMessage(error));
        setRequiresConsent(isConsentRequiredError(error));
        setFailedSubmitCount((current) => current + 1);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-label="Invitar a un cuidador"
      onSubmit={(event) => void handleSubmit(event)}
      className="flex flex-col gap-5"
    >
      <TextField
        label="Correo de la persona"
        appearance="brand"
        type="email"
        name="email"
        autoComplete="email"
        hint="Si ya usa MediTrace, ve la invitación al entrar. Si no, le llega un correo para crear su cuenta con esta misma dirección."
        value={email}
        onChange={(next) => {
          setEmail(next);
          setFieldError(null);
          setFormError(null);
          setRequiresConsent(false);
        }}
        error={fieldError ?? undefined}
        isSubmitting={isSubmitting}
        inputRef={emailRef}
        maxLength={255}
      />

      <div aria-live="assertive" className="caregiver-form-feedback">
        {formError !== null ? (
          <Alert tone="error" title={formError} focusRef={formErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      <div>
        <Button appearance="brand" type="submit" disabled={isSubmitting}>
          <Send className="size-4 shrink-0" aria-hidden="true" />
          {isSubmitting ? 'Enviando…' : 'Enviar invitación'}
        </Button>
      </div>
    </form>
  );
}
