import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { StockAlert } from '../../types/stockAlert';
import { describeDoses } from '../../utils/medication';

export interface StockAlertsProps {
  alerts: StockAlert[];
  loadError: string | null;
  onRetry: () => void;
  /** Opens the stock update of that medication. */
  onUpdate: (medicationId: number) => void;
}

/**
 * The open low-stock alerts (HU20) of «Stock y reposición», inside its own section
 * and heading. Each one only informs: nothing is bought and the stock does not change.
 */
export function StockAlerts({ alerts, loadError, onRetry, onUpdate }: StockAlertsProps) {
  if (loadError === null && alerts.length === 0) return null;

  return (
    <div aria-live="polite" className="flex flex-col gap-3">
      {loadError !== null ? (
        <Alert tone="error" title="No pudimos revisar tus avisos de stock">
          <p>{loadError}</p>
          <Button appearance="brand" variant="secondary" className="mt-3 px-3 py-2 text-sm" onClick={onRetry}>
            Reintentar
          </Button>
        </Alert>
      ) : null}
      {alerts.map((alert) => (
        <Alert key={alert.id} tone="warning" title={`Se te está acabando ${alert.medication_name}`}>
          <p>
            {alert.presentation}: con el stock que cargaste {describeDoses(alert.remaining_doses)}. Tu umbral
            de aviso es de {alert.threshold_doses} {alert.threshold_doses === 1 ? 'toma' : 'tomas'}.
          </p>
          <p className="mt-1">Este aviso no compra nada ni cambia tu stock: la reposición la gestionás vos.</p>
          <Button
            appearance="brand"
            variant="secondary"
            className="mt-3 px-3 py-2 text-sm"
            aria-label={`Actualizar stock de ${alert.medication_name}`}
            onClick={() => onUpdate(alert.medication_id)}
          >
            Actualizar stock
          </Button>
        </Alert>
      ))}
    </div>
  );
}
