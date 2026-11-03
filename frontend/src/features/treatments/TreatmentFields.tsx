import { AlertCircle } from 'lucide-react';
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

/**
 * Medicamento, cantidad, frecuencia y duración. Lo comparten el alta y la
 * edición de un tratamiento (HU07 y HU09), así las etiquetas, la ayuda y los
 * mensajes de error son idénticos en las dos pantallas.
 */
export function TreatmentFields({ medications, values, errors, isSubmitting, onChange, onCatalogBusyChange, allowScheduleType = false }: TreatmentFieldsProps) {
  const id = useId();
  const [addedMedications, setAddedMedications] = useState<Medication[]>([]);
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [catalogSelection, setCatalogSelection] = useState<Medication | null>(null);
  const medicationRef = useRef<HTMLSelectElement>(null);
  const options = [...new Map([...medications, ...addedMedications].map((item) => [item.id, item])).values()];
  const medicationId = `medication-${id}`;
  const continuousId = `continuous-${id}`;

  useEffect(() => {
    if (!catalogOpen && !isSubmitting && catalogSelection && String(catalogSelection.id) === values.medication_id) {
      medicationRef.current?.focus();
    }
  }, [catalogOpen, isSubmitting, catalogSelection, values.medication_id]);

  return (
    <>
      <fieldset className="treatment-create-section">
        <legend className="text-xl font-semibold">Medicamento y toma</legend>
        {allowScheduleType ? (
          <label className="flex flex-col gap-2 font-semibold" htmlFor={`schedule-type-${id}`}>
            Tipo de tratamiento
            <select id={`schedule-type-${id}`} name="schedule_type" value={values.schedule_type ?? 'fixed'}
              disabled={isSubmitting} onChange={(event) => onChange('schedule_type', event.target.value === 'as_needed' ? 'as_needed' : 'fixed')}
              className="min-h-12 w-full rounded-md border border-control-border bg-surface px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              <option value="fixed">Con frecuencia fija</option>
              <option value="as_needed">Según necesidad</option>
            </select>
          </label>
        ) : values.schedule_type === 'as_needed' ? <p>Tratamiento según necesidad, sin horarios fijos.</p> : null}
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
        <details className="catalog-treatment" open={catalogOpen}
          onToggle={(event) => setCatalogOpen(event.currentTarget.open)}>
          <summary aria-disabled={isSubmitting} onClick={(event) => { if (isSubmitting) event.preventDefault(); }}
            className="min-h-11 cursor-pointer py-3 font-semibold text-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">Buscar otro medicamento en el catálogo</summary>
          <CatalogSearch disabled={isSubmitting} onBusyChange={onCatalogBusyChange}
            actionLabel="Usar en el tratamiento"
            onSelect={async (item) => {
              const medication = await addCatalogMedication(item.id);
              setAddedMedications((current) => [...current.filter((entry) => entry.id !== medication.id), medication]);
              onChange('medication_id', String(medication.id));
              setCatalogSelection(medication);
              setCatalogOpen(false);
            }} />
        </details>
        {catalogSelection && String(catalogSelection.id) === values.medication_id
          ? <p role="status" className="text-sm font-medium">Presentación seleccionada para el tratamiento: {catalogSelection.name}.</p> : null}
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
      </fieldset>
      <fieldset className="treatment-create-section">
        <legend className="text-xl font-semibold">Duración del tratamiento</legend>
        <div className="treatment-create-fields">
          <TextField appearance="brand" label="Fecha de inicio" name="start_date" type="date" autoComplete="off"
            min={MIN_TREATMENT_DATE} max={MAX_TREATMENT_DATE} value={values.start_date} onChange={(value) => onChange('start_date', value)}
            error={errors.start_date} isSubmitting={isSubmitting} />
          <div className="flex min-w-0 flex-col gap-4">
            <div className="rounded-md bg-canvas px-3 py-2">
              <label htmlFor={continuousId} className="flex min-h-11 items-center gap-3 font-semibold text-ink">
                <input id={continuousId} name="is_continuous" type="checkbox" checked={values.is_continuous}
                  disabled={isSubmitting} aria-describedby={`${continuousId}-hint`}
                  onChange={(event) => onChange('is_continuous', event.target.checked)}
                  className="size-6 shrink-0 accent-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                Tratamiento continuo
              </label>
              <p id={`${continuousId}-hint`} className="ml-9 text-sm text-muted">Sin fecha de finalización.</p>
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
