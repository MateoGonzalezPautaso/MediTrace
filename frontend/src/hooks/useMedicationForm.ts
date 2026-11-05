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
export const STOCK_MAX_DIGITS = 12;
export const STOCK_MAX_INTEGER_DIGITS = 9;
export const STOCK_MAX_DECIMALS = 3;
export const LOW_STOCK_THRESHOLD_MIN = 1;
export const LOW_STOCK_THRESHOLD_MAX = 365;

export interface MedicationFormValues {
  name: string;
  presentation: string;
  /** Empty string means "not informed"; zero is a valid informed stock. */
  stock_quantity: string;
  /** Remaining doses that trigger the low-stock alert; empty means no alert (HU20). */
  low_stock_threshold: string;
}

export type MedicationFormField = keyof MedicationFormValues;
export type MedicationFormErrors = Partial<Record<MedicationFormField, string>>;

export const MEDICATION_VALIDATION_SUMMARY_MESSAGE =
  'Revisá los campos marcados para poder continuar.';

const EMPTY_VALUES: MedicationFormValues = {
  name: '',
  presentation: '',
  stock_quantity: '',
  low_stock_threshold: '',
};

const MEDICATION_FIELDS: readonly MedicationFormField[] = [
  'name',
  'presentation',
  'stock_quantity',
  'low_stock_threshold',
];

function medicationFieldFor(issue: ApiValidationIssue): MedicationFormField | undefined {
  const field = issueRootField(issue);
  return MEDICATION_FIELDS.find((candidate) => candidate === field);
}

function validateStock(stock: string): string | undefined {
  const trimmed = stock.trim();
  if (trimmed === '') return undefined;
  if (!/^\d+(\.\d*)?$/.test(trimmed)) {
    return 'Ingresá una cantidad válida, mayor o igual a 0.';
  }

  const [integerPart, decimalPart = ''] = trimmed.split('.');
  if (decimalPart.length > STOCK_MAX_DECIMALS) {
    return `La cantidad puede tener hasta ${STOCK_MAX_DECIMALS} decimales.`;
  }
  const integerDigits = integerPart.replace(/^0+(?=\d)/, '').length;
  if (
    integerDigits > STOCK_MAX_INTEGER_DIGITS ||
    integerDigits + decimalPart.length > STOCK_MAX_DIGITS
  ) {
    return 'La cantidad supera la precisión permitida.';
  }
  return undefined;
}

function validateThreshold(threshold: string): string | undefined {
  const trimmed = threshold.trim();
  if (trimmed === '') return undefined;
  const message = `Ingresá un número entero de tomas entre ${LOW_STOCK_THRESHOLD_MIN} y ${LOW_STOCK_THRESHOLD_MAX}.`;
  if (!/^\d+$/.test(trimmed)) return message;
  const value = Number(trimmed);
  return value < LOW_STOCK_THRESHOLD_MIN || value > LOW_STOCK_THRESHOLD_MAX ? message : undefined;
}

export function validateMedicationForm(values: MedicationFormValues): MedicationFormErrors {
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

  const stockError = validateStock(values.stock_quantity);
  if (stockError) {
    errors.stock_quantity = stockError;
  }

  const thresholdError = validateThreshold(values.low_stock_threshold);
  if (thresholdError) {
    errors.low_stock_threshold = thresholdError;
  }

  return errors;
}

interface UseMedicationFormOptions {
  initialValues?: MedicationFormValues;
  resetOnSuccess?: boolean;
  onSubmit: (payload: MedicationPayload) => Promise<void>;
}

export interface UseMedicationFormResult {
  values: MedicationFormValues;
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
  const [values, setValues] = useState<MedicationFormValues>(initialValues);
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

      const stock = values.stock_quantity.trim();
      const payload: MedicationPayload = {
        name: values.name.trim(),
        presentation: values.presentation.trim(),
      };
      if (stock !== '') {
        payload.stock_quantity = stock;
      } else if (initialValues.stock_quantity.trim() !== '') {
        // Clearing a previously informed stock sends null: "not informed" (HU18).
        payload.stock_quantity = null;
      }

      const threshold = values.low_stock_threshold.trim();
      if (threshold !== '') {
        payload.low_stock_threshold = Number(threshold);
      } else if (initialValues.low_stock_threshold.trim() !== '') {
        // Clearing a previously set threshold sends null: no alert (HU20).
        payload.low_stock_threshold = null;
      }

      try {
        await onSubmit(payload);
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
