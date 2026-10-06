import { useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMedications } from '../../hooks/useMedications';
import type { Medication, MedicationPayload } from '../../types/medication';
import { MedicationForm } from './MedicationForm';
import { MedicationItem } from './MedicationItem';

export function MedicationsPage() {
  const {
    medications,
    isLoading,
    loadError,
    reload,
    createMedication,
    updateMedication,
    removeMedication,
  } = useMedications();

  const [notice, setNotice] = useState<string | null>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);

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
    // El elemento desaparece: el foco pasa al título de la lista.
    listHeadingRef.current?.focus();
  }

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-900">Mis medicamentos</h1>
      <p className="mt-2 text-slate-700">
        Registrá tus medicamentos para poder usarlos después en tus tratamientos. Los campos
        marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <section
        aria-labelledby="agregar-titulo"
        className="mt-8 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300"
      >
        <h2 id="agregar-titulo" className="mb-4 text-xl font-semibold text-slate-900">
          Agregar medicamento
        </h2>
        <MedicationForm
          label="Agregar medicamento"
          submitLabel="Agregar medicamento"
          submittingLabel="Guardando…"
          resetOnSuccess
          onSubmit={handleCreate}
        />
      </section>

      <div aria-live="polite" className="mt-6">
        {notice !== null ? <Alert tone="success" title={notice} /> : null}
      </div>

      <section aria-labelledby="lista-titulo" className="mt-8">
        <h2
          id="lista-titulo"
          ref={listHeadingRef}
          tabIndex={-1}
          className="mb-4 text-xl font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
        >
          Medicamentos registrados
        </h2>

        {isLoading ? (
          <p aria-live="polite" className="text-slate-700">
            Cargando tus medicamentos…
          </p>
        ) : loadError !== null ? (
          <div className="flex flex-col items-start gap-4">
            <Alert tone="error" title="No pudimos cargar tus medicamentos">
              <p>{loadError}</p>
            </Alert>
            <Button type="button" variant="secondary" onClick={() => void reload()}>
              Reintentar
            </Button>
          </div>
        ) : medications.length === 0 ? (
          <Alert tone="info" title="Todavía no registraste medicamentos">
            <p>Usá el formulario de arriba para agregar el primero.</p>
          </Alert>
        ) : (
          <ul className="flex flex-col gap-4">
            {medications.map((medication) => (
              <MedicationItem
                key={medication.id}
                medication={medication}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}