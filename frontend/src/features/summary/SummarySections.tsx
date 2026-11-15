import { CircleCheck, ClipboardList, History, Pill, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert } from '../../components/ui/Alert';
import type { SummaryCategory, SummaryContent, SummaryDoseCounts, SummaryTreatment } from '../../types/summary';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatPeriod, formatQuantity } from '../../utils/treatment';

/**
 * The sections a summary includes, in the order the server sends them. The live
 * preview and a generated version use the same composition.
 */
export function SummarySections({ content, shared = false }: { content: SummaryContent; shared?: boolean }) {
  const truncated = (category: SummaryCategory) => content.truncated_sections.includes(category);
  return (
    <>
      {content.personal_data !== null ? (
        <PreviewSection id="resumen-nombre" icon={UserRound} title={shared ? 'Nombre' : 'Tu nombre'}>
          <p className="break-words">{content.personal_data.full_name}</p>
        </PreviewSection>
      ) : null}
      {content.current_medications !== null ? (
        <PreviewSection id="resumen-medicamentos" icon={Pill} title="Medicamentos actuales" truncated={truncated('current_medications')}>
          {content.current_medications.length === 0 ? (
            <p className="text-muted">Ningún medicamento para incluir.</p>
          ) : (
            <ul className="summary-list" role="list">
              {content.current_medications.map((medication, index) => (
                <li key={`${medication.name}-${index}`}>
                  <p className="font-semibold break-words">{medication.name}</p>
                  <p className="text-sm text-muted break-words">{medication.presentation}</p>
                </li>
              ))}
            </ul>
          )}
        </PreviewSection>
      ) : null}
      {content.active_treatments !== null ? (
        <PreviewSection id="resumen-activos" icon={ClipboardList} title="Tratamientos activos" truncated={truncated('active_treatments')}>
          <TreatmentList treatments={content.active_treatments} empty="Ningún tratamiento activo para incluir." />
        </PreviewSection>
      ) : null}
      {content.recent_treatments !== null ? (
        <PreviewSection id="resumen-finalizados" icon={CircleCheck} title="Tratamientos finalizados recientes" truncated={truncated('recent_treatments')}>
          <p className="mb-3 text-sm text-muted">Los que terminaron en los últimos 90 días.</p>
          <TreatmentList treatments={content.recent_treatments} empty="Ningún tratamiento finalizado en los últimos 90 días para incluir." />
        </PreviewSection>
      ) : null}
      {content.dose_history !== null ? (
        <PreviewSection id="resumen-tomas" icon={History} title="Registro de tomas" truncated={truncated('dose_history')}>
          <p className="mb-3 text-sm text-muted">
            Del {formatEffectiveDate(content.dose_history.start_date)} al {formatEffectiveDate(content.dose_history.end_date)}. Los recuentos describen el estado de las tomas.
          </p>
          {content.dose_history.generation_limited_by_consent ? (
            <Alert tone="info" title="Se muestran las tomas guardadas" className="mb-3">
              <p>Falta un consentimiento vigente para completar las tomas. Los recuentos pueden estar incompletos.</p>
            </Alert>
          ) : null}
          {content.dose_history.medications.length === 0 ? (
            <p className="text-muted">
              {content.dose_history.generation_limited_by_consent
                ? 'No hay tomas guardadas para incluir con esta selección.'
                : 'Ninguna toma en ese período para incluir.'}
            </p>
          ) : (
            <ul className="summary-list" role="list">
              {content.dose_history.medications.map((counts, index) => (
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
    </>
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
