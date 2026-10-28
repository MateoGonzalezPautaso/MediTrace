import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { postponeDose } from '../../services/doseService';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import { formatTimeInput, padTimeInput } from '../../utils/timeInput';
import type { Dose, DosePostponeRequest } from '../../types/dose';
import { doseInstant } from '../../utils/dose';
import { formatTimeInZone, zonedTimeToInstant } from '../../utils/zonedTime';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

const QUICK_OPTIONS = [
  { value: '15', minutes: 15, label: '15 minutos' },
  { value: '30', minutes: 30, label: '30 minutos' },
  { value: '60', minutes: 60, label: '1 hora' },
  { value: '120', minutes: 120, label: '2 horas' },
] as const;
const EXACT_TIME = 'time';
const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

interface PostponeFormProps {
  dose: Dose;
  /** Zona de la cuenta: con ella se leen los horarios de las tomas y se interpreta la hora elegida. */
  timeZone: string;
  onPostponed: (dose: Dose) => void;
  onCancel: () => void;
  /** Tells the list when the request starts and ends, so the other actions of the dose wait. */
  onSavingChange?: (saving: boolean) => void;
}

/** Día de calendario ("AAAA-MM-DD") del instante en la zona de la cuenta. */
function localDate(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
  } catch {
    return new Intl.DateTimeFormat('en-CA').format(instant);
  }
}

/**
 * Hora elegida → instante del recordatorio. Se cuenta sobre el día de la toma; si esa
 * hora ya pasó (o es anterior a la toma), se toma la siguiente vez que el reloj la marca.
 * El backend valida que sea posterior y que no pase de 24 horas.
 */
function exactReminder(dose: Dose, time: string, timeZone: string): string {
  const base = Math.max(Date.now(), new Date(doseInstant(dose)).getTime());
  let candidate = zonedTimeToInstant(localDate(new Date(doseInstant(dose)), timeZone), time, timeZone);
  while (candidate.getTime() <= base) {
    candidate = new Date(candidate.getTime() + DAY_MS);
    candidate = zonedTimeToInstant(localDate(candidate, timeZone), time, timeZone);
  }
  return candidate.toISOString();
}

/**
 * Posponer una toma (HU13): elegir cuándo volver a recordarla. Sirve antes de la hora de
 * la toma y después de recibir el recordatorio. Posponer no registra la toma como realizada.
 */
export function PostponeForm({ dose, timeZone, onPostponed, onCancel, onSavingChange }: PostponeFormProps) {
  const id = useId();
  const [choice, setChoice] = useState<string>(QUICK_OPTIONS[0].value);
  const [time, setTime] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; requiresConsent: boolean } | null>(null);
  const [failureCount, setFailureCount] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const firstOptionRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  // Set when the exact time is chosen with a pointer: keyboard users keep moving with the arrows.
  const focusTimeOnChoice = useRef(false);
  const failureRef = useFocusOnFailure(failureCount);
  const errorId = `${id}-error`;
  const timeErrorId = `${id}-time-error`;
  const hintId = `${id}-hint`;

  useEffect(() => {
    firstOptionRef.current?.focus();
  }, []);

  // The field is enabled only after the render, so it cannot take the focus in onChange.
  useEffect(() => {
    if (choice === EXACT_TIME && focusTimeOnChoice.current) timeRef.current?.focus();
    focusTimeOnChoice.current = false;
  }, [choice]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    setFailure(null);
    let request: DosePostponeRequest;
    if (choice === EXACT_TIME) {
      if (time === '') {
        setTimeError('Elegí a qué hora querés que te lo recordemos.');
        timeRef.current?.focus();
        return;
      }
      if (!TIME_PATTERN.test(time)) {
        setTimeError('Ingresá una hora válida en formato 24 horas, por ejemplo 08:00 o 20:30.');
        timeRef.current?.focus();
        return;
      }
      setTimeError(null);
      request = { remind_at: exactReminder(dose, time, timeZone) };
    } else {
      request = { minutes: QUICK_OPTIONS.find((option) => option.value === choice)!.minutes };
    }
    setIsSaving(true);
    onSavingChange?.(true);
    try {
      const updated = await postponeDose(dose.id, request);
      onSavingChange?.(false);
      onPostponed(updated);
    } catch (error: unknown) {
      setFailure({ message: extractErrorMessage(error), requiresConsent: isConsentRequiredError(error) });
      setFailureCount((current) => current + 1);
      setIsSaving(false);
      onSavingChange?.(false);
    }
  }

  // Escape works like "Cancelar", but not while the request is in flight.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !isSaving) {
      event.preventDefault();
      onCancel();
    }
  }

  const medication = `${dose.medication.name} de las ${dose.local_time}`;
  const previewId = `${id}-preview`;
  // Before confirming, say when the exact time falls: an hour already gone moves to the next day.
  const preview = choice === EXACT_TIME && TIME_PATTERN.test(time) ? exactReminder(dose, time, timeZone) : null;
  let previewText: string | null = null;
  if (preview !== null) {
    const previewDay = localDate(new Date(preview), timeZone);
    const [year, month, dayOfMonth] = previewDay.split('-');
    previewText = previewDay === localDate(new Date(doseInstant(dose)), timeZone)
      ? `Te lo recordamos a las ${time}.`
      : `Esa hora ya pasó: te lo recordamos el ${dayOfMonth}/${month}/${year} a las ${time}.`;
  }
  return (
    <form className="agenda-postpone" onSubmit={(event) => void submit(event)} onKeyDown={handleKeyDown}
      aria-label={`Posponer la toma de ${medication}`} noValidate>
      <fieldset className="min-w-0" disabled={isSaving} aria-describedby={`${hintId}${failure ? ` ${errorId}` : ''}`}>
        <legend className="font-semibold">¿Cuándo querés que te lo recordemos?</legend>
        <p id={hintId} className="mt-1 text-sm text-muted">
          Posponer no registra la toma como realizada: queda «Pospuesta» hasta que registres qué pasó. El recordatorio se cuenta desde ahora o desde el horario de la toma, lo que sea más tarde, y puede ser dentro de las próximas 24 horas.
        </p>
        <div className="mt-3 flex flex-col gap-2">
          {QUICK_OPTIONS.map((option, index) => (
            <label key={option.value} className="agenda-postpone-option">
              <input ref={index === 0 ? firstOptionRef : undefined} type="radio" name={`${id}-when`} value={option.value}
                checked={choice === option.value} onChange={() => setChoice(option.value)} />
              En {option.label}
            </label>
          ))}
          <div className="agenda-postpone-option flex-wrap">
            <label className="flex items-center gap-3" onPointerDown={() => { focusTimeOnChoice.current = true; }}>
              <input type="radio" name={`${id}-when`} value={EXACT_TIME} checked={choice === EXACT_TIME}
                onChange={() => setChoice(EXACT_TIME)} />
              A una hora exacta
            </label>
            <label htmlFor={`${id}-time`} className="sr-only">Hora del recordatorio, en formato 24 horas</label>
            {/* Text instead of type="time": in es-AR the native field shows a.m./p.m. */}
            <input ref={timeRef} id={`${id}-time`} type="text" inputMode="numeric" placeholder="HH:MM" maxLength={5}
              autoComplete="off" className="agenda-postpone-time" value={time} disabled={choice !== EXACT_TIME}
              aria-invalid={timeError !== null || undefined}
              aria-describedby={[timeError !== null ? timeErrorId : null, previewText !== null ? previewId : null].filter(Boolean).join(' ') || undefined}
              onChange={(event) => { setTime(formatTimeInput(event.target.value)); setTimeError(null); }}
              onBlur={() => setTime(padTimeInput(time))} />
          </div>
          {timeError !== null && <p id={timeErrorId} role="alert" className="text-sm font-medium text-danger">{timeError}</p>}
          <p id={previewId} role="status" className="text-sm text-muted">{previewText ?? ''}</p>
        </div>
      </fieldset>
      {failure !== null && (
        <div id={errorId} role="alert" className="mt-3">
          <Alert tone="error" title={failure.message} focusRef={failureRef}>
            {failure.requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="submit" appearance="brand" aria-disabled={isSaving || undefined}>{isSaving ? 'Posponiendo…' : 'Posponer toma'}</Button>
        <Button appearance="brand" variant="secondary" disabled={isSaving} onClick={onCancel}>Cancelar</Button>
      </div>
      {dose.status === 'postponed' && dose.remind_at !== null && (
        <p className="mt-3 text-sm text-muted">Ahora está pospuesta hasta las {formatTimeInZone(dose.remind_at, timeZone)}. Al confirmar, se mueve el recordatorio.</p>
      )}
    </form>
  );
}
