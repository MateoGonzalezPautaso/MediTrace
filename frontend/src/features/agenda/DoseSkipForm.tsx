import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import type { Dose, DoseSkip, SkipReason } from '../../types/dose';
import { MAX_SKIP_NOTE_LENGTH, SKIP_REASON_OPTIONS } from './skipReasons';

export const OTHER_REASON_REQUIRED = 'Contá el motivo o elegí otra opción.';
const NOTE_TOO_LONG = `Debe tener como máximo ${MAX_SKIP_NOTE_LENGTH} caracteres.`;

interface DoseSkipFormProps {
  dose: Dose;
  isSubmitting: boolean;
  /** Error de la API para el texto libre, junto al campo. */
  noteError: string | null;
  onSubmit: (skip: DoseSkip) => void;
  onCancel: () => void;
}

/**
 * Registers an omission with an optional reason (HU14). Giving no reason is one
 * more option: the person decides what to tell.
 */
export function DoseSkipForm({ dose, isSubmitting, noteError, onSubmit, onCancel }: DoseSkipFormProps) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const [reason, setReason] = useState<SkipReason | null>(null);
  const [note, setNote] = useState('');
  const [localNoteError, setLocalNoteError] = useState<string | null>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  // A refusal of the API about the text sends the person back to the field.
  useEffect(() => {
    if (noteError !== null) noteRef.current?.focus();
  }, [noteError]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    const trimmed = note.trim();
    const problem = reason !== 'other' ? null : trimmed === '' ? OTHER_REASON_REQUIRED : trimmed.length > MAX_SKIP_NOTE_LENGTH ? NOTE_TOO_LONG : null;
    if (problem !== null) {
      setLocalNoteError(problem);
      noteRef.current?.focus();
      return;
    }
    setLocalNoteError(null);
    onSubmit({ reason, note: reason === 'other' ? trimmed : null });
  }

  // Escape works like "Cancelar".
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !isSubmitting) {
      event.preventDefault();
      onCancel();
    }
  }

  const choices: { value: SkipReason | null; label: string }[] = [{ value: null, label: 'Prefiero no indicarlo' }, ...SKIP_REASON_OPTIONS];
  return (
    <form id={`agenda-skip-${dose.id}`} className="agenda-skip-form" aria-labelledby={`${id}-title`} noValidate onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
      <h4 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
        Registrar omitida la toma de las {dose.local_time}
      </h4>
      <fieldset className="mt-3" disabled={isSubmitting}>
        <legend className="text-sm font-semibold">Motivo (opcional)</legend>
        <div className="mt-1 flex flex-col">
          {choices.map((choice) => (
            <label key={choice.value ?? 'none'} className="agenda-skip-choice">
              <input type="radio" name={`${id}-reason`} className="size-5 shrink-0 accent-focus" checked={reason === choice.value}
                onChange={() => { setReason(choice.value); setLocalNoteError(null); }} />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>
      {reason === 'other' && (
        <div className="mt-2">
          <TextField appearance="brand" label="Contá el motivo" name="skip-note" autoComplete="off" value={note} inputRef={noteRef}
            hint={`Hasta ${MAX_SKIP_NOTE_LENGTH} caracteres.`} error={localNoteError ?? noteError ?? undefined} isSubmitting={isSubmitting}
            onChange={(value) => { setNote(value); setLocalNoteError(null); }} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="submit" appearance="brand" aria-disabled={isSubmitting || undefined}>{isSubmitting ? 'Guardando…' : 'Guardar omisión'}</Button>
        <Button appearance="brand" variant="secondary" disabled={isSubmitting} onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}
