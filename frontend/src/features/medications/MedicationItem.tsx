import { Pencil, Pill, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { Medication, MedicationPayload } from '../../types/medication';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { MedicationForm } from './MedicationForm';

type ItemMode = 'view' | 'edit' | 'confirm-delete';

export interface MedicationItemProps {
  medication: Medication;
  onUpdate: (id: number, payload: MedicationPayload) => Promise<void>;
  onDelete: (medication: Medication) => Promise<void>;
}

export function MedicationItem({ medication, onUpdate, onDelete }: MedicationItemProps) {
  const [mode, setMode] = useState<ItemMode>('view');
  const [actionError, setActionError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const itemRef = useRef<HTMLLIElement>(null);
  const previousMode = useRef<ItemMode>('view');

  useEffect(() => {
    if (mode === 'confirm-delete') {
      // El foco arranca en la opción segura.
      itemRef.current
        ?.querySelector<HTMLButtonElement>('[data-action="cancel-delete"]')
        ?.focus();
    } else if (mode === 'view' && previousMode.current !== 'view') {
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="edit"]')?.focus();
    }
    previousMode.current = mode;
  }, [mode]);

  async function handleUpdate(payload: MedicationPayload): Promise<void> {
    const hasChanges =
      payload.name !== medication.name || payload.presentation !== medication.presentation;

    if (hasChanges) {
      await onUpdate(medication.id, payload);
    }
    setMode('view');
  }

  async function handleDelete(): Promise<void> {
    setIsDeleting(true);
    setActionError(null);
    setRequiresConsent(false);
    try {
      await onDelete(medication);
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setRequiresConsent(isConsentRequiredError(error));
      setMode('view');
    } finally {
      setIsDeleting(false);
    }
  }

  if (mode === 'edit') {
    return (
      <li className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">
          Editar {medication.name}
        </h3>
        <MedicationForm
          label={`Editar ${medication.name}`}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          initialValues={{ name: medication.name, presentation: medication.presentation }}
          focusOnMount
          onSubmit={handleUpdate}
          onCancel={() => setMode('view')}
        />
      </li>
    );
  }

  return (
    <li
      ref={itemRef}
      className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300"
    >
      <div className="flex items-start gap-3">
        <Pill className="mt-1 size-5 shrink-0 text-blue-800" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-slate-900 break-words">{medication.name}</h3>
          <p className="text-slate-700 break-words">{medication.presentation}</p>
        </div>
      </div>

      <div aria-live="assertive">
        {actionError !== null ? (
          <Alert tone="error" title={actionError}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      {mode === 'confirm-delete' ? (
        <div
          role="group"
          aria-label={`Confirmar eliminación de ${medication.name}`}
          className="flex flex-col gap-3 rounded-lg bg-red-50 p-4 ring-1 ring-red-300"
        >
          <p className="font-semibold text-red-900">
            ¿Querés eliminar «{medication.name}»? Esta acción no se puede deshacer.
          </p>
          <p className="text-sm text-red-900">
            Si lo usaste en tratamientos finalizados, ese historial se conserva.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              className="bg-red-700 hover:bg-red-800"
              disabled={isDeleting}
              onClick={() => void handleDelete()}
            >
              {isDeleting ? 'Eliminando…' : 'Sí, eliminar'}
            </Button>
            <Button
              data-action="cancel-delete"
              type="button"
              variant="secondary"
              disabled={isDeleting}
              onClick={() => setMode('view')}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button
            data-action="edit"
            type="button"
            variant="secondary"
            aria-label={`Editar ${medication.name}`}
            onClick={() => {
              setActionError(null);
              setMode('edit');
            }}
          >
            <Pencil className="size-5" aria-hidden="true" />
            Editar
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-label={`Eliminar ${medication.name}`}
            onClick={() => {
              setActionError(null);
              setMode('confirm-delete');
            }}
          >
            <Trash2 className="size-5" aria-hidden="true" />
            Eliminar
          </Button>
        </div>
      )}
    </li>
  );
}