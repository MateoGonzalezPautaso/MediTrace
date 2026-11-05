import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';

import { registerUser } from '../services/authService';
import { browserTimeZone } from '../utils/timeZone';
import {
  extractErrorMessage,
  extractValidationIssues,
  isConsentIssue,
  issueField,
  issueMessage,
} from '../services/errors';
import type { User } from '../types/user';
import {
  EMAIL_PATTERN,
  MAX_FULL_NAME_LENGTH,
  MAX_PASSWORD_BYTES,
  PASSWORD_TOO_LONG_MESSAGE,
  utf8ByteLength,
} from '../utils/credentials';

export const MIN_PASSWORD_LENGTH = 8;

export interface RegisterFormValues {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  passwordConfirmation: string;
  consent: boolean;
}

export type RegisterTextField = Exclude<RegisterFormField, 'consent'>;

export type RegisterFormField = keyof RegisterFormValues;

export type RegisterFormErrors = Partial<Record<RegisterFormField, string>>;

const INITIAL_VALUES: RegisterFormValues = {
  email: '',
  firstName: '',
  lastName: '',
  password: '',
  passwordConfirmation: '',
  consent: false,
};

export const VALIDATION_SUMMARY_MESSAGE =
  'Revisá los campos marcados para poder continuar.';

export const CONSENT_REQUIRED_MESSAGE =
  'Aceptá las condiciones de privacidad para crear la cuenta.';

export const FULL_NAME_TOO_LONG_MESSAGE =
  `El nombre y el apellido juntos pueden tener hasta ${MAX_FULL_NAME_LENGTH} caracteres.`;

/** Same value the form sends as `full_name`. */
export function buildFullName(values: Pick<RegisterFormValues, 'firstName' | 'lastName'>): string {
  return `${values.firstName.trim()} ${values.lastName.trim()}`;
}

export function validateRegisterForm(
  values: RegisterFormValues,
): RegisterFormErrors {
  const errors: RegisterFormErrors = {};

  if (!values.firstName.trim()) {
    errors.firstName = 'Ingresá tu nombre.';
  }
  if (!values.lastName.trim()) {
    errors.lastName = 'Ingresá tu apellido.';
  }
  if (!errors.firstName && !errors.lastName && buildFullName(values).length > MAX_FULL_NAME_LENGTH) {
    // The limit applies to both together; the message goes on the longer one.
    const field = values.lastName.trim().length > values.firstName.trim().length ? 'lastName' : 'firstName';
    errors[field] = FULL_NAME_TOO_LONG_MESSAGE;
  }

  const email = values.email.trim();
  if (!email) {
    errors.email = 'Ingresá tu correo electrónico.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'El correo electrónico no tiene un formato válido.';
  }

  if (!values.password) {
    errors.password = 'Ingresá una contraseña.';
  } else if (values.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  } else if (utf8ByteLength(values.password) > MAX_PASSWORD_BYTES) {
    errors.password = PASSWORD_TOO_LONG_MESSAGE;
  }

  if (!values.passwordConfirmation) {
    errors.passwordConfirmation = 'Repetí tu contraseña.';
  } else if (values.passwordConfirmation !== values.password) {
    errors.passwordConfirmation = 'Las contraseñas no coinciden.';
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
  /** Grows each time the server rejects a submit without pointing at a field. */
  failedSubmitCount: number;
  firstInvalidField: RegisterFormField | null;
  handleChange: (field: RegisterTextField, value: string) => void;
  handleConsentChange: (checked: boolean) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

/**
 * @param policyVersion Versión del aviso cargado desde el backend. Sin ella no
 * hay contrato que aceptar, así que el envío se corta antes de tocar la API.
 * @param initialEmail Correo precargado, por ejemplo el de una invitación de cuidador.
 */
export function useRegisterForm(policyVersion: string | null, initialEmail = ''): UseRegisterFormResult {
  const [values, setValues] = useState<RegisterFormValues>({ ...INITIAL_VALUES, email: initialEmail });
  const [errors, setErrors] = useState<RegisterFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredUser, setRegisteredUser] = useState<User | null>(null);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [firstInvalidField, setFirstInvalidField] = useState<RegisterFormField | null>(null);

  const handleChange = useCallback((field: RegisterTextField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field] && !(field === 'password' && current.passwordConfirmation)) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      if (field === 'password') delete next.passwordConfirmation;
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
          full_name: buildFullName(values),
          password: values.password,
          consent: { granted: true, policy_version: policyVersion },
          timezone: browserTimeZone(),
        });
        setRegisteredUser(response.user);
      } catch (error) {
        const serverIssues = extractValidationIssues(error);
        const nextErrors: RegisterFormErrors = {};

        // Each field shows the Spanish message the backend wrote for it. Consent
        // issues can come nested (`consent.policy_version`, `consent.granted`).
        for (const issue of serverIssues) {
          const serverField = issueField(issue);
          const message = issueMessage(issue);
          if (isConsentIssue(issue)) nextErrors.consent ??= message;
          else if (serverField === 'email') nextErrors.email ??= message;
          else if (serverField === 'full_name') nextErrors.firstName ??= message;
          else if (serverField === 'password') nextErrors.password ??= message;
        }

        const firstServerField = (Object.keys(nextErrors) as RegisterFormField[])[0] ?? null;
        setErrors(nextErrors);
        setFormError(extractErrorMessage(error));
        setFirstInvalidField(firstServerField);
        if (firstServerField === null) {
          setFailedSubmitCount((current) => current + 1);
        }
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
    failedSubmitCount,
    firstInvalidField,
    handleChange,
    handleConsentChange,
    handleSubmit,
  };
}
