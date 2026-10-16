import { formatTimeInput, padTimeInput } from '../../utils/timeInput';
import { TextField } from './TextField';

interface TimeFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  describedBy?: string;
  isSubmitting?: boolean;
}

/**
 * Time of day in the 24-hour format (HH:MM). The native time input follows the
 * browser locale and shows a.m./p.m. in es-AR, so a text field is used instead.
 */
export function TimeField({ label, name, value, onChange, error, describedBy, isSubmitting }: TimeFieldProps) {
  return (
    <TextField appearance="brand" label={label} name={name} type="text" inputMode="numeric"
      placeholder="HH:MM" maxLength={5} autoComplete="off" value={value}
      onChange={(next) => onChange(formatTimeInput(next))}
      onBlur={() => { const padded = padTimeInput(value); if (padded !== value) onChange(padded); }}
      error={error} describedBy={describedBy} isSubmitting={isSubmitting} />
  );
}
