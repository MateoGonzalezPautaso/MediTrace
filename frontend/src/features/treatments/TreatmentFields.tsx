import { AlertCircle, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { TextField } from '../../components/ui/TextField';
import { MAX_FREQUENCY_HOURS, MAX_TREATMENT_DATE, MIN_TREATMENT_DATE } from '../../hooks/useTreatmentForm';
import type { TreatmentFormErrors, TreatmentFormField, TreatmentFormValues } from '../../hooks/useTreatmentForm';
import type { Medication } from '../../types/medication';
import { addCatalogMedication } from '../../services/catalogService';
import { CatalogSearch } from '../medications/CatalogSearch';

interface TreatmentFieldsProps {
  allowScheduleType?: boolean;
  medications: Medication[];
  values: TreatmentFormValues;
  errors: TreatmentFormErrors;
  isSubmitting: boolean;
  onCatalogBusyChange?: (busy: boolean) => void;
  onChange: <K extends TreatmentFormField>(field: K, value: TreatmentFormValues[K]) => void;
}

type ScheduleType = NonNullable<TreatmentFormValues['schedule_type']>;

// Both options stay visible with a short explanation, instead of hiding them in a dropdown.
const SCHEDULE_TYPE_OPTIONS: ReadonlyArray<{ value: ScheduleType; label: string; description: string }> = [
  { value: 'fixed', label: 'Con frecuencia fija', description: 'Se toma cada cierta cantidad de horas. Después configurás los horarios.' },
  { value: 'as_needed', label: 'Según necesidad', description: 'Sin horarios fijos. Registrás cada toma desde la agenda.' },
];

/**
 * Medicamento, cantidad, frecuencia y duración. Lo comparten el alta y la
 * edición de un tratamiento (HU07 y HU09), así las etiquetas, la ayuda y los
 * mensajes de error son idénticos en las dos pantallas.
 */
export function TreatmentFields({ medications, values, errors, isSubmitting, onChange, onCatalogBusyChange, allowScheduleType = false }: TreatmentFieldsProps) {
  const id = useId();
  const [addedMedications, setAddedMedications] = useState<Medication[]>([]);
  // With an empty personal list the catalog is the only way to choose; otherwise it stays one click away.
  const [catalogOpen, setCatalogOpen] = useState(medications.length === 0);
  const [catalogSelection, setCatalogSelection] = useState<Medication | null>(null);
  const medicationRef = useRef<HTMLSelectElement>(null);
  const options = [...new Map([...medications, ...addedMedications].map((item) => [item.id, item])).values()];
  const medicationId = `medication-${id}`;
  const continuousId = `continuous-${id}`;
  const scheduleType = values.schedule_type ?? 'fixed';

  useEffect(() => {
    if (!catalogOpen && !isSubmitting && catalogSelection && String(catalogSelection.id) === values.medication_id) {
      medicationRef.current?.focus();
    }
  }, [catalogOpen, isSubmitting, catalogSelection, values.medication_id]);

  return (
    <>
      <fieldset className="treatment-create-section">
        <legend className="treatment-create-legend">Medicamento y toma</legend>
        <div className="treatment-create-section-body">
          <div className="treatment-medication-choice">
            <div className="flex flex-col gap-2">
              <label htmlFor={medicationId} className="font-semibold text-ink">
                Medicamento <span aria-hidden="true" className="text-danger">*</span>
              </label>
              <select ref={medicationRef} id={medicationId} name="medication_id" required aria-required="true"
                value={values.medication_id} disabled={isSubmitting}
                aria-invalid={Boolean(errors.medication_id)}
                aria-describedby={errors.medication_id ? `${medicationId}-error` : undefined}
                onChange={(event) => onChange('medication_id', event.target.value)}
                className={`min-h-12 w-full min-w-0 rounded-md border bg-surface px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:bg-canvas disabled:text-muted ${errors.medication_id ? 'border-danger' : 'border-control-border'}`}>
                <option value="">Seleccioná un medicamento</option>
                {options.map((medication) => (
                  <option key={medication.id} value={medication.id}>
                    {medication.name} — {medication.presentation}
                  </option>
                ))}
              </select>
              {errors.medication_id ? (
                <p id={`${medicationId}-error`} className="flex items-center gap-2 text-sm text-danger">
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />{errors.medication_id}
                </p>
              ) : null}
            </div>
            {catalogSelection && String(catalogSelection.id) === values.medication_id
              ? <p role="status" className="text-sm font-medium">Presentación seleccionada para el tratamiento: {catalogSelection.name}.</p> : null}
            <details className="catalog-treatment" open={catalogOpen}
              onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
              <summary aria-disabled={isSubmitting} onClick={(event) => { if (isSubmitting) event.preventDefault(); }}
                className="catalog-treatment-summary">
                <Search className="size-5 shrink-0" aria-hidden="true" />
                <span>{options.length === 0 ? 'Buscar el medicamento en el catálogo' : 'Buscar otro medicamento en el catálogo'}</span>
                <ChevronDown className="catalog-treatment-chevron size-5 shrink-0" aria-hidden="true" />
              </summary>
              <div className="catalog-treatment-panel">
                <CatalogSearch disabled={isSubmitting} onBusyChange={onCatalogBusyChange}
                  actionLabel="Usar en el tratamiento"
                  onSelect={async (item) => {
                    const medication = await addCatalogMedication(item.id);
                    setAddedMedications((current) => [...current.filter((entry) => entry.id !== medication.id), medication]);
                    onChange('medication_id', String(medication.id));
                    setCatalogSelection(medication);
                    setCatalogOpen(false);
                  }} />
              </div>
            </details>
          </div>
          {allowScheduleType ? (
            <fieldset className="min-w-0">
              <legend className="mb-2 font-semibold text-ink">Tipo de tratamiento</legend>
              <div className="treatment-type-options">
                {SCHEDULE_TYPE_OPTIONS.map((option) => {
                  const optionId = `schedule-type-${option.value}-${id}`;
                  return (
                    // The label holds only the option name; its ::after covers the card so the whole card is clickable.
                    <div key={option.value} className="treatment-type-option">
                      <input id={optionId} type="radio" name="schedule_type" value={option.value}
                        checked={scheduleType === option.value} disabled={isSubmitting}
                        aria-describedby={`${optionId}-hint`}
                        onChange={() => onChange('schedule_type', option.value)}
                        className="mt-0.5 size-5 shrink-0 accent-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                      <div className="min-w-0">
                        <label htmlFor={optionId} className="treatment-option-label">{option.label}</label>
                        <p id={`${optionId}-hint`} className="mt-1 text-sm text-muted">{option.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ) : values.schedule_type === 'as_needed' ? <p>Tratamiento según necesidad, sin horarios fijos.</p> : null}
          <div className="treatment-create-fields">
            <TextField appearance="brand" label="Cantidad por toma" name="quantity" type="number" autoComplete="off"
              min="0.001" max="999999999.999" step="0.001" value={values.quantity}
              hint="Indicá la cantidad en las unidades de tu medicamento (por ejemplo, comprimidos o ml), según tu indicación profesional."
              onChange={(value) => onChange('quantity', value)} error={errors.quantity} isSubmitting={isSubmitting} />
            {values.schedule_type !== 'as_needed' && <TextField appearance="brand" label="Frecuencia (cada cuántas horas)" name="frequency_hours" type="number"
              autoComplete="off" min="1" max={MAX_FREQUENCY_HOURS} step="1" value={values.frequency_hours}
              hint="Por ejemplo, 8 para cada 8 horas o 24 para una vez al día."
              onChange={(value) => onChange('frequency_hours', value)}
              error={errors.frequency_hours} isSubmitting={isSubmitting} />}
          </div>
        </div>
      </fieldset>
      <fieldset className="treatment-create-section">
        <legend className="treatment-create-legend">Duración del tratamiento</legend>
        <div className="treatment-create-section-body">
          <div className="treatment-duration-fields">
            <TextField appearance="brand" label="Fecha de inicio" name="start_date" type="date" autoComplete="off"
              min={MIN_TREATMENT_DATE} max={MAX_TREATMENT_DATE} value={values.start_date} onChange={(value) => onChange('start_date', value)}
              error={errors.start_date} isSubmitting={isSubmitting} />
            <div className="treatment-continuous-option">
              <input id={continuousId} name="is_continuous" type="checkbox" checked={values.is_continuous}
                disabled={isSubmitting} aria-describedby={`${continuousId}-hint`}
                onChange={(event) => onChange('is_continuous', event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
              <div className="min-w-0">
                <label htmlFor={continuousId} className="treatment-option-label">Tratamiento continuo</label>
                <p id={`${continuousId}-hint`} className="text-sm text-muted">Sin fecha de finalización.</p>
              </div>
            </div>
            {!values.is_continuous ? (
              <TextField appearance="brand" label="Fecha de finalización" name="end_date" type="date" autoComplete="off"
                min={values.start_date || MIN_TREATMENT_DATE} max={MAX_TREATMENT_DATE} value={values.end_date}
                onChange={(value) => onChange('end_date', value)} error={errors.end_date} isSubmitting={isSubmitting} />
            ) : null}
          </div>
        </div>
      </fieldset>
    </>
  );
}
