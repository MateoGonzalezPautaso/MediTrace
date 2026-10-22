import { ArrowDown, Pill } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMedications } from '../../hooks/useMedications';
import type { Medication, MedicationPayload } from '../../types/medication';
import { MedicationForm } from './MedicationForm';
import { MedicationItem } from './MedicationItem';
import { CatalogSearch } from './CatalogSearch';

export function MedicationsPage() {
  const {
    medications,
    isLoading,
    loadError,
    reload,
    createMedication,
    addFromCatalog,
    updateMedication,
    removeMedication,
  } = useMedications();

  const [notice, setNotice] = useState<string | null>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const createSectionRef = useRef<HTMLElement>(null);

  function focusCreateForm() {
    createSectionRef.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
  }

  function retryLoading() {
    // The retry button disappears while loading; keep focus within the list.
    listHeadingRef.current?.focus();
    reload();
  }

  async function handleCreate(payload: MedicationPayload): Promise<void> {
    setNotice(null);
    const created = await createMedication(payload);
    setNotice(`Se agregó «${created.name}» a tus medicamentos.`);
  }

  async function handleUpdate(id: number, payload: MedicationPayload): Promise<void> {
    setNotice(null);
    const updated = await updateMedication(id, payload);
    setNotice(`Se guardaron los cambios de «${updated.name}».`);
  }

  async function handleDelete(medication: Medication): Promise<void> {
    setNotice(null);
    await removeMedication(medication.id);
    setNotice(`Se eliminó «${medication.name}».`);
    // The removed item no longer exists, so focus moves to the list heading.
    listHeadingRef.current?.focus();
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content medication-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Mis medicamentos</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Elegí medicamentos del catálogo compartido o cargalos manualmente para usarlos en tus tratamientos.
          </p>
          <a href="#medication-create" className="medication-form-link" onClick={(event) => { event.preventDefault(); focusCreateForm(); }}>
            Ir al formulario<ArrowDown className="size-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div aria-live="polite" className="medication-notice">
        {notice !== null ? <Alert tone="success" title={notice} /> : null}
      </div>

      <div className="medication-columns">
        <section aria-labelledby="lista-titulo" className="min-w-0">
          <div className="medication-section-heading">
            <h2 id="lista-titulo" ref={listHeadingRef} tabIndex={-1} className="text-xl font-semibold">
              Medicamentos registrados
            </h2>
            {!isLoading && loadError === null ? (
              <span className="medication-count" aria-label={`${medications.length} medicamentos registrados`}>
                {medications.length}
              </span>
            ) : null}
          </div>

          {isLoading ? (
            <div className="medication-state" role="status">
              <p className="font-medium">Cargando tus medicamentos…</p>
              <p className="mt-2 text-sm text-muted">Podés usar el formulario mientras cargan.</p>
            </div>
          ) : loadError !== null ? (
            <div className="medication-state flex flex-col items-start gap-4" role="alert">
              <Alert tone="error" title="No pudimos cargar tus medicamentos"><p>{loadError}</p></Alert>
              <Button appearance="brand" variant="secondary" onClick={retryLoading}>Reintentar</Button>
            </div>
          ) : medications.length === 0 ? (
            <div className="medication-state">
              <span className="medication-empty-icon"><Pill size={24} aria-hidden="true" /></span>
              <h3 className="mt-4 text-lg font-semibold">Todavía no registraste medicamentos</h3>
              <p className="mt-2 text-muted">Agregá el primero con el nombre y la presentación que figuran en el envase.</p>
            </div>
          ) : (
            <ul className="medication-list" role="list">
              {medications.map((medication) => (
                <MedicationItem key={medication.id} medication={medication} onUpdate={handleUpdate} onDelete={handleDelete} />
              ))}
            </ul>
          )}
        </section>

        <section id="medication-create" ref={createSectionRef} aria-labelledby="agregar-titulo" className="medication-create">
          <div className="medication-section-heading">
            <h2 id="agregar-titulo" className="text-xl font-semibold">Agregar medicamento</h2>
          </div>
          <a href="#manual-medication" className="mb-4 inline-flex min-h-11 items-center font-semibold text-focus underline"
            onClick={(event) => { event.preventDefault(); focusCreateForm(); }}>Cargar un medicamento manualmente</a>
          <CatalogSearch selectedIds={medications.flatMap((item) => item.catalog_medication_id ? [item.catalog_medication_id] : [])}
            onSelect={async (item) => { await addFromCatalog(item.id); }} />
          <h3 id="manual-medication" className="mb-3 mt-8 text-lg font-semibold">Cargar manualmente</h3>
          <p className="mb-6 text-sm text-muted">
            Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
          </p>
          <MedicationForm label="Agregar medicamento" submitLabel="Agregar medicamento" submittingLabel="Guardando…" resetOnSuccess onSubmit={handleCreate} />
        </section>
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
