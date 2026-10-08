import { useState } from 'react';
import type { FormEvent } from 'react';

import { extractErrorMessage, extractValidationIssues } from '../services/authService';
import type { SchedulePayload } from '../types/schedule';

export const MAX_TIMES_PER_DAY = 24;

export interface ScheduleFormErrors {
  /** Un mensaje por horario, en la misma posición que el horario. */
  times: (string | undefined)[];
  form?: string;
}

function initialTimes(times: string[], requiredTimes: number | null): string[] {
  if (times.length > 0) return times;
  return Array.from({ length: requiredTimes ?? 1 }, () => '');
}

export function validateScheduleForm(
  times: string[],
  requiredTimes: number | null,
  frequencyHours: number,
): ScheduleFormErrors {
  const errors: ScheduleFormErrors = { times: times.map(() => undefined) };
  times.forEach((value, index) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      errors.times[index] = 'Ingresá un horario válido, por ejemplo 08:00.';
    } else if (times.indexOf(value) !== index) {
      errors.times[index] = 'Este horario ya está cargado. No repitas el mismo horario.';
    }
  });
  if (times.length === 0) {
    errors.form = 'Indicá al menos un horario.';
  } else if (requiredTimes !== null && times.length !== requiredTimes) {
    errors.form = `El tratamiento es cada ${frequencyHours} horas: indicá ${requiredTimes} ${
      requiredTimes === 1 ? 'horario' : 'horarios'
    } por día.`;
  }
  return errors;
}

export function hasScheduleErrors(errors: ScheduleFormErrors): boolean {
  return errors.form !== undefined || errors.times.some((message) => message !== undefined);
}

export function useScheduleForm(
  savedTimes: string[],
  requiredTimes: number | null,
  frequencyHours: number,
  onSubmit: (payload: SchedulePayload) => Promise<void>,
) {
  const [times, setTimes] = useState<string[]>(() => initialTimes(savedTimes, requiredTimes));
  const [errors, setErrors] = useState<ScheduleFormErrors>({ times: [] });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  const [firstInvalidIndex, setFirstInvalidIndex] = useState<number | null>(null);
  // Índice del horario recién agregado, para llevarle el foco.
  const [addedIndex, setAddedIndex] = useState<number | null>(null);

  function clearErrors() {
    setErrors({ times: [] });
  }

  function handleChange(index: number, value: string) {
    setTimes((current) => current.map((item, position) => (position === index ? value : item)));
    clearErrors();
  }

  function addTime() {
    if (times.length >= MAX_TIMES_PER_DAY) return;
    setAddedIndex(times.length);
    setTimes((current) => [...current, '']);
    clearErrors();
  }

  function removeTime(index: number) {
    if (times.length <= 1) return;
    setAddedIndex(null);
    setTimes((current) => current.filter((_, position) => position !== index));
    clearErrors();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitAttempt((current) => current + 1);
    const validation = validateScheduleForm(times, requiredTimes, frequencyHours);
    const invalidIndex = validation.times.findIndex((message) => message !== undefined);
    setFirstInvalidIndex(invalidIndex === -1 ? null : invalidIndex);
    if (hasScheduleErrors(validation)) {
      setErrors({
        ...validation,
        form: validation.form ?? 'Revisá los horarios marcados para poder continuar.',
      });
      return;
    }
    clearErrors();
    setIsSubmitting(true);
    try {
      await onSubmit({ times: [...times].sort() });
      setTimes((current) => [...current].sort());
    } catch (error) {
      const issues = extractValidationIssues(error);
      setErrors({
        times: [],
        form: issues.length ? issues.map((issue) => issue.msg).join(' ') : extractErrorMessage(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    times,
    errors,
    isSubmitting,
    submitAttempt,
    firstInvalidIndex,
    addedIndex,
    handleChange,
    addTime,
    removeTime,
    handleSubmit,
  };
}
