import { CircleCheck, ClipboardList, History, Info, Pill, RefreshCw, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useSummaryPreview } from '../../hooks/useSummaryPreview';
import type { SummaryCategories, SummaryCategory, SummaryDoseCounts, SummaryMedicationChoice, SummaryPreview, SummaryTreatment } from '../../types/summary';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatPeriod, formatQuantity } from '../../utils/treatment';
import { CATEGORIES, chosenSummary } from './categories';

/**
 * «Preparar un resumen» (HU25): the person chooses what a summary would include and sees
 * exactly that before anything is generated. Nothing is shared from this page.
 */
export function SummaryPage() {
  const { selection, setCategories, setIncluded, hasCategories, medications, preview, isLoading, error, retry } = useSummaryPreview();
  const chosen = chosenSummary(selection.categories);

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content summary-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Preparar un resumen</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Elegí qué información de tus medicamentos y tratamientos querés incluir. Antes de generar nada, ves exactamente qué tendría el resumen.
          </p>
        </div>
      </div>

      <div className="summary-columns">
        <section aria-labelledby="resumen-elegir" className="summary-panel">
          <h2 id="resumen-elegir" className="text-xl font-semibold">Qué incluir</h2>
          <CategoriesFields value={selection.categories} onChange={setCategories} />
          {hasCategories && medications.length > 0 ? (
            <MedicationsFields medications={medications} excluded={selection.excluded_medication_ids} onChange={setIncluded} />
          ) : null}
        </section>

        <section aria-labelledby="resumen-vista-previa" aria-busy={isLoading} className="summary-panel summary-preview">
          <div className="summary-preview-heading">
            <h2 id="resumen-vista-previa" className="text-xl font-semibold">Vista previa</h2>
            {isLoading ? <p className="text-sm text-muted">Actualizando…</p> : null}
          </div>
          <p className="mt-1 text-sm text-muted">Esto es todo lo que incluiría el resumen, tal como está hoy.</p>
          <div className="mt-5">
            {!hasCategories ? (
              <div className="summary-empty">
                <p className="font-semibold">Todavía no elegiste nada</p>
                <p className="mt-1 text-muted">Solo se incluye lo que marcás. Sin ninguna categoría, el resumen no tendría información.</p>
              </div>
            ) : error !== null ? (
              <div className="flex flex-col items-start gap-4">
                <Alert tone="error" title="No pudimos armar la vista previa"><p>{error}</p></Alert>
                <Button appearance="brand" variant="secondary" onClick={retry}>
                  <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                  Reintentar
                </Button>
              </div>
            ) : preview !== null ? (
              <PreviewContent preview={preview} />
            ) : (
              <p className="text-muted">Cargando la vista previa…</p>
            )}
          </div>
          <p className="summary-not-shared">
            <Info className="size-5 shrink-0" aria-hidden="true" />
            <span>Esta pantalla no genera ni comparte ningún resumen. Nada sale de MediTrace sin que lo confirmes.</span>
          </p>
        </section>
      </div>

      <div role="status" aria-atomic="true" className="sr-only">
        {isLoading ? 'Actualizando la vista previa…' : hasCategories && error === null && preview !== null
          ? preview.is_empty
            ? 'Vista previa actualizada: con lo que elegiste, el resumen no tendría información.'
            : `Vista previa actualizada: incluye ${chosen ?? ''}.`
          : ''}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Ante cualquier duda, consultá a un profesional de salud.</p>
      </footer>
    </main>
  );
}

function CategoriesFields({ value, onChange }: { value: SummaryCategories; onChange: (next: SummaryCategories) => void }) {
  return (
    <fieldset className="summary-fieldset mt-4" aria-describedby="resumen-categorias-ayuda">
      <legend className="font-semibold">Categorías</legend>
      <p id="resumen-categorias-ayuda" className="mt-1 text-sm text-muted">Ninguna viene marcada: el resumen tiene solo lo que elijas.</p>
      <div className="mt-3 flex flex-col gap-3">
        {CATEGORIES.map(({ key, label, description }) => {
          const id = `resumen-categoria-${key}`;
          return (
            <label key={key} htmlFor={id} className="summary-option">
              <input
                id={id}
                name={key}
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-focus"
                checked={value[key]}
                aria-describedby={`${id}-ayuda`}
                onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
              />
              <span>
                <span className="font-semibold">{label}</span>
                <span id={`${id}-ayuda`} className="mt-1 block text-sm text-muted">{description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function MedicationsFields({ medications, excluded, onChange }: {
  medications: SummaryMedicationChoice[];
  excluded: number[];
  onChange: (medicationId: number, included: boolean) => void;
}) {
  return (
    <fieldset className="summary-fieldset summary-medications" aria-describedby="resumen-medicamentos-ayuda">
      <legend className="font-semibold">Medicamentos que incluye</legend>
      <p id="resumen-medicamentos-ayuda" className="mt-1 text-sm text-muted">
        Destildá los que no quieras compartir. Se quitan también sus tratamientos y su registro de tomas.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {medications.map((medication) => {
          const id = `resumen-medicamento-${medication.id}`;
          return (
            <label key={medication.id} htmlFor={id} className="summary-option">
              <input
                id={id}
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-focus"
                checked={!excluded.includes(medication.id)}
                onChange={(event) => onChange(medication.id, event.target.checked)}
              />
              <span className="min-w-0">
                <span className="font-semibold break-words">{medication.name}</span>
                <span className="block text-sm text-muted break-words">{medication.presentation}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function PreviewContent({ preview }: { preview: SummaryPreview }) {
  const truncated = (category: SummaryCategory) => preview.truncated_sections.includes(category);
  return (
    <div className="summary-sections">
      {preview.is_empty ? (
        <Alert tone="info" title="Con lo que elegiste, el resumen no tendría información">
          <p>Marcá otra categoría o volvé a incluir algún medicamento.</p>
        </Alert>
      ) : null}
      {preview.personal_data !== null ? (
        <PreviewSection id="resumen-nombre" icon={UserRound} title="Tu nombre">
          <p className="break-words">{preview.personal_data.full_name}</p>
        </PreviewSection>
      ) : null}
      {preview.current_medications !== null ? (
        <PreviewSection id="resumen-medicamentos" icon={Pill} title="Medicamentos actuales" truncated={truncated('current_medications')}>
          {preview.current_medications.length === 0 ? (
            <p className="text-muted">Ningún medicamento para incluir.</p>
          ) : (
            <ul className="summary-list" role="list">
              {preview.current_medications.map((medication, index) => (
                <li key={`${medication.name}-${index}`}>
                  <p className="font-semibold break-words">{medication.name}</p>
                  <p className="text-sm text-muted break-words">{medication.presentation}</p>
                </li>
              ))}
            </ul>
          )}
        </PreviewSection>
      ) : null}
      {preview.active_treatments !== null ? (
        <PreviewSection id="resumen-activos" icon={ClipboardList} title="Tratamientos activos" truncated={truncated('active_treatments')}>
          <TreatmentList treatments={preview.active_treatments} empty="Ningún tratamiento activo para incluir." />
        </PreviewSection>
      ) : null}
      {preview.recent_treatments !== null ? (
        <PreviewSection id="resumen-finalizados" icon={CircleCheck} title="Tratamientos finalizados recientes" truncated={truncated('recent_treatments')}>
          <p className="mb-3 text-sm text-muted">Los que terminaron en los últimos 90 días.</p>
          <TreatmentList treatments={preview.recent_treatments} empty="Ningún tratamiento finalizado en los últimos 90 días para incluir." />
        </PreviewSection>
      ) : null}
      {preview.dose_history !== null ? (
        <PreviewSection id="resumen-tomas" icon={History} title="Registro de tomas" truncated={truncated('dose_history')}>
          <p className="mb-3 text-sm text-muted">
            Del {formatEffectiveDate(preview.dose_history.start_date)} al {formatEffectiveDate(preview.dose_history.end_date)}. Los recuentos describen el estado de las tomas.
          </p>
          {preview.dose_history.generation_limited_by_consent ? (
            <Alert tone="info" title="Se muestran las tomas guardadas" className="mb-3">
              <p>Falta un consentimiento vigente para completar las tomas. Los recuentos pueden estar incompletos.</p>
            </Alert>
          ) : null}
          {preview.dose_history.medications.length === 0 ? (
            <p className="text-muted">
              {preview.dose_history.generation_limited_by_consent
                ? 'No hay tomas guardadas para incluir con esta selección.'
                : 'Ninguna toma en ese período para incluir.'}
            </p>
          ) : (
            <ul className="summary-list" role="list">
              {preview.dose_history.medications.map((counts, index) => (
                <li key={`${counts.medication_name}-${index}`}>
                  <p className="font-semibold break-words">{counts.medication_name}</p>
                  <p className="text-sm text-muted break-words">{counts.presentation}</p>
                  <p className="mt-1 text-sm">{describeCounts(counts)}</p>
                </li>
              ))}
            </ul>
          )}
        </PreviewSection>
      ) : null}
    </div>
  );
}

function describeCounts(counts: SummaryDoseCounts): string {
  return [
    `${counts.taken} ${counts.taken === 1 ? 'realizada' : 'realizadas'}`,
    `${counts.skipped} ${counts.skipped === 1 ? 'omitida' : 'omitidas'}`,
    `${counts.postponed} ${counts.postponed === 1 ? 'pospuesta' : 'pospuestas'}`,
    `${counts.not_registered} sin registrar`,
  ].join(' · ');
}

function TreatmentList({ treatments, empty }: { treatments: SummaryTreatment[]; empty: string }) {
  if (treatments.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="summary-list" role="list">
      {treatments.map((treatment, index) => (
        <li key={`${treatment.medication_name}-${index}`}>
          <p className="font-semibold break-words">{treatment.medication_name}</p>
          <p className="text-sm text-muted break-words">{treatment.presentation}</p>
          <p className="mt-1 text-sm">
            {formatQuantity(treatment.quantity)} por toma · {formatFrequency(treatment.schedule_type === 'as_needed' ? null : treatment.frequency_hours)}
            {treatment.times.length > 0 ? ` · ${treatment.times.join(', ')}` : ''}
          </p>
          <p className="text-sm text-muted">{formatPeriod(treatment)}</p>
        </li>
      ))}
    </ul>
  );
}

function PreviewSection({ id, icon: Icon, title, truncated = false, children }: {
  id: string; icon: LucideIcon; title: string; truncated?: boolean; children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="summary-section">
      <h3 id={id} className="flex items-center gap-3 text-lg font-semibold">
        <span className="summary-section-icon"><Icon className="size-5 shrink-0" aria-hidden="true" /></span>
        {title}
      </h3>
      <div className="mt-3">
        {truncated ? <p className="mb-3 text-sm font-medium">Hay más de 100: se muestran los primeros 100.</p> : null}
        {children}
      </div>
    </section>
  );
}
