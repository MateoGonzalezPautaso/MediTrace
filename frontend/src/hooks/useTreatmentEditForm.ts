import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  extractErrorMessage,
  extractValidationIssues,
  fieldErrorsFromIssues,
  isConsentRequiredError,
} from '../services/errors';
import type { TreatmentUpdatePayload } from '../types/treatment';
import {
  FIRST_TIME_REQUIRED,
  MAX_TIMES_PER_DAY,
  changeTime,
  filledMessage,
  hasScheduleErrors,
  requiredTimesFor,
  scheduleErrorsFromIssues,
  timesFromFirst,
  validateScheduleForm,
} from './useScheduleForm';
import type { ScheduleFormErrors } from './useScheduleForm';
import {
  FIELDS_WITH_ERRORS,
  treatmentFieldFor,
  validateTreatmentForm,
} from './useTreatmentForm';
import type { TreatmentFormErrors, TreatmentFormField, TreatmentFormValues } from './useTreatmentForm';

/** Where the focus goes when a submit is rejected: a treatment field, a time, or the alert. */
export type TreatmentEditFocus = { field: TreatmentFormField } | { time: number } | null;

export interface TreatmentEditFormOptions {
  initialValues: TreatmentFormValues;
  initialTimes: string[];
  /** Only treatments that already have a schedule show the times editor and send `times`. */
  hasSchedule: boolean;
  /** Clears the saved confirmation as soon as the person edits anything. */
  onEdit?: () => void;
}

/**
 * State and validation of the edit form (HU09): the treatment fields of HU07 and
 * the times of HU06 in a single submit, so the new frequency and the new times
 * are checked and sent together (`PATCH /treatments/{id}`).
 */
export function useTreatmentEditForm(
  options: TreatmentEditFormOptions,
  onSubmit: (payload: TreatmentUpdatePayload) => Promise<void>,
) {
  const { initialValues, initialTimes, hasSchedule, onEdit } = options;
  const [values, setValues] = useState<TreatmentFormValues>(initialValues);
  const [times, setTimes] = useState<string[]>(initialTimes);
  const [errors, setErrors] = useState<TreatmentFormErrors>({});
  const [timeErrors, setTimeErrors] = useState<ScheduleFormErrors>({ times: [] });
  const [formError, setFormError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  // Grows when a failed submit points at no field to focus.
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [focusTarget, setFocusTarget] = useState<TreatmentEditFocus>(null);
  const [addedTimeIndex, setAddedTimeIndex] = useState<number | null>(null);
  // Horarios que calculó el formulario a partir del primero (ver `changeTime`).
  const [autoFilled, setAutoFilled] = useState<boolean[]>(() => initialTimes.map(() => false));
  const [fillMessage, setFillMessage] = useState('');

  const frequencyHours = Number(values.frequency_hours);
  const requiredTimes = requiredTimesFor(frequencyHours);

  function clearFormError() {
    setFormError(null);
    setRequiresConsent(false);
  }

  function handleChange<K extends TreatmentFormField>(field: K, value: TreatmentFormValues[K]) {
    onEdit?.();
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
    clearFormError();
  }

  function handleTimeChange(index: number, value: string) {
    onEdit?.();
    const next = changeTime(times, autoFilled, index, value, frequencyHours);
    setTimes(next.times);
    setAutoFilled(next.autoFilled);
    setFillMessage(next.filled ? filledMessage(value, frequencyHours) : '');
    setTimeErrors({ times: [] });
    clearFormError();
  }

  /** Recalcula todos los horarios desde el primero con la frecuencia elegida, también la cantidad. */
  function fillTimesFromFirst() {
    onEdit?.();
    const computed = timesFromFirst(times[0] ?? '', frequencyHours, requiredTimes);
    if (computed === null) {
      setFillMessage('');
      setTimeErrors({ times: times.map((_, position) => (position === 0 ? FIRST_TIME_REQUIRED : undefined)) });
      setFocusTarget({ time: 0 });
      setSubmitAttempt((current) => current + 1);
      return;
    }
    setAddedTimeIndex(null);
    setTimes(computed);
    setAutoFilled(computed.map((_, position) => position > 0));
    setFillMessage(filledMessage(computed[0], frequencyHours));
    setTimeErrors({ times: [] });
    clearFormError();
  }

  function addTime() {
    if (times.length >= MAX_TIMES_PER_DAY) return;
    onEdit?.();
    setAddedTimeIndex(times.length);
    setTimes((current) => [...current, '']);
    setAutoFilled((current) => [...current, false]);
    setFillMessage('');
    setTimeErrors({ times: [] });
    clearFormError();
  }

  function removeTime(index: number) {
    if (times.length <= 1) return;
    onEdit?.();
    setAddedTimeIndex(null);
    setTimes((current) => current.filter((_, position) => position !== index));
    setAutoFilled((current) => current.filter((_, position) => position !== index));
    setFillMessage('');
    setTimeErrors({ times: [] });
    clearFormError();
  }

  function firstTreatmentField(validation: TreatmentFormErrors): TreatmentFormField | null {
    return FIELDS_WITH_ERRORS.find((field) => validation[field] !== undefined) ?? null;
  }

  function targetFrom(data: {
    field: TreatmentFormField | null;
    timeIndex: number;
    hasGroup: boolean;
  }): TreatmentEditFocus {
    if (data.field !== null) return { field: data.field };
    if (data.timeIndex !== -1) return { time: data.timeIndex };
    if (data.hasGroup && times.length > 0) return { time: 0 };
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitAttempt((current) => current + 1);

    const validation = validateTreatmentForm(values);
    const scheduleValidation = hasSchedule
      ? validateScheduleForm(times, requiredTimes, frequencyHours)
      : null;
    const firstField = firstTreatmentField(validation);
    const firstTimeIndex = scheduleValidation
      ? scheduleValidation.times.findIndex((message) => message !== undefined)
      : -1;

    setErrors(validation);
    setTimeErrors(scheduleValidation ?? { times: [] });

    if (firstField !== null) {
      setFocusTarget({ field: firstField });
      setFormError('Revisá los campos marcados para poder continuar.');
      return;
    }
    if (scheduleValidation !== null && hasScheduleErrors(scheduleValidation)) {
      const target = targetFrom({
        field: null,
        timeIndex: firstTimeIndex,
        hasGroup: scheduleValidation.group !== undefined || scheduleValidation.form !== undefined,
      });
      setFocusTarget(target);
      if (target === null) setFailedSubmitCount((current) => current + 1);
      setFormError(scheduleValidation.form ?? 'Revisá los horarios marcados para poder continuar.');
      return;
    }

    setFocusTarget(null);
    clearFormError();
    setIsSubmitting(true);
    const sentTimes = [...times].sort();
    try {
      await onSubmit({
        medication_id: Number(values.medication_id),
        quantity: values.quantity,
        frequency_hours: values.schedule_type === 'as_needed' ? null : frequencyHours,
        start_date: values.start_date,
        end_date: values.is_continuous ? null : values.end_date,
        is_continuous: values.is_continuous,
        ...(hasSchedule ? { times: sentTimes } : {}),
      });
      if (hasSchedule) setTimes((current) => [...current].sort());
    } catch (error) {
      const issues = extractValidationIssues(error);
      const serverErrors = fieldErrorsFromIssues(issues, treatmentFieldFor);
      const placed = scheduleErrorsFromIssues(issues, sentTimes, times);
      const firstServerField = firstTreatmentField(serverErrors);
      const invalidTime = placed.times.findIndex((message) => message !== undefined);

      setErrors(serverErrors);
      setTimeErrors(placed);
      setFormError(placed.form ?? extractErrorMessage(error));
      setRequiresConsent(isConsentRequiredError(error));
      const target = targetFrom({ field: firstServerField, timeIndex: invalidTime, hasGroup: placed.group !== undefined });
      setFocusTarget(target);
      if (target === null) setFailedSubmitCount((current) => current + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    values,
    times,
    errors,
    timeErrors,
    formError,
    requiresConsent,
    isSubmitting,
    submitAttempt,
    failedSubmitCount,
    focusTarget,
    addedTimeIndex,
    fillMessage,
    frequencyHours,
    requiredTimes,
    handleChange,
    handleTimeChange,
    fillTimesFromFirst,
    addTime,
    removeTime,
    handleSubmit,
  };
}
