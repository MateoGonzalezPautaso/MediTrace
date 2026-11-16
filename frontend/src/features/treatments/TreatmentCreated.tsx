import { CalendarDays, Check, Clock, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import type { TreatmentDetail } from '../../types/treatment';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatQuantity } from '../../utils/treatment';

interface TreatmentCreatedProps {
  treatment: TreatmentDetail;
  onCreateAnother: () => void;
}

/**
 * Replaces the form once the treatment is saved, so the result cannot go
 * unnoticed. A fixed treatment has no doses until its times are set, so that
 * step is the single primary action.
 */
export function TreatmentCreated({ treatment, onCreateAnother }: TreatmentCreatedProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const asNeeded = treatment.schedule_type === 'as_needed';

  useEffect(() => { headingRef.current?.focus(); }, []);

  return (
    <section aria-labelledby="treatment-created-title" className="treatment-created">
      <div className="treatment-created-header">
        <span className="treatment-created-icon" aria-hidden="true"><Check className="size-7" strokeWidth={2.5} /></span>
        <div className="min-w-0">
          <h2 id="treatment-created-title" ref={headingRef} tabIndex={-1} className="treatment-created-title">
            Tratamiento creado
          </h2>
          <p className="mt-1 text-muted">Guardamos estos datos en tus tratamientos.</p>
        </div>
      </div>

      <dl className="treatment-created-facts">
        <div className="treatment-created-fact-wide">
          <dt>Medicamento</dt>
          <dd>{treatment.medication.name} — {treatment.medication.presentation}</dd>
        </div>
        <div><dt>Cantidad por toma</dt><dd>{formatQuantity(treatment.quantity)}</dd></div>
        <div><dt>Frecuencia</dt><dd>{formatFrequency(treatment.frequency_hours)}</dd></div>
        <div><dt>Inicio</dt><dd>{formatEffectiveDate(treatment.start_date)}</dd></div>
        <div>
          <dt>Finalización</dt>
          <dd>{treatment.end_date === null ? 'Continuo, sin fecha de finalización' : formatEffectiveDate(treatment.end_date)}</dd>
        </div>
      </dl>

      {asNeeded ? (
        <div className="treatment-created-next">
          <p className="font-semibold text-ink">Cómo seguir</p>
          <p className="mt-1 text-muted">
            Este tratamiento no tiene horarios fijos: registrás cada toma desde la agenda. No se generan pendientes ni recordatorios automáticos.
          </p>
        </div>
      ) : (
        <div className="treatment-created-next">
          <p className="font-semibold text-ink">Falta un paso: configurar los horarios</p>
          <p className="mt-1 text-muted">
            Hasta que indiques a qué hora corresponde cada toma, este tratamiento no genera tomas en tu agenda ni recordatorios.
          </p>
          <ol className="treatment-created-steps" aria-label="Pasos para empezar el tratamiento">
            <li data-state="done">
              <span className="treatment-created-step-mark" aria-hidden="true"><Check className="size-4" strokeWidth={3} /></span>
              <span>Crear el tratamiento <span className="treatment-created-step-state">(listo)</span></span>
            </li>
            <li data-state="pending">
              <span className="treatment-created-step-mark" aria-hidden="true">2</span>
              <span>Configurar los horarios <span className="treatment-created-step-state">(pendiente)</span></span>
            </li>
          </ol>
        </div>
      )}

      <div className="treatment-created-actions">
        <Button appearance="brand" asChild>
          {asNeeded ? (
            <Link to="/agenda"><CalendarDays className="size-5 shrink-0" aria-hidden="true" />Ir a la agenda</Link>
          ) : (
            <Link to={`/tratamientos/${treatment.id}/horarios`}><Clock className="size-5 shrink-0" aria-hidden="true" />Configurar horarios</Link>
          )}
        </Button>
        <Button appearance="brand" type="button" variant="secondary" onClick={onCreateAnother}>
          <Plus className="size-5 shrink-0" aria-hidden="true" />Crear otro tratamiento
        </Button>
      </div>
    </section>
  );
}
