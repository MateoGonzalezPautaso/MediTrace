import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useStockAlerts } from '../../hooks/useStockAlerts';
import { describeDoses } from '../../utils/medication';

/** How many alerts are named before summarizing the rest. */
const NAMED_ALERTS = 3;

/**
 * Low-stock alerts (HU20) where the person lands after signing in. It only
 * informs and leads to the stock page; it buys nothing and changes nothing.
 * Nothing is shown while loading, without alerts or when the request fails:
 * the agenda does not depend on it and the stock page explains the error.
 */
export function StockAlertsNotice() {
  const { alerts } = useStockAlerts();
  if (alerts.length === 0) return null;

  const named = alerts.slice(0, NAMED_ALERTS);
  const others = alerts.length - named.length;

  return (
    <section className="stock-notice" aria-labelledby="stock-notice-title">
      <AlertTriangle size={22} aria-hidden="true" className="shrink-0" />
      <div className="min-w-0">
        <h2 id="stock-notice-title" className="font-semibold">
          {alerts.length === 1 ? 'Se te está acabando un medicamento' : `Se te están acabando ${alerts.length} medicamentos`}
        </h2>
        <ul className="stock-notice-list">
          {named.map((alert) => (
            <li key={alert.id}>
              <span className="font-semibold">{alert.medication_name}</span> · {alert.presentation}: {describeDoses(alert.remaining_doses)}.
            </li>
          ))}
        </ul>
        {others > 0 ? <p className="mt-1 text-sm">{others === 1 ? 'Y 1 medicamento más.' : `Y ${others} medicamentos más.`}</p> : null}
        <Link to="/stock" className="stock-notice-link">Ver stock y reposición</Link>
      </div>
    </section>
  );
}
