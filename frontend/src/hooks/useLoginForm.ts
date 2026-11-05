import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';

import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/errors';
import { EMAIL_PATTERN, MAX_PASSWORD_BYTES, PASSWORD_TOO_LONG_MESSAGE, utf8ByteLength } from '../utils/credentials';

export interface LoginFormValues {
  email: string;
  password: string;
}

export type LoginFormField = keyof LoginFormValues;

export type LoginFormErrors = Partial<Record<LoginFormField, string>>;

const INITIAL_VALUES: LoginFormValues = {
  email: '',
  password: '',
};

export const LOGIN_VALIDATION_SUMMARY_MESSAGE =
  'Revisá los campos marcados para poder continuar.';

export function validateLoginForm(values: LoginFormValues): LoginFormErrors {
  const errors: LoginFormErrors = {};

  const email = values.email.trim();
  if (!email) {
    errors.email = 'Ingresá tu correo electrónico.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'El correo electrónico no tiene un formato válido.';
  }

  if (!values.password) {
    errors.password = 'Ingresá tu contraseña.';
  } else if (utf8ByteLength(values.password) > MAX_PASSWORD_BYTES) {
    errors.password = PASSWORD_TOO_LONG_MESSAGE;
  }

  return errors;
}

export interface UseLoginFormResult {
  values: LoginFormValues;
  errors: LoginFormErrors;
  formError: string | null;
  isSubmitting: boolean;
  submitAttempt: number;
  /** Grows each time the server rejects a submit; the page focuses the alert. */
  failedSubmitCount: number;
  firstInvalidField: LoginFormField | null;
  handleChange: (field: LoginFormField, value: string) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

/** @param initialEmail Prefilled email, e.g. the one a caregiver invitation was sent to. */
export function useLoginForm(initialEmail = ''): UseLoginFormResult {
  const { login } = useAuth();
  const [values, setValues] = useState<LoginFormValues>({ ...INITIAL_VALUES, email: initialEmail });
  const [errors, setErrors] = useState<LoginFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [firstInvalidField, setFirstInvalidField] = useState<LoginFormField | null>(null);

  const handleChange = useCallback((field: LoginFormField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitAttempt((current) => current + 1);
      setFormError(null);

      const validationErrors = validateLoginForm(values);
      const firstInvalid = (Object.keys(validationErrors) as LoginFormField[])[0] ?? null;

      if (firstInvalid !== null) {
        setErrors(validationErrors);
        setFormError(LOGIN_VALIDATION_SUMMARY_MESSAGE);
        setFirstInvalidField(firstInvalid);
        return;
      }

      setErrors({});
      setFirstInvalidField(null);
      setIsSubmitting(true);

      try {
        await login({ email: values.email.trim(), password: values.password });
      } catch (error) {
        setFormError(extractErrorMessage(error));
        setFailedSubmitCount((current) => current + 1);
      } finally {
        setIsSubmitting(false);
      }
    },
    [login, values],
  );

  return {
    values,
    errors,
    formError,
    isSubmitting,
    submitAttempt,
    failedSubmitCount,
    firstInvalidField,
    handleChange,
    handleSubmit,
  };
}
