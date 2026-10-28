import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  extractErrorMessage,
  extractValidationIssues,
  fieldErrorsFromIssues,
  isConsentRequiredError,
  issueRootField,
} from '../services/errors';
import type { ApiValidationIssue } from '../services/errors';
import type { TreatmentDetail, TreatmentPayload } from '../types/treatment';

export interface TreatmentFormValues {
  schedule_type?: 'fixed' | 'as_needed';
  medication_id: string;
  quantity: string;
  frequency_hours: string;
  start_date: string;
  end_date: string;
  is_continuous: boolean;
}

export type TreatmentFormField = keyof TreatmentFormValues;
export type TreatmentFormErrors = Partial<Record<TreatmentFormField, string>>;

const EMPTY_VALUES: TreatmentFormValues = {
  medication_id: '',
  quantity: '',
  frequency_hours: '',
  start_date: '',
  end_date: '',
  is_continuous: false,
};

/** The same limits as the backend (`schemas/treatment.py`). */
export const MAX_FREQUENCY_HOURS = 720;
export const MIN_TREATMENT_DATE = '2000-01-01';
export const MAX_TREATMENT_DATE = '2100-12-31';
const DATE_OUT_OF_RANGE = 'Ingresá una fecha entre el año 2000 y el 2100.';

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function inTreatmentRange(value: string): boolean {
  return value >= MIN_TREATMENT_DATE && value <= MAX_TREATMENT_DATE;
}

// Fields that show their own error message, in the order the form presents them.
// `is_continuous` has none: an issue about it only appears in the form-level alert.
export const FIELDS_WITH_ERRORS: readonly TreatmentFormField[] = [
  'medication_id',
  'quantity',
  'frequency_hours',
  'start_date',
  'end_date',
];

/** Names the form field an issue belongs to, or undefined when none shows it. */
export function treatmentFieldFor(issue: ApiValidationIssue): TreatmentFormField | undefined {
  const field = issueRootField(issue);
  return FIELDS_WITH_ERRORS.find((candidate) => candidate === field);
}

/** Seeds the form with the values of a treatment, to edit it (HU09). */
export function treatmentFormValues(treatment: TreatmentDetail): TreatmentFormValues {
  return {
    medication_id: String(treatment.medication.id),
    // The API sends «1.500» (NUMERIC 12,3); in es-AR that reads as one thousand five hundred.
    quantity: String(Number(treatment.quantity)),
    schedule_type: treatment.schedule_type ?? 'fixed',
    frequency_hours: treatment.frequency_hours === null ? '' : String(treatment.frequency_hours),
    start_date: treatment.start_date,
    end_date: treatment.end_date ?? '',
    is_continuous: treatment.is_continuous,
  };
}

export function validateTreatmentForm(values: TreatmentFormValues): TreatmentFormErrors {
  const errors: TreatmentFormErrors = {};
  if (!/^[1-9]\d*$/.test(values.medication_id)) {
    errors.medication_id = 'Seleccioná un medicamento registrado.';
  }
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(values.quantity) || Number(values.quantity) <= 0) {
    errors.quantity = 'Ingresá una cantidad mayor que cero, con hasta 9 enteros y 3 decimales.';
  }
  if (values.schedule_type !== 'as_needed' && (!/^[1-9]\d*$/.test(values.frequency_hours) || Number(values.frequency_hours) > MAX_FREQUENCY_HOURS)) {
    errors.frequency_hours = 'Ingresá una frecuencia válida en horas enteras y mayor que cero.';
  }
  if (!isValidDate(values.start_date)) {
    errors.start_date = 'Ingresá una fecha de inicio válida.';
  } else if (!inTreatmentRange(values.start_date)) {
    errors.start_date = DATE_OUT_OF_RANGE;
  }
  if (!values.is_continuous) {
    if (!isValidDate(values.end_date)) {
      errors.end_date = 'Ingresá una fecha de finalización o elegí tratamiento continuo.';
    } else if (!inTreatmentRange(values.end_date)) {
      errors.end_date = DATE_OUT_OF_RANGE;
    } else if (!errors.start_date && values.end_date < values.start_date) {
      errors.end_date = 'La fecha de finalización no puede ser anterior a la de inicio.';
    }
  }
  return errors;
}

export function useTreatmentForm(onSubmit: (payload: TreatmentPayload) => Promise<void>) {
  const [values, setValues] = useState<TreatmentFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<TreatmentFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  // Grows each time the server rejects a submit without pointing at a field.
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [firstInvalidField, setFirstInvalidField] = useState<TreatmentFormField | null>(null);

  function handleChange<K extends TreatmentFormField>(field: K, value: TreatmentFormValues[K]) {
    setValues((current) => ({
      ...current,
      [field]: value,
      ...(field === 'is_continuous' && value === true ? { end_date: '' } : {}),
    }));
    setErrors((current) => ({
      ...current,
      [field]: undefined,
      ...(field === 'is_continuous' ? { end_date: undefined } : {}),
    }));
    setFormError(null);
    setRequiresConsent(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitAttempt((current) => current + 1);
    setFormError(null);
    setRequiresConsent(false);
    const validation = validateTreatmentForm(values);
    const firstInvalid = (Object.keys(validation) as TreatmentFormField[])[0] ?? null;
    setErrors(validation);
    setFirstInvalidField(firstInvalid);
    if (firstInvalid !== null) {
      setFormError('Revisá los campos marcados para poder continuar.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onSubmit({
        medication_id: Number(values.medication_id),
        quantity: values.quantity,
        frequency_hours: values.schedule_type === 'as_needed' ? null : Number(values.frequency_hours),
        ...(values.schedule_type === 'as_needed' ? { schedule_type: 'as_needed' as const } : {}),
        start_date: values.start_date,
        end_date: values.is_continuous ? null : values.end_date,
        is_continuous: values.is_continuous,
      });
      setValues(EMPTY_VALUES);
      setSuccessCount((current) => current + 1);
    } catch (error) {
      // Each message goes next to its field; the alert lists them all, labelled.
      const serverErrors = fieldErrorsFromIssues(extractValidationIssues(error), treatmentFieldFor);
      const firstServerField = FIELDS_WITH_ERRORS.find((field) => serverErrors[field]) ?? null;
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
  }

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
