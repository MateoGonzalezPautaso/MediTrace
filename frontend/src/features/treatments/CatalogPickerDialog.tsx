import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import type { CatalogMedication } from '../../types/catalog';
import { CatalogSearch } from '../medications/CatalogSearch';

interface CatalogPickerDialogProps {
  onSelect: (item: CatalogMedication) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  onClose: () => void;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), a[href], summary, [tabindex="0"]';

/**
 * Searches the shared catalog over the treatment form. Title, «Cerrar» and the
 * search box stay in view; only the results scroll, so a long result list does
 * not push the form away.
 */
export function CatalogPickerDialog({ onSelect, onBusyChange, onClose }: CatalogPickerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    dialog?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  function close() {
    if (!isAdding) onClose();
  }

  return (
    <dialog ref={dialogRef} className="catalog-picker-dialog" aria-labelledby="catalog-picker-title"
      aria-describedby="catalog-picker-help"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <div className="catalog-picker-heading">
        <div className="min-w-0">
          <h2 id="catalog-picker-title" className="text-xl font-semibold">Elegir un medicamento del catálogo</h2>
          <p id="catalog-picker-help" className="mt-1 text-sm text-muted">
            Elegí la presentación que figura en tu envase. Se agrega a tus medicamentos y queda elegida en el tratamiento.
          </p>
        </div>
        <Button appearance="brand" variant="secondary" className="w-11 shrink-0 p-2" aria-label="Cerrar la búsqueda"
          disabled={isAdding} onClick={close}><X size={20} aria-hidden="true" /></Button>
      </div>
      <div className="catalog-picker-body">
        <CatalogSearch actionLabel="Usar en el tratamiento" onSelect={onSelect}
          onBusyChange={(busy) => { setIsAdding(busy); onBusyChange?.(busy); }} />
      </div>
    </dialog>
  );
}
