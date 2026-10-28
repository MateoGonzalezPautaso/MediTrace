import { Pencil, Pill, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { Medication, MedicationPayload } from '../../types/medication';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { MedicationForm } from './MedicationForm';
import { MedicationDetails } from './MedicationDetails';

type ItemMode = 'view' | 'edit' | 'confirm-delete';
/** Button that gets the focus back when the item returns to view mode. */
type ReturnFocus = 'edit' | 'delete';

export interface MedicationItemProps {
  medication: Medication;
  onUpdate: (id: number, payload: MedicationPayload) => Promise<void>;
  onDelete: (medication: Medication) => Promise<void>;
  /** An active treatment uses it: the API refuses to delete it, so the item says so first. */
  inActiveTreatment?: boolean;
}

export function MedicationItem({ medication, onUpdate, onDelete, inActiveTreatment = false }: MedicationItemProps) {
  const [mode, setMode] = useState<ItemMode>('view');
  const [actionError, setActionError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteFailureCount, setDeleteFailureCount] = useState(0);

  const itemRef = useRef<HTMLLIElement>(null);
  const previousMode = useRef<ItemMode>('view');
  // null when something else takes the focus (the error alert of a failed deletion).
  const returnFocusTo = useRef<ReturnFocus | null>('edit');
  const actionErrorRef = useFocusOnFailure(deleteFailureCount);

  useEffect(() => {
    if (mode === 'confirm-delete') {
      // Start on the safe option when confirming a deletion.
      itemRef.current
        ?.querySelector<HTMLButtonElement>('[data-action="cancel-delete"]')
        ?.focus();
    } else if (mode === 'view' && previousMode.current !== 'view' && returnFocusTo.current !== null) {
      itemRef.current
        ?.querySelector<HTMLButtonElement>(`[data-action="${returnFocusTo.current}"]`)
        ?.focus();
    }
    previousMode.current = mode;
  }, [mode]);

  function backToView(focusTarget: ReturnFocus) {
    returnFocusTo.current = focusTarget;
    setMode('view');
  }

  async function handleUpdate(payload: MedicationPayload): Promise<void> {
    const hasChanges =
      payload.name !== medication.name || payload.presentation !== medication.presentation;

    if (hasChanges) {
      await onUpdate(medication.id, payload);
    }
    backToView('edit');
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
      // The confirmation closes: the focus goes to the error, not to a button.
      returnFocusTo.current = null;
      setDeleteFailureCount((current) => current + 1);
      setMode('view');
    } finally {
      setIsDeleting(false);
    }
  }

  if (mode === 'edit') {
    return (
      <li ref={itemRef} className="medication-item medication-item-editing">
        <h3 className="mb-5 text-lg font-semibold">
          Editar {medication.name}
        </h3>
        <MedicationForm
          label={`Editar ${medication.name}`}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          initialValues={{ name: medication.name, presentation: medication.presentation }}
          focusOnMount
          onSubmit={handleUpdate}
          onCancel={() => backToView('edit')}
        />
      </li>
    );
  }

  return (
    <li
      ref={itemRef}
      className={`medication-item${mode === 'confirm-delete' ? ' medication-item-confirming' : ''}`}
    >
      <div className="medication-item-summary">
        <span className="medication-item-icon"><Pill className="size-5 shrink-0" aria-hidden="true" /></span>
        <div className="medication-item-heading">
          <h3 className="text-lg font-semibold break-words">{medication.name}</h3>
          <span className="medication-item-source">
            <span className="medication-origin">{medication.catalog_medication_id ? 'Catálogo VNM' : 'Carga manual'}</span>
            {medication.catalog_medication_id ? <span>Solo lectura</span> : null}
          </span>
        </div>
        {medication.catalog_snapshot
          ? <MedicationDetails product={medication.catalog_snapshot} showBarcode={false} compact />
          : <p className="medication-item-presentation">{medication.presentation}</p>}
      </div>

      <div aria-live="assertive" className="medication-item-feedback">
        {actionError !== null ? (
          <Alert tone="error" title={actionError} focusRef={actionErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      {mode === 'confirm-delete' && inActiveTreatment ? (
        <div
          role="group"
          aria-label={`No se puede eliminar ${medication.name}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              backToView('delete');
            }
          }}
          className="medication-delete-confirmation"
        >
          <p className="font-semibold">
            «{medication.name}» se usa en un tratamiento activo, así que todavía no se puede eliminar.
          </p>
          <p className="text-sm">
            Vas a poder eliminarlo cuando ese tratamiento termine. Podés cambiar su fecha de fin en{' '}
            <Link to="/tratamientos" className="font-semibold underline">Tratamientos</Link>.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              appearance="brand"
              data-action="cancel-delete"
              type="button"
              variant="secondary"
              onClick={() => backToView('delete')}
            >
              Entendido
            </Button>
          </div>
        </div>
      ) : mode === 'confirm-delete' ? (
        <div
          role="group"
          aria-label={`Confirmar eliminación de ${medication.name}`}
          onKeyDown={(event) => {
            // Escape is the same as "Cancelar".
            if (event.key === 'Escape' && !isDeleting) {
              event.preventDefault();
              backToView('delete');
            }
          }}
          className="medication-delete-confirmation"
        >
          <p className="font-semibold">
            ¿Querés eliminar «{medication.name}»? Esta acción no se puede deshacer.
          </p>
          <p className="text-sm">
            Si lo usaste en tratamientos finalizados, ese historial se conserva.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              appearance="brand"
              data-action="cancel-delete"
              type="button"
              variant="secondary"
              disabled={isDeleting}
              onClick={() => backToView('delete')}
            >
              Cancelar
            </Button>
            <Button
              appearance="brand"
              type="button"
              className="bg-danger hover:bg-danger"
              disabled={isDeleting}
              onClick={() => void handleDelete()}
            >
              {isDeleting ? 'Eliminando…' : 'Sí, eliminar'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="medication-item-actions">
          {!medication.catalog_medication_id ? <Button
            appearance="brand"
            data-action="edit"
            type="button"
            variant="secondary"
            aria-label={`Editar ${medication.name}`}
            className="px-3 py-2 text-sm"
            onClick={() => {
              setActionError(null);
              setMode('edit');
            }}
          >
            <Pencil className="size-4 shrink-0" aria-hidden="true" />
            Editar
          </Button> : null}
          <Button
            appearance="brand"
            data-action="delete"
            type="button"
            variant="secondary"
            aria-label={`Eliminar ${medication.name}`}
            className="px-3 py-2 text-sm"
            onClick={() => {
              setActionError(null);
              setMode('confirm-delete');
            }}
          >
            <Trash2 className="size-4 shrink-0" aria-hidden="true" />
            Eliminar
          </Button>
        </div>
      )}
    </li>
  );
}
