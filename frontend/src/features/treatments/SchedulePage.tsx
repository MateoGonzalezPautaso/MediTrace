import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatmentSchedule } from '../../hooks/useTreatmentSchedule';
import type { SchedulePayload } from '../../types/schedule';
import { ScheduleForm } from './ScheduleForm';

export function SchedulePage() {
  const { treatmentId } = useParams();
  const id = Number(treatmentId);
  if (!/^[1-9]\d*$/.test(treatmentId ?? '')) {
    return <Navigate to="/tratamientos" replace />;
  }
  return <ScheduleContent key={id} treatmentId={id} />;
}

function ScheduleContent({ treatmentId }: { treatmentId: number }) {
  const { schedule, isLoading, loadError, reload, saveSchedule } = useTreatmentSchedule(treatmentId);
  const [saved, setSaved] = useState<string[] | null>(null);

  async function handleSave(payload: SchedulePayload): Promise<void> {
    setSaved(null);
    const result = await saveSchedule(payload);
    setSaved(result.times);
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <Link to={`/tratamientos/${treatmentId}`} className="inline-flex min-h-11 items-center gap-2 rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
        <ArrowLeft className="size-5" aria-hidden="true" />
        Volver al tratamiento
      </Link>
      <h1 className="mt-6 text-2xl font-bold text-slate-900">Configurar horarios</h1>
      <p className="mt-2 text-slate-700">
        Definí a qué hora corresponde cada toma, según tu indicación profesional. Los campos
        marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>
      <div className="mt-8">
        {isLoading ? (
          <p aria-live="polite">Cargando los horarios del tratamiento…</p>
        ) : loadError || schedule === null ? (
          <div className="flex flex-col items-start gap-4">
            <Alert tone="error" title="No pudimos cargar los horarios">
              <p>{loadError}</p>
            </Alert>
            <Button type="button" variant="secondary" onClick={reload}>
              Reintentar
            </Button>
          </div>
        ) : (
          <ScheduleForm savedTimes={schedule.times} requiredTimes={schedule.required_times}
            frequencyHours={schedule.frequency_hours} onSubmit={handleSave} />
        )}
      </div>
      <div aria-live="polite" className="mt-6">
        {saved ? (
          <Alert tone="success" title="Horarios guardados correctamente">
            <p>Tomas a las {saved.join(', ')}.</p>
          </Alert>
        ) : null}
      </div>
    </main>
  );
}
