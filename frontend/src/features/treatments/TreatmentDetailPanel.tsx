import { Clock, Info, Pencil } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatmentSchedule } from '../../hooks/useTreatmentSchedule';
import type { TreatmentDetail } from '../../types/treatment';
import { formatEffectiveDate } from '../../utils/date';
import { describeStock } from '../../utils/medication';
import { formatFrequency, formatQuantity } from '../../utils/treatment';

interface TreatmentDetailPanelProps {
  treatment: TreatmentDetail;
  rowCount: number;
  focusOnOpen: boolean;
}

export function TreatmentDetailPanel({ treatment, rowCount, focusOnOpen }: TreatmentDetailPanelProps) {
  const { schedule, isLoading, loadError, reload } = useTreatmentSchedule(treatment.id);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasNoSchedule = !isLoading && loadError === null && schedule !== null && schedule.times.length === 0;

  useEffect(() => {
    if (focusOnOpen) headingRef.current?.focus();
  }, [focusOnOpen]);

  return (
    <section id="treatment-detail" aria-labelledby="treatment-detail-title" className="treatment-detail-region" style={{ gridRow: `1 / span ${rowCount}` }}>
      <div className="treatment-detail-card">
        <h2 id="treatment-detail-title" ref={headingRef} tabIndex={-1} className="rounded text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
          {treatment.medication.name}
        </h2>
        <p className="mt-3 text-sm font-semibold text-focus">
          {treatment.status_label} · {treatment.is_continuous ? 'Continuo' : 'Temporal'}
        </p>
        <p className="mt-5 text-muted">Presentación cargada: {treatment.medication.presentation}</p>
        <dl className="treatment-facts">
          <div>
            <dt className="text-sm font-medium text-muted">Cantidad por toma</dt>
            <dd className="mt-1 text-2xl font-semibold">{formatQuantity(treatment.quantity)}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-muted">Frecuencia</dt>
            <dd className="mt-1 text-2xl font-semibold">{formatFrequency(treatment.frequency_hours)}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-muted">Cantidad disponible</dt>
            <dd className="mt-1 text-lg font-semibold">{describeStock(treatment.medication.stock_quantity)}</dd>
            <dd><Link to={`/stock?medicamento=${treatment.medication.id}`} className="history-text-link min-h-11" aria-label={`Actualizar stock de ${treatment.medication.name}`}>Actualizar stock</Link></dd>
          </div>
        </dl>
        <div className="mt-5" aria-live="polite" aria-busy={isLoading}>
          {treatment.schedule_type === 'as_needed' ? <p>Sin horarios fijos. Registrá cada toma desde la agenda.</p> : isLoading ? <p className="text-muted">Cargando los horarios…</p> : loadError !== null ? (
            <div className="flex flex-col items-start gap-3">
              <Alert tone="error" title="No pudimos cargar los horarios"><p>{loadError}</p></Alert>
              <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar horarios</Button>
            </div>
          ) : hasNoSchedule ? (
            <div className="treatment-schedule-empty" data-active={treatment.status === 'active'}>
              <Clock size={26} className="shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="text-xl font-semibold">Sin horarios configurados</h3>
                {treatment.status === 'active' ? (
                  <>
                    <p className="mt-2">Configurá los horarios de las tomas de este tratamiento.</p>
                    <Button appearance="brand" asChild className="mt-4">
                      <Link to={`/tratamientos/${treatment.id}/horarios`}>Configurar horarios</Link>
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ) : schedule ? (
            <p className="font-semibold">Horarios: {schedule.times.map((time) => time.slice(0, 5)).join(' · ')}</p>
          ) : null}
        </div>
        <dl className="mt-5 space-y-2 text-muted">
          <div><dt className="inline">Inicio: </dt><dd className="inline">{formatEffectiveDate(treatment.start_date)}</dd></div>
          <div><dt className="inline">Finalización: </dt><dd className="inline">{treatment.end_date === null ? 'Sin fecha de finalización (tratamiento continuo)' : formatEffectiveDate(treatment.end_date)}</dd></div>
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {treatment.status === 'active' ? (
            <Button appearance="brand" variant="secondary" asChild>
              <Link to={`/tratamientos/${treatment.id}/editar`}><Pencil size={19} aria-hidden="true" />Editar tratamiento</Link>
            </Button>
          ) : null}
          {treatment.schedule_type !== 'as_needed' && treatment.status === 'active' && !hasNoSchedule ? (
            <Button appearance="brand" asChild>
              <Link to={`/tratamientos/${treatment.id}/horarios`}><Clock size={19} aria-hidden="true" />Configurar horarios</Link>
            </Button>
          ) : treatment.status === 'finished' ? <p className="text-sm text-muted">Este tratamiento finalizó. Podés consultar sus datos y horarios.</p> : null}
          <Link className="treatment-text-link" to={`/tratamientos/${treatment.id}`}>Abrir detalle completo</Link>
        </div>
      </div>
      <div className="treatment-availability-note">
        <Info size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">Funciones en progreso</h3>
          <p className="mt-1 text-sm">La indicación transcripta todavía no está disponible.</p>
        </div>
      </div>
    </section>
  );
}
