import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  describeIssues,
  extractErrorMessage,
  extractValidationIssues,
  isConsentRequiredError,
  issueItemIndex,
  issueMessage,
  issueRootField,
} from '../services/errors';
import type { ApiValidationIssue } from '../services/errors';
import type { SchedulePayload } from '../types/schedule';
import { TIME_PATTERN } from '../utils/timeInput';

export const MAX_TIMES_PER_DAY = 24;

export interface ScheduleFormErrors {
  /** Un mensaje por horario, en la misma posición que el horario. */
  times: (string | undefined)[];
  /** A problem with the times as a whole (amount, spacing) that the API reported. */
  group?: string;
  form?: string;
  /** The API rejected the write because the consent is revoked or outdated. */
  requiresConsent?: boolean;
}

const MINUTES_PER_DAY = 24 * 60;

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Allowed deviation from the exact interval, in minutes (mirrors the backend rule). */
export function spacingTolerance(frequencyHours: number): number {
  return Math.min(60, frequencyHours * 15);
}

/**
 * When the frequency divides the day (every 1, 2, 3, 4, 6, 8 or 12 hours), the
 * times have to be evenly spread, counting the gap that crosses midnight. The
 * backend applies the same rule; checking it here avoids a round trip.
 */
export function hasEvenSpacing(times: string[], frequencyHours: number): boolean {
  if (frequencyHours >= 24 || 24 % frequencyHours !== 0 || times.length !== 24 / frequencyHours) {
    return true;
  }
  const sorted = times.map(toMinutes).sort((a, b) => a - b);
  const expected = frequencyHours * 60;
  const tolerance = spacingTolerance(frequencyHours);
  return sorted.every((minute, index) => {
    const next = index + 1 < sorted.length ? sorted[index + 1] : sorted[0] + MINUTES_PER_DAY;
    return Math.abs(next - minute - expected) <= tolerance;
  });
}

export function spacingErrorMessage(frequencyHours: number): string {
  return `Los horarios tienen que estar separados cada ${frequencyHours} horas (con hasta ${spacingTolerance(frequencyHours)} minutos de diferencia).`;
}

/** Las tomas caen a la misma hora todos los días (cada 1, 2, 3, 4, 6, 8, 12 o 24 horas). */
export function repeatsDaily(frequencyHours: number): boolean {
  return frequencyHours <= 24 && 24 % frequencyHours === 0;
}

/**
 * Cuántos horarios pide una frecuencia, con la misma regla que el backend
 * (`required_times_per_day`): uno por toma del día si se repite todos los días
 * igual, o uno solo (el de la primera toma) si no.
 */
export function requiredTimesFor(frequencyHours: number): number {
  return repeatsDaily(frequencyHours) ? 24 / frequencyHours : 1;
}

/** Misma regla y mismo texto que el backend (`schedule_service`). */
export function timesCountMessage(frequencyHours: number, requiredTimes: number): string {
  if (!repeatsDaily(frequencyHours)) {
    return `El tratamiento es cada ${frequencyHours} horas: indicá un solo horario, el de la primera toma. Las siguientes se calculan desde la fecha de inicio.`;
  }
  return `El tratamiento es cada ${frequencyHours} horas: indicá ${requiredTimes} ${
    requiredTimes === 1 ? 'horario' : 'horarios'
  } por día.`;
}

function fromMinutes(total: number): string {
  const minutes = ((total % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Si se pueden calcular los horarios desde el primero: la frecuencia reparte el día en más de una toma. */
export function canFillFromFirst(frequencyHours: number): boolean {
  return repeatsDaily(frequencyHours) && frequencyHours < 24;
}

/**
 * Los horarios del día a partir del primero, sumando la frecuencia y pasando la
 * medianoche: 08:00 cada 8 horas da 08:00, 16:00 y 00:00. `null` si el primero
 * no es un horario válido.
 */
export function timesFromFirst(first: string, frequencyHours: number, count: number): string[] | null {
  if (!TIME_PATTERN.test(first)) return null;
  const start = toMinutes(first);
  return Array.from({ length: count }, (_, index) => fromMinutes(start + index * frequencyHours * 60));
}

export function filledMessage(first: string, frequencyHours: number): string {
  return `Completamos los demás horarios cada ${frequencyHours} horas a partir de las ${first}. Podés cambiarlos.`;
}

export const FIRST_TIME_REQUIRED = 'Ingresá el primer horario para calcular los demás.';

/**
 * Cambia un horario y, si es el primero, completa los vacíos y los que el
 * formulario ya había calculado. Los que escribió la persona no se tocan.
 */
export function changeTime(
  times: string[],
  autoFilled: boolean[],
  index: number,
  value: string,
  frequencyHours: number,
): { times: string[]; autoFilled: boolean[]; filled: boolean } {
  const nextTimes = times.map((item, position) => (position === index ? value : item));
  const nextAuto = times.map((_, position) => (position === index ? false : (autoFilled[position] ?? false)));
  const computed = index === 0 && canFillFromFirst(frequencyHours)
    ? timesFromFirst(value, frequencyHours, requiredTimesFor(frequencyHours))
    : null;
  let filled = false;
  if (computed !== null) {
    for (let position = 1; position < Math.min(nextTimes.length, computed.length); position += 1) {
      if (nextTimes[position] === '' || nextAuto[position]) {
        nextTimes[position] = computed[position];
        nextAuto[position] = true;
        filled = true;
      }
    }
  }
  return { times: nextTimes, autoFilled: nextAuto, filled };
}

function initialTimes(times: string[], requiredTimes: number): string[] {
  if (times.length > 0) return times;
  return Array.from({ length: requiredTimes }, () => '');
}

export function validateScheduleForm(
  times: string[],
  requiredTimes: number,
  frequencyHours: number,
): ScheduleFormErrors {
  const errors: ScheduleFormErrors = { times: times.map(() => undefined) };
  times.forEach((value, index) => {
    if (!TIME_PATTERN.test(value)) {
      errors.times[index] = 'Ingresá un horario válido en formato 24 horas, por ejemplo 08:00 o 20:30.';
    } else if (times.indexOf(value) !== index) {
      errors.times[index] = 'Este horario ya está cargado. No repitas el mismo horario.';
    }
  });
  if (times.length === 0) {
    errors.form = 'Indicá al menos un horario.';
  } else if (times.length !== requiredTimes) {
    errors.form = timesCountMessage(frequencyHours, requiredTimes);
  } else if (
    errors.times.every((message) => message === undefined) &&
    !hasEvenSpacing(times, frequencyHours)
  ) {
    errors.form = spacingErrorMessage(frequencyHours);
  }
  return errors;
}

export function hasScheduleErrors(errors: ScheduleFormErrors): boolean {
  return (
    errors.form !== undefined ||
    errors.group !== undefined ||
    errors.times.some((message) => message !== undefined)
  );
}

/**
 * Places the issues of a 422 next to the field they refer to: `['body', 'times']`
 * goes to the group of times, `['body', 'times', 2]` to the third time sent. The
 * times are sent sorted, so each position is translated back to the field that
 * holds that value. The form-level message lists every issue, labelled with the
 * field position the person sees.
 */
export function scheduleErrorsFromIssues(
  issues: ApiValidationIssue[],
  sentTimes: string[],
  fieldTimes: string[],
): Pick<ScheduleFormErrors, 'times' | 'group' | 'form'> {
  const times: (string | undefined)[] = fieldTimes.map(() => undefined);
  let group: string | undefined;
  const relabelled = issues.map((issue) => {
    if (issueRootField(issue) !== 'times') return issue;
    const sentIndex = issueItemIndex(issue);
    const fieldIndex = sentIndex === undefined ? -1 : fieldTimes.indexOf(sentTimes[sentIndex] ?? '');
    if (fieldIndex === -1) {
      group ??= issueMessage(issue);
      return issue;
    }
    times[fieldIndex] ??= issueMessage(issue);
    return { ...issue, loc: [...issue.loc.slice(0, -1), fieldIndex] };
  });
  return { times, group, form: issues.length > 0 ? describeIssues(relabelled) : undefined };
}

export function useScheduleForm(
  savedTimes: string[],
  requiredTimes: number,
  frequencyHours: number,
  onSubmit: (payload: SchedulePayload) => Promise<void>,
) {
  const [times, setTimes] = useState<string[]>(() => initialTimes(savedTimes, requiredTimes));
  const [errors, setErrors] = useState<ScheduleFormErrors>({ times: [] });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  // Grows when a failed submit has no individual time to focus.
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const [firstInvalidIndex, setFirstInvalidIndex] = useState<number | null>(null);
  // Índice del horario recién agregado, para llevarle el foco.
  const [addedIndex, setAddedIndex] = useState<number | null>(null);
  // Horarios que calculó el formulario: se recalculan si cambia el primero; los que escribió la persona, no.
  const [autoFilled, setAutoFilled] = useState<boolean[]>(() => initialTimes(savedTimes, requiredTimes).map(() => false));
  // Aviso de lo que se completó solo, para quien no ve los campos cambiar.
  const [fillMessage, setFillMessage] = useState('');

  function clearErrors() {
    setErrors({ times: [] });
  }

  function handleChange(index: number, value: string) {
    const next = changeTime(times, autoFilled, index, value, frequencyHours);
    setTimes(next.times);
    setAutoFilled(next.autoFilled);
    setFillMessage(next.filled ? filledMessage(value, frequencyHours) : '');
    clearErrors();
  }

  /** Recalcula todos los horarios desde el primero, también los que se escribieron a mano. */
  function fillFromFirst() {
    const computed = timesFromFirst(times[0] ?? '', frequencyHours, requiredTimes);
    if (computed === null) {
      setFillMessage('');
      setErrors({ times: times.map((_, position) => (position === 0 ? FIRST_TIME_REQUIRED : undefined)) });
      setFirstInvalidIndex(0);
      setSubmitAttempt((current) => current + 1);
      return;
    }
    setAddedIndex(null);
    setTimes(computed);
    setAutoFilled(computed.map((_, position) => position > 0));
    setFillMessage(filledMessage(computed[0], frequencyHours));
    clearErrors();
  }

  function addTime() {
    if (times.length >= MAX_TIMES_PER_DAY) return;
    setAddedIndex(times.length);
    setTimes((current) => [...current, '']);
    setAutoFilled((current) => [...current, false]);
    setFillMessage('');
    clearErrors();
  }

  function removeTime(index: number) {
    if (times.length <= 1) return;
    setAddedIndex(null);
    setTimes((current) => current.filter((_, position) => position !== index));
    setAutoFilled((current) => current.filter((_, position) => position !== index));
    setFillMessage('');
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
      if (invalidIndex === -1) setFailedSubmitCount((current) => current + 1);
      setErrors({
        ...validation,
        form: validation.form ?? 'Revisá los horarios marcados para poder continuar.',
      });
      return;
    }
    clearErrors();
    setIsSubmitting(true);
    const sentTimes = [...times].sort();
    try {
      await onSubmit({ times: sentTimes });
      setTimes((current) => [...current].sort());
      setAutoFilled((current) => current.map(() => false));
      setFillMessage('');
    } catch (error) {
      const placed = scheduleErrorsFromIssues(extractValidationIssues(error), sentTimes, times);
      const invalidTime = placed.times.findIndex((message) => message !== undefined);
      // A problem with the whole group takes the focus to its first time, which
      // is described by the group message.
      const focusIndex = invalidTime !== -1 ? invalidTime : placed.group !== undefined ? 0 : null;
      setFirstInvalidIndex(focusIndex);
      if (focusIndex === null) {
        setFailedSubmitCount((current) => current + 1);
      }
      setErrors({
        ...placed,
        form: placed.form ?? extractErrorMessage(error),
        requiresConsent: isConsentRequiredError(error),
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
    failedSubmitCount,
    firstInvalidIndex,
    addedIndex,
    fillMessage,
    handleChange,
    fillFromFirst,
    addTime,
    removeTime,
    handleSubmit,
  };
}
