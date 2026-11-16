import { AlertTriangle, Bell, Info, Package, Pencil, Pill, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { Medication, MedicationPayload } from '../../types/medication';
import type { StockAlert } from '../../types/stockAlert';
import { describeDoses, describeStock, describeThreshold } from '../../utils/medication';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { MedicationForm } from './MedicationForm';
import { MedicationDetails } from './MedicationDetails';

type ItemMode = 'view' | 'edit' | 'confirm-delete';
/** Button that gets the focus back when the item returns to view mode. */
type ReturnFocus = 'edit' | 'delete';

export interface MedicationItemProps {
  medication: Medication;
  onUpdate: (id: number, payload: Partial<MedicationPayload>) => Promise<void>;
  onDelete: (medication: Medication) => Promise<void>;
  /** An active treatment uses it: the API refuses to delete it, so the item says so first. */
  inActiveTreatment?: boolean;
  /** Open low-stock alert of this medication (HU20), if any. */
  lowStock?: StockAlert;
}

export function MedicationItem({ medication, onUpdate, onDelete, inActiveTreatment = false, lowStock }: MedicationItemProps) {
  const isFromCatalog = medication.catalog_medication_id != null;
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
    // Mi lista only edits what identifies the medication; the stock and its
    // threshold change in «Stock y reposición». Send only what changed.
    const changes: Partial<MedicationPayload> = {};
    if (payload.name !== medication.name) changes.name = payload.name;
    if (payload.presentation !== medication.presentation) {
      changes.presentation = payload.presentation;
    }

    if (Object.keys(changes).length > 0) {
      await onUpdate(medication.id, changes);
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
      <li ref={itemRef} data-medication-id={medication.id} className="medication-item medication-item-editing">
        <h3 className="mb-5 text-lg font-semibold">
          Editar {medication.name}
        </h3>
        <MedicationForm
          label={`Editar ${medication.name}`}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          initialValues={{
            name: medication.name,
            presentation: medication.presentation,
            stock_quantity: '',
            low_stock_threshold: '',
          }}
          fields="profile"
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
      data-medication-id={medication.id}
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
        <p className="medication-item-stock">
          <Package className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">Cantidad disponible:</span>{' '}
            {medication.stock_quantity === null ? <OptionalValue text={describeStock(null)} /> : describeStock(medication.stock_quantity)}
          </span>
        </p>

        <p className="medication-item-stock">
          <Bell className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">Aviso de stock bajo:</span>{' '}
            {medication.low_stock_threshold === null ? <OptionalValue text={describeThreshold(null)} /> : describeThreshold(medication.low_stock_threshold)}
          </span>
        </p>
        {lowStock ? (
          <p className="stock-status stock-status-low medication-item-stock-status">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>Stock bajo: {describeDoses(lowStock.remaining_doses)}</span>
          </p>
        ) : null}
        <Link to={`/stock?medicamento=${medication.id}`} className="history-text-link medication-item-stock-link"
          aria-label={`Actualizar stock de ${medication.name}`}>
          Actualizar stock
        </Link>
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
          {/* A catalog medication keeps its name and presentation (409 in the API):
              with the stock in «Stock y reposición», there is nothing to edit here. */}
          {isFromCatalog ? null : <Button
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
          </Button>}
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

/** An optional stock value not set up yet: informative, not a warning (HU18, HU20). */
function OptionalValue({ text }: { text: string }) {
  return (
    <span className="stock-optional-chip">
      <Info className="size-3.5 shrink-0" aria-hidden="true" />
      {text} (opcional)
    </span>
  );
}
