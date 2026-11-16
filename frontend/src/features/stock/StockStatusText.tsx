import { useStockAlerts } from '../../hooks/useStockAlerts';
import { cn } from '../../utils/cn';

/**
 * One line with the current state of the low-stock alerts, for the agenda panels.
 * Operational only: how many alerts are open, never a judgement about the treatment.
 */
export function StockStatusText({ className }: { className?: string }) {
  const { alerts, isLoading, loadError } = useStockAlerts();

  const text = isLoading
    ? 'Revisando tus avisos de stock…'
    : loadError !== null
      ? 'No pudimos revisar tus avisos de stock.'
      : alerts.length === 0
        ? 'No tenés avisos de stock bajo.'
        : alerts.length === 1
          ? 'Tenés 1 aviso de stock bajo.'
          : `Tenés ${alerts.length} avisos de stock bajo.`;

  return <p className={cn('stock-status-text', className)} data-low={alerts.length > 0}>{text}</p>;
}
