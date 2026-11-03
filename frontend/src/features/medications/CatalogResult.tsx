import { CheckCircle2, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import type { CatalogMedication } from '../../types/catalog';
import { MedicationComposition, MedicationDetails } from './MedicationDetails';

interface CatalogResultProps {
  item: CatalogMedication;
  workspace: boolean;
  added: boolean;
  adding: boolean;
  disabled: boolean;
  actionLabel: string;
  onSelect: () => void;
}

export function CatalogResult({ item, workspace, added, adding, disabled, actionLabel, onSelect }: CatalogResultProps) {
  const id = useId();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsButtonRef = useRef<HTMLButtonElement>(null);
  const identity = `${item.name}, ${item.composition}, ${item.presentation}, ${item.laboratory}${item.barcode ? `, ${item.barcode}` : ''}`;
  const action = <Button appearance="brand" type="button" variant={workspace ? 'primary' : 'secondary'}
    className={workspace ? `catalog-workspace-add bg-focus hover:bg-brand${added ? ' disabled:bg-landing-soft disabled:text-focus ring-1 ring-focus' : ''}` : undefined}
    disabled={disabled || added} aria-label={`${added ? 'Ya agregado' : adding ? 'Agregando' : actionLabel}: ${identity}`}
    onClick={onSelect}>
    {added ? <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> : workspace ? <Plus className="size-4 shrink-0" aria-hidden="true" /> : null}
    {adding ? 'Agregando…' : added ? workspace ? 'En tu lista' : 'Ya agregado' : actionLabel}
  </Button>;

  if (!workspace) return <li className={`catalog-result${added ? ' catalog-result-added' : ''}`}>
    <div className="catalog-result-heading"><p className="catalog-result-name">{item.name}</p>
      {added ? <span className="catalog-added-label"><CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />En tu lista</span> : null}</div>
    <MedicationDetails product={item} />
    <div className="catalog-result-actions">{action}</div>
  </li>;

  return <li className="catalog-workspace-result" onKeyDown={(event) => {
    if (event.key === 'Escape' && detailsOpen) { event.preventDefault(); setDetailsOpen(false); detailsButtonRef.current?.focus(); }
  }}>
    <div className="catalog-workspace-columns">
      <div className="catalog-workspace-identity"><h3 className="catalog-result-name">{item.name}</h3><MedicationComposition product={item} /></div>
      <dl className="catalog-workspace-presentation"><dt>Presentación</dt><dd className="font-semibold">{item.presentation}</dd><dt className="sr-only">Forma farmacéutica</dt><dd className="text-sm text-muted">{item.pharmaceutical_form}</dd></dl>
      <dl className="catalog-workspace-laboratory"><dt>Laboratorio</dt><dd>{item.laboratory}</dd></dl>
      <div className="catalog-workspace-actions">{action}
        <button ref={detailsButtonRef} type="button" className="catalog-details-toggle" aria-expanded={detailsOpen} aria-controls={`${id}-details`}
          aria-label={`${detailsOpen ? 'Ocultar' : 'Ver'} detalles: ${identity}`} onClick={() => setDetailsOpen(!detailsOpen)}>
          {detailsOpen ? 'Ocultar detalles' : 'Ver detalles'}
        </button>
      </div>
    </div>
    <div id={`${id}-details`} hidden={!detailsOpen} className="catalog-workspace-details">
      {detailsOpen ? <>
        <MedicationDetails product={item} />
        {!item.barcode ? <p className="mt-3 text-sm text-muted">Código de barras no informado en la fuente.</p> : null}
      </> : null}
    </div>
  </li>;
}
