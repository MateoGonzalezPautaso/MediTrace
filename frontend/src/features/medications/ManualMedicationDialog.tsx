import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import type { MedicationPayload } from '../../types/medication';
import { MedicationForm } from './MedicationForm';
import type { ScanProposal } from '../../types/medicationScan';
import { MedicationPhotoScan } from './MedicationPhotoScan';

interface ManualMedicationDialogProps {
  initialName: string;
  onSubmit: (payload: MedicationPayload) => Promise<void>;
  onDismiss: () => void;
}

export function ManualMedicationDialog({ initialName, onSubmit, onDismiss }: ManualMedicationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [suggestion, setSuggestion] = useState<ScanProposal | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    dialog?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="medication-manual-dialog" aria-labelledby="manual-medication-title"
      aria-describedby="manual-medication-help"
      onCancel={(event) => { event.preventDefault(); if (!isSaving) onDismiss(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          if (!isSaving) onDismiss();
        }
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type="file"]), a[href]'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <div className="medication-dialog-heading">
        <h2 id="manual-medication-title" className="text-xl font-semibold">Cargar un medicamento manualmente</h2>
        <Button appearance="brand" variant="secondary" className="min-w-11 p-2" aria-label="Cerrar carga manual"
          disabled={isSaving} onClick={onDismiss}><X size={20} aria-hidden="true" /></Button>
      </div>
      <p id="manual-medication-help" className="my-5 text-sm text-muted">
        {initialName ? 'Usamos tu búsqueda como nombre inicial. Revisalo y copiá la presentación del envase.' : 'Copiá el nombre y la presentación del envase.'}
        {' '}Los campos marcados con * son obligatorios. Se guardará en tu lista personal.
      </p>
      <MedicationPhotoScan onProposal={(proposal) => setSuggestion({ ...proposal })} />
      <MedicationForm label="Agregar medicamento" submitLabel="Agregar medicamento" submittingLabel="Guardando…"
        suggestion={suggestion}
        initialValues={{ name: initialName, presentation: '', stock_quantity: '', low_stock_threshold: ''}} onCancel={onDismiss}
        onSubmit={async (payload) => {
          setIsSaving(true);
          try { await onSubmit(payload); }
          finally { setIsSaving(false); }
        }} />
    </dialog>
  );
}
