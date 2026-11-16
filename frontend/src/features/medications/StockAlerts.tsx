import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import type { StockAlert } from '../../types/stockAlert';
import { describeDoses } from '../../utils/medication';

export interface StockAlertsProps {
  alerts: StockAlert[];
  loadError: string | null;
  onRetry: () => void;
  /** Takes the person to the medication so they can update the stock. */
  onView: (medicationId: number) => void;
  /** Text of each alert's button; the accessible name adds the medication. */
  actionLabel?: string;
  /** Accessible name of each alert's button, e.g. "Ver X en mi lista". */
  actionName?: (medicationName: string) => string;
  /** Inside a section that already has its own heading: no landmark or outer margins. */
  embedded?: boolean;
}

export function StockAlerts({
  alerts,
  loadError,
  onRetry,
  onView,
  actionLabel = 'Ver en mi lista',
  actionName = (name) => `Ver ${name} en mi lista`,
  embedded = false,
}: StockAlertsProps) {
  if (loadError === null && alerts.length === 0) return null;
  const Wrapper = embedded ? 'div' : 'section';
  const wrapperProps = embedded
    ? { 'aria-live': 'polite' as const, className: 'flex flex-col gap-3' }
    : { 'aria-label': 'Avisos de stock bajo', 'aria-live': 'polite' as const, className: 'mb-6 mt-4 flex flex-col gap-3' };

  return (
    <Wrapper {...wrapperProps}>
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
            aria-label={actionName(alert.medication_name)}
            onClick={() => onView(alert.medication_id)}
          >
            {actionLabel}
          </Button>
        </Alert>
      ))}
    </Wrapper>
  );
}