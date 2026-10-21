import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { fieldErrorsFromIssues } from '../../services/errors';
import type { ApiValidationIssue } from '../../services/errors';
import type { DoseHistoryPeriod } from '../../types/dose';
import { MAX_AGENDA_DATE, MIN_AGENDA_DATE, localDateValue, parseLocalDate } from '../agenda/agendaCalendar';
import { historyIssueField } from './historyDates';

type DateField = keyof DoseHistoryPeriod;
type DateErrors = Partial<Record<DateField, string>>;

interface DoseHistoryPeriodFormProps {
  initialPeriod: DoseHistoryPeriod;
  isLoading: boolean;
  validationIssues: ApiValidationIssue[];
  onConfirm: (period: DoseHistoryPeriod) => void;
}

export function DoseHistoryPeriodForm({ initialPeriod, isLoading, validationIssues, onConfirm }: DoseHistoryPeriodFormProps) {
  const [draft, setDraft] = useState(initialPeriod);
  const [errors, setErrors] = useState<DateErrors>({});
  const [editedSinceResponse, setEditedSinceResponse] = useState(false);
  const startRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const serverErrors = editedSinceResponse ? {} : fieldErrorsFromIssues(validationIssues, historyIssueField);

  useEffect(() => {
    const fields = fieldErrorsFromIssues(validationIssues, historyIssueField);
    if (fields.start_date) startRef.current?.focus();
    else if (fields.end_date) endRef.current?.focus();
  }, [validationIssues]);

  function change(field: DateField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors({});
    setEditedSinceResponse(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: DateErrors = {};
    for (const field of ['start_date', 'end_date'] as const) {
      const value = draft[field];
      const parsed = parseLocalDate(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || localDateValue(parsed) !== value) {
        next[field] = 'Ingresá una fecha válida.';
      } else if (value < MIN_AGENDA_DATE || value > MAX_AGENDA_DATE) {
        next[field] = 'Elegí una fecha entre 1900 y 2100.';
      }
    }
    if (!next.start_date && !next.end_date && draft.start_date > draft.end_date) {
      next.end_date = 'Hasta debe ser igual o posterior a Desde.';
    }
    setErrors(next);
    if (next.start_date) startRef.current?.focus();
    else if (next.end_date) endRef.current?.focus();
    else {
      setEditedSinceResponse(false);
      onConfirm(draft);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-label="Consultar un período" className="history-period-form">
      <TextField appearance="brand" type="date" label="Desde" name="start_date" autoComplete="off"
        value={draft.start_date} onChange={(value) => change('start_date', value)} inputRef={startRef}
        min={MIN_AGENDA_DATE} max={MAX_AGENDA_DATE} isSubmitting={isLoading} error={errors.start_date ?? serverErrors.start_date} />
      <TextField appearance="brand" type="date" label="Hasta" name="end_date" autoComplete="off"
        value={draft.end_date} onChange={(value) => change('end_date', value)} inputRef={endRef}
        min={MIN_AGENDA_DATE} max={MAX_AGENDA_DATE} isSubmitting={isLoading} error={errors.end_date ?? serverErrors.end_date} />
      <Button appearance="brand" type="submit" disabled={isLoading}>{isLoading ? 'Consultando…' : 'Consultar'}</Button>
    </form>
  );
}
