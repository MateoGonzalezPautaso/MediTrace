import { ArrowLeft } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMedications } from '../../hooks/useMedications';
import { createTreatment } from '../../services/treatmentService';
import type { TreatmentDetail, TreatmentPayload } from '../../types/treatment';
import { TreatmentCreated } from './TreatmentCreated';
import { TreatmentForm } from './TreatmentForm';

export function TreatmentPage() {
  const { medications, isLoading, loadError, reload } = useMedications();
  const [created, setCreated] = useState<TreatmentDetail | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function handleReload() {
    headingRef.current?.focus();
    reload();
  }

  function handleCreateAnother() {
    setCreated(null);
    // A presentation added from the catalog joins the personal list; the new form needs it.
    reload();
    headingRef.current?.focus();
  }

  async function handleCreate(payload: TreatmentPayload): Promise<void> {
    setCreated(await createTreatment(payload));
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-create-page focus:outline-none">
      <Link to="/tratamientos" className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver a mis tratamientos
      </Link>
      <h1 ref={headingRef} tabIndex={-1} className="mt-6 text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl">Crear tratamiento</h1>
      {created ? (
        <TreatmentCreated treatment={created} onCreateAnother={handleCreateAnother} />
      ) : (
        <>
          <p className="mt-2 max-w-2xl text-muted">
            Cargá el tratamiento según tu indicación profesional. Los campos marcados con
            {' '}<span aria-hidden="true">*</span><span className="sr-only">un asterisco</span> son obligatorios.
          </p>
          <div className="treatment-create-card mt-6">
            {isLoading ? (
              <p role="status" className="text-muted">Cargando tus medicamentos…</p>
            ) : loadError ? (
              <div className="flex flex-col items-start gap-4" role="alert">
                <Alert tone="error" title="No pudimos cargar tus medicamentos">
                  <p>{loadError}</p>
                </Alert>
                <Button appearance="brand" type="button" variant="secondary" onClick={handleReload}>
                  Reintentar
                </Button>
              </div>
            ) : (
              <>
                {medications.length === 0 ? <p className="mb-5 text-muted">
                  Buscá una presentación en el catálogo para empezar o cargá tu medicamento manualmente en{' '}
                  <Link to="/medicamentos" className="treatment-text-link underline">Ir a mis medicamentos</Link>.
                </p> : null}
                <TreatmentForm medications={medications} onSubmit={handleCreate} />
              </>
            )}
          </div>
        </>
      )}
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
