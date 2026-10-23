import { Info } from 'lucide-react';

import type { CatalogMedication } from '../../types/catalog';

type ProductDetails = Pick<CatalogMedication,
  'composition' | 'composition_is_truncated' | 'pharmaceutical_form' | 'presentation' | 'laboratory' | 'barcode'>;

interface MedicationDetailsProps {
  product: ProductDetails;
  showBarcode?: boolean;
  compact?: boolean;
}

export function MedicationComposition({ product }: Pick<MedicationDetailsProps, 'product'>) {
  return <>
    <p className="medication-product-composition">{product.composition}</p>
    {product.composition_is_truncated ? (
      <p className="medication-product-warning">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        <span>Composición incompleta en la fuente importada. Verificá el envase.</span>
      </p>
    ) : null}
  </>;
}

/** Keep the source's composition and package text complete in both kinds of cards. */
export function MedicationDetails({ product, showBarcode = true, compact = false }: MedicationDetailsProps) {
  return (
    <div className={`medication-product${compact ? ' medication-product-compact' : ''}`}>
      <MedicationComposition product={product} />
      <dl className="medication-product-details">
        <div><dt>Forma farmacéutica</dt><dd>{product.pharmaceutical_form}</dd></div>
        <div><dt>Envase</dt><dd>{product.presentation}</dd></div>
        <div className="medication-product-laboratory"><dt>Laboratorio</dt><dd>{product.laboratory}</dd></div>
      </dl>
      {showBarcode && product.barcode ? <p className="medication-product-barcode">Código de barras: {product.barcode}</p> : null}
    </div>
  );
}
