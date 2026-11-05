import type { CaregiverPermissions } from '../../types/caregiver';
import { PERMISSIONS } from './permissions';

export interface CaregiverPermissionsFieldsProps {
  /** Unique per screen: the ids of the checkboxes start with it. */
  idPrefix: string;
  legend: string;
  hint: string;
  value: CaregiverPermissions;
  onChange: (next: CaregiverPermissions) => void;
  disabled?: boolean;
}

/** The categories a caregiver can see (HU22, HU24), as checkboxes with what each one shares. */
export function CaregiverPermissionsFields({ idPrefix, legend, hint, value, onChange, disabled = false }: CaregiverPermissionsFieldsProps) {
  const hintId = `${idPrefix}-hint`;
  return (
    <fieldset className="caregiver-permissions" aria-describedby={hintId}>
      <legend className="font-semibold">{legend}</legend>
      <p id={hintId} className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-3 flex flex-col gap-3">
        {PERMISSIONS.map(({ key, label, description }) => {
          const id = `${idPrefix}-${key}`;
          return (
            <label key={key} htmlFor={id} className="caregiver-permission">
              <input
                id={id}
                name={key}
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-focus"
                checked={value[key]}
                disabled={disabled}
                aria-describedby={`${id}-help`}
                onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
              />
              <span>
                <span className="font-semibold">{label}</span>
                <span id={`${id}-help`} className="mt-1 block text-sm text-muted">{description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
