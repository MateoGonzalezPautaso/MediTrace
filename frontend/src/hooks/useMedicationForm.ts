import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';

import {
  extractErrorMessage,
  extractValidationIssues,
  fieldErrorsFromIssues,
  isConsentRequiredError,
  issueRootField,
} from '../services/errors';
import type { ApiValidationIssue } from '../services/errors';
import type { MedicationPayload } from '../types/medication';

export const NAME_MAX_LENGTH = 150;
export const PRESENTATION_MAX_LENGTH = 100;

export type MedicationFormField = keyof MedicationPayload;
export type MedicationFormErrors = Partial<Record<MedicationFormField, string>>;

export const MEDICATION_VALIDATION_SUMMARY_MESSAGE =
  'Revisá los campos marcados para poder continuar.';

const EMPTY_VALUES: MedicationPayload = { name: '', presentation: '' };

const MEDICATION_FIELDS: readonly MedicationFormField[] = ['name', 'presentation'];

function medicationFieldFor(issue: ApiValidationIssue): MedicationFormField | undefined {
  const field = issueRootField(issue);
  return MEDICATION_FIELDS.find((candidate) => candidate === field);
}

export function validateMedicationForm(values: MedicationPayload): MedicationFormErrors {
  const errors: MedicationFormErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = 'Ingresá el nombre del medicamento.';
  } else if (name.length > NAME_MAX_LENGTH) {
    errors.name = `El nombre no puede superar los ${NAME_MAX_LENGTH} caracteres.`;
  }

  const presentation = values.presentation.trim();
  if (!presentation) {
    errors.presentation = 'Ingresá la presentación del medicamento.';
  } else if (presentation.length > PRESENTATION_MAX_LENGTH) {
    errors.presentation = `La presentación no puede superar los ${PRESENTATION_MAX_LENGTH} caracteres.`;
  }

  return errors;
}

interface UseMedicationFormOptions {
  initialValues?: MedicationPayload;
  resetOnSuccess?: boolean;
  onSubmit: (payload: MedicationPayload) => Promise<void>;
}

export interface UseMedicationFormResult {
  values: MedicationPayload;
  errors: MedicationFormErrors;
  formError: string | null;
  /** The API rejected the write because the consent is revoked or outdated. */
  requiresConsent: boolean;
  isSubmitting: boolean;
  submitAttempt: number;
  /** Grows each time the server rejects a submit without pointing at a field. */
  failedSubmitCount: number;
  successCount: number;
  firstInvalidField: MedicationFormField | null;
  handleChange: (field: MedicationFormField, value: string) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function useMedicationForm({
  initialValues = EMPTY_VALUES,
  resetOnSuccess = false,
  onSubmit,
}: UseMedicationFormOptions): UseMedicationFormResult {
  const [values, setValues] = useState<MedicationPayload>(initialValues);
  const [errors, setErrors] = useState<MedicationFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [firstInvalidField, setFirstInvalidField] = useState<MedicationFormField | null>(null);

  const handleChange = useCallback((field: MedicationFormField, value: string) => {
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
    setRequiresConsent(false);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitAttempt((current) => current + 1);
      setFormError(null);
      setRequiresConsent(false);

      const validationErrors = validateMedicationForm(values);
      const firstInvalid = (Object.keys(validationErrors) as MedicationFormField[])[0] ?? null;

      if (firstInvalid !== null) {
        setErrors(validationErrors);
        setFormError(MEDICATION_VALIDATION_SUMMARY_MESSAGE);
        setFirstInvalidField(firstInvalid);
        return;
      }

      setErrors({});
      setFirstInvalidField(null);
      setIsSubmitting(true);

      try {
        await onSubmit({
          name: values.name.trim(),
          presentation: values.presentation.trim(),
        });
        if (resetOnSuccess) {
          setValues(initialValues);
        }
        setSuccessCount((current) => current + 1);
      } catch (error) {
        // A 422 marks each field with its message; the alert lists them all.
        const serverErrors = fieldErrorsFromIssues(
          extractValidationIssues(error),
          medicationFieldFor,
        );
        const firstServerField = MEDICATION_FIELDS.find((field) => serverErrors[field]) ?? null;
        setErrors(serverErrors);
        setFirstInvalidField(firstServerField);
        setFormError(extractErrorMessage(error));
        setRequiresConsent(isConsentRequiredError(error));
        if (firstServerField === null) {
          setFailedSubmitCount((current) => current + 1);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [initialValues, onSubmit, resetOnSuccess, values],
  );

  return {
    values,
    errors,
    formError,
    requiresConsent,
    isSubmitting,
    submitAttempt,
    failedSubmitCount,
    successCount,
    firstInvalidField,
    handleChange,
    handleSubmit,
  };
}