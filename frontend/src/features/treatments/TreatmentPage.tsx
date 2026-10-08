import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useMedications } from '../../hooks/useMedications';
import { createTreatment } from '../../services/treatmentService';
import type { Treatment, TreatmentPayload } from '../../types/treatment';
import { formatEffectiveDate } from '../../utils/date';
import { TreatmentForm } from './TreatmentForm';

export function TreatmentPage() {
  const { medications, isLoading, loadError, reload } = useMedications();
  const { getValidAccessToken } = useAuth();
  const [created, setCreated] = useState<Treatment | null>(null);

  async function handleCreate(payload: TreatmentPayload): Promise<void> {
    setCreated(null);
    const token = await getValidAccessToken();
    if (token === null) throw new Error('La sesión expiró.');
    setCreated(await createTreatment(token, payload));
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-900">Crear tratamiento</h1>
      <p className="mt-2 text-slate-700">
        Cargá el tratamiento según tu indicación profesional. Los campos marcados con
        {' '}<span aria-hidden="true">*</span> son obligatorios.
      </p>
      <div className="mt-8">
        {isLoading ? (
          <p aria-live="polite">Cargando tus medicamentos…</p>
        ) : loadError ? (
          <div className="flex flex-col items-start gap-4">
            <Alert tone="error" title="No pudimos cargar tus medicamentos">
              <p>{loadError}</p>
            </Alert>
            <Button type="button" variant="secondary" onClick={reload}>
              Reintentar
            </Button>
          </div>
        ) : medications.length === 0 ? (
          <Alert tone="info" title="Primero registrá un medicamento">
            <Link to="/medicamentos" className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
              Ir a mis medicamentos
            </Link>
          </Alert>
        ) : (
          <TreatmentForm medications={medications} onSubmit={handleCreate} />
        )}
      </div>
      <div aria-live="polite" className="mt-6">
        {created ? (
          <Alert tone="success" title="Tratamiento creado correctamente">
            <p>
              {medications.find((item) => item.id === created.medication_id)?.name}:
              {' '}{Number(created.quantity)} por toma, cada {created.frequency_hours} horas.
            </p>
            <p>
              Inicio: {formatEffectiveDate(created.start_date)}. {created.end_date === null
                ? 'Tratamiento continuo, sin fecha de finalización.'
                : `Finalización: ${formatEffectiveDate(created.end_date)}.`}
            </p>
            <Link to={`/tratamientos/${created.id}/horarios`} className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
              Configurar los horarios de las tomas
            </Link>
          </Alert>
        ) : null}
      </div>
    </main>
  );
}
