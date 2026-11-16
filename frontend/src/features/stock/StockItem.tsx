import { AlertTriangle, Bell, Package, Pencil } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Button } from '../../components/ui/Button';
import type { Medication, MedicationPayload } from '../../types/medication';
import type { StockAlert } from '../../types/stockAlert';
import { formatTimestamp } from '../../utils/date';
import { describeDoses, describeStock, describeThreshold, isSameStock, normalizeStockValue, stockInputValue } from '../../utils/medication';
import { MedicationForm } from '../medications/MedicationForm';
import { StockOptionalNotes } from './StockOptionalNotes';

export interface StockItemProps {
  medication: Medication;
  /** Open low-stock alert of this medication (HU20), if any. */
  alert?: StockAlert;
  /** Null while unknown: then nothing is said about active treatments. */
  inActiveTreatment: boolean | null;
  isEditing: boolean;
  /** Increments when the edit button must take the focus back (save, cancel). */
  focusRequest: number;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (changes: Partial<MedicationPayload>) => Promise<void>;
}

/** One medication of the stock page: what is left, its alert and a quick update. */
export function StockItem({ medication, alert, inActiveTreatment, isEditing, focusRequest, onEdit, onCancel, onSave }: StockItemProps) {
  // Button does not forward refs: the item finds its own button to return the focus.
  const itemRef = useRef<HTMLLIElement>(null);
  const stock = normalizeStockValue(medication.stock_quantity);
  const headingId = `stock-item-${medication.id}`;

  useEffect(() => {
    if (focusRequest > 0) itemRef.current?.querySelector<HTMLButtonElement>('[data-action="edit-stock"]')?.focus();
  }, [focusRequest]);

  async function handleSubmit(payload: MedicationPayload): Promise<void> {
    // Only the stock fields, and only when they changed (same rule as Mi lista).
    const changes: Partial<MedicationPayload> = {};
    const nextStock = payload.stock_quantity ?? null;
    if ('stock_quantity' in payload && !isSameStock(medication.stock_quantity, nextStock)) {
      changes.stock_quantity = nextStock;
    }
    const nextThreshold = payload.low_stock_threshold ?? null;
    if ('low_stock_threshold' in payload && nextThreshold !== medication.low_stock_threshold) {
      changes.low_stock_threshold = nextThreshold;
    }
    await onSave(changes);
  }

  return (
    <li ref={itemRef} data-medication-id={medication.id} className="stock-item" data-low={alert !== undefined}>
      <div className="stock-item-heading">
        <h3 id={headingId} className="text-lg font-semibold break-words">{medication.name}</h3>
        <p className="text-sm text-muted break-words">{medication.presentation}</p>
      </div>

      <p className="stock-item-quantity">
        <Package className="size-5 shrink-0" aria-hidden="true" />
        <span>
          <span className="stock-item-label">Cantidad disponible</span>
          <span className="stock-item-value">{describeStock(medication.stock_quantity)}</span>
        </span>
      </p>

      <div className="stock-item-status">
        {alert !== undefined ? (
          <p className="stock-status stock-status-low">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>Stock bajo: {describeDoses(alert.remaining_doses)}</span>
          </p>
        ) : null}
        {medication.low_stock_threshold !== null ? (
          <p className="stock-item-meta">
            <Bell className="size-4 shrink-0" aria-hidden="true" />
            <span>{describeThreshold(medication.low_stock_threshold)}</span>
          </p>
        ) : null}
        {medication.stock_updated_at !== null ? (
          <p className="stock-item-meta stock-item-meta-plain">Última actualización: {formatTimestamp(medication.stock_updated_at)}</p>
        ) : null}
        <StockOptionalNotes medication={medication} />
        {medication.low_stock_threshold !== null && stock !== null && inActiveTreatment === false ? (
          <p className="stock-item-meta stock-item-meta-plain">El aviso se calcula con la cantidad por toma de un tratamiento activo; este medicamento no tiene ninguno.</p>
        ) : null}
      </div>

      {isEditing ? (
        <div className="stock-item-form">
          <MedicationForm
            label={`Actualizar el stock de ${medication.name}`}
            submitLabel="Guardar stock"
            submittingLabel="Guardando…"
            initialValues={{
              name: medication.name,
              presentation: medication.presentation,
              stock_quantity: stockInputValue(medication.stock_quantity),
              low_stock_threshold: medication.low_stock_threshold === null ? '' : String(medication.low_stock_threshold),
            }}
            fields="stock"
            focusOnMount
            onSubmit={handleSubmit}
            onCancel={onCancel}
          />
        </div>
      ) : (
        <div className="stock-item-actions">
          <Button data-action="edit-stock" appearance="brand" variant="secondary" aria-label={`Actualizar stock de ${medication.name}`} onClick={onEdit}>
            <Pencil className="size-4 shrink-0" aria-hidden="true" />Actualizar stock
          </Button>
        </div>
      )}
    </li>
  );
}
