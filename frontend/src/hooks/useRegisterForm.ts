import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';

import {
  extractErrorMessage,
  extractValidationIssues,
  registerUser,
} from '../services/authService';
import type { User } from '../types/user';

export const MIN_PASSWORD_LENGTH = 8;
export const MIN_FULL_NAME_LENGTH = 2;

export interface RegisterFormValues {
  email: string;
  fullName: string;
  password: string;
  consent: boolean;
}

/** Los campos con foco propio: se llenan tipeando. */
export type RegisterTextField = 'email' | 'fullName' | 'password';

/** Todo campo con validación propia, incluida la casilla de consentimiento. */
export type RegisterFormField = keyof RegisterFormValues;

export type RegisterFormErrors = Partial<Record<RegisterFormField, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INITIAL_VALUES: RegisterFormValues = {
  email: '',
  fullName: '',
  password: '',
  consent: false,
};

export const VALIDATION_SUMMARY_MESSAGE =
  'Revisá los campos marcados para poder continuar.';

export const CONSENT_REQUIRED_MESSAGE =
  'Aceptá las condiciones de privacidad para crear la cuenta.';

export function validateRegisterForm(
  values: RegisterFormValues,
): RegisterFormErrors {
  const errors: RegisterFormErrors = {};

  const email = values.email.trim();
  if (!email) {
    errors.email = 'Ingresá tu correo electrónico.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'El correo electrónico no tiene un formato válido.';
  }

  const fullName = values.fullName.trim();
  if (!fullName) {
    errors.fullName = 'Ingresá tu nombre completo.';
  } else if (fullName.length < MIN_FULL_NAME_LENGTH) {
    errors.fullName = `El nombre completo debe tener al menos ${MIN_FULL_NAME_LENGTH} caracteres.`;
  }

  if (!values.password) {
    errors.password = 'Ingresá una contraseña.';
  } else if (values.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }

  // Marcar la casilla nunca puede quedar implícito en el resto del formulario:
  // es la acción explícita que exige la CA2 y sin ella el backend no registra.
  if (!values.consent) {
    errors.consent = CONSENT_REQUIRED_MESSAGE;
  }

  return errors;
}

export interface UseRegisterFormResult {
  values: RegisterFormValues;
  errors: RegisterFormErrors;
  formError: string | null;
  isSubmitting: boolean;
  registeredUser: User | null;
  submitAttempt: number;
  firstInvalidField: RegisterFormField | null;
  handleChange: (field: RegisterTextField, value: string) => void;
  handleConsentChange: (checked: boolean) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

/**
 * @param policyVersion Versión del aviso cargado desde el backend. Sin ella no
 * hay contrato que aceptar, así que el envío se corta antes de tocar la API.
 */
export function useRegisterForm(policyVersion: string | null): UseRegisterFormResult {
  const [values, setValues] = useState<RegisterFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<RegisterFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredUser, setRegisteredUser] = useState<User | null>(null);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [firstInvalidField, setFirstInvalidField] = useState<RegisterFormField | null>(null);

  const handleChange = useCallback((field: RegisterTextField, value: string) => {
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

  const handleConsentChange = useCallback((checked: boolean) => {
    setValues((current) => ({ ...current, consent: checked }));
    setErrors((current) => {
      if (!current.consent) {
        return current;
      }
      const next = { ...current };
      delete next.consent;
      return next;
    });
    setFormError(null);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitAttempt((current) => current + 1);
      setFormError(null);
      setRegisteredUser(null);

      if (policyVersion === null) {
        setFormError('No pudimos verificar las condiciones de privacidad vigentes.');
        return;
      }

      const validationErrors = validateRegisterForm(values);
      const firstInvalid = (Object.keys(validationErrors) as RegisterFormField[])[0] ?? null;

      if (firstInvalid !== null) {
        setErrors(validationErrors);
        setFormError(VALIDATION_SUMMARY_MESSAGE);
        setFirstInvalidField(firstInvalid);
        return;
      }

      setErrors({});
      setFirstInvalidField(null);
      setIsSubmitting(true);

      try {
        const response = await registerUser({
          email: values.email.trim(),
          full_name: values.fullName.trim(),
          password: values.password,
          consent: { granted: true, policy_version: policyVersion },
        });
        setRegisteredUser(response.user);
      } catch (error) {
        const serverIssues = extractValidationIssues(error);
        const nextErrors: RegisterFormErrors = {};

        for (const issue of serverIssues) {
          const serverField = issue.loc[issue.loc.length - 1];
          if (serverField === 'email') nextErrors.email = extractErrorMessage(error);
          if (serverField === 'full_name') nextErrors.fullName = extractErrorMessage(error);
          if (serverField === 'password') nextErrors.password = extractErrorMessage(error);
          if (serverField === 'consent') nextErrors.consent = extractErrorMessage(error);
        }

        setErrors(nextErrors);
        setFormError(extractErrorMessage(error));
        setFirstInvalidField(
          (Object.keys(nextErrors) as RegisterFormField[])[0] ?? null,
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [policyVersion, values],
  );

  return {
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
  };
}
