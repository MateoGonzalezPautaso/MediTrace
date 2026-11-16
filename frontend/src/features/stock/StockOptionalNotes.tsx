import { Info } from 'lucide-react';

import type { Medication } from '../../types/medication';
import { normalizeStockValue } from '../../utils/medication';

/**
 * What the person has not set up yet in the stock of a medication. Both are
 * optional (HU18, HU20): this is information with a way forward, never a warning,
 * so it uses the info colour and says «Opcional» in text, not only in colour.
 */
export function StockOptionalNotes({ medication }: { medication: Medication }) {
  const stockMissing = normalizeStockValue(medication.stock_quantity) === null;
  const thresholdMissing = medication.low_stock_threshold === null;
  if (!stockMissing && !thresholdMissing) return null;

  return (
    <ul className="stock-optional-notes" aria-label={`Datos opcionales sin cargar de ${medication.name}`}>
      {stockMissing ? (
        <li className="stock-optional-note">
          <Info className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="stock-optional-note-title">Cantidad sin informar <span className="stock-optional-tag">Opcional</span></span>{' '}
            {thresholdMissing
              ? 'Si la cargás, se descuenta sola con cada toma realizada.'
              : 'Cargala para que funcione el aviso de stock bajo; después se descuenta sola con cada toma realizada.'}
          </span>
        </li>
      ) : null}
      {thresholdMissing ? (
        <li className="stock-optional-note">
          <Info className="size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="stock-optional-note-title">Sin aviso de stock bajo <span className="stock-optional-tag">Opcional</span></span>{' '}
            Si querés, elegí con cuántas tomas restantes te avisamos para reponerlo a tiempo.
          </span>
        </li>
      ) : null}
    </ul>
  );
}
