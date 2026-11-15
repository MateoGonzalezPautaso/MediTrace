import { useEffect, useId, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useSummarySharing } from '../../hooks/useSummarySharing';
import { formatTimestamp } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

export function SummarySharePanel({ summaryId, onLinkCreated }: { summaryId: string; onLinkCreated?: () => void }) {
  const form = useSummarySharing(summaryId, onLinkCreated);
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => { if (open) form.hoursRef.current?.focus(); }, [open, form.hoursRef]);
  useEffect(() => {
    if (form.link) { form.urlRef.current?.focus(); form.urlRef.current?.select(); }
  }, [form.link, form.urlRef]);
  function close() { setOpen(false); document.getElementById(`${id}-open`)?.focus(); }
  return (
    <section className="summary-panel mt-6" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-semibold">Compartir esta versión</h2>
      <p className="mt-2 text-sm text-muted">Quien tenga el enlace podrá leer esta versión sin iniciar sesión hasta su vencimiento. No podrá modificarla.</p>
      <Button id={`${id}-open`} appearance="brand" variant="secondary" className="mt-4" disabled={form.pending}
        aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen((value) => !value)}>
        Crear enlace temporal
      </Button>
      {open ? <div id={`${id}-form`} className="mt-4 flex min-w-0 flex-col gap-4"
        onKeyDown={(event) => { if (event.key === 'Escape' && !form.pending) { event.stopPropagation(); close(); } }}>
        <form noValidate aria-label="Crear enlace temporal" aria-busy={form.pending}
          className="flex flex-col items-start gap-4" onSubmit={(event) => { event.preventDefault(); void form.create(); }}>
          <TextField appearance="brand" name="expires_in_hours" label="Duración del enlace (horas)" type="number"
            min="1" max="72" step="1" autoComplete="off" hint="Entre 1 y 72 horas desde la creación del enlace."
            value={form.hours} onChange={form.setHours} error={form.hoursError} inputRef={form.hoursRef} isSubmitting={form.pending} />
          <Button appearance="brand" type="submit" disabled={form.pending}>{form.pending ? 'Procesando…' : form.link ? 'Crear otro enlace' : 'Generar enlace'}</Button>
        </form>
        {form.link ? <div className="flex min-w-0 flex-col gap-4">
          <p>Vence el <time dateTime={form.link.expires_at}>{formatTimestamp(form.link.expires_at)}</time>, en la zona horaria de este dispositivo.</p>
          <TextField appearance="brand" name="share_url" label="Enlace temporal" value={form.link.url} readOnly
            onChange={() => {}} inputRef={form.urlRef} autoComplete="off" optional
            hint="Copialo antes de salir de esta pantalla. Solo compartí este enlace con quien elijas." />
          <Button appearance="brand" variant="secondary" className="self-start" disabled={form.pending} onClick={() => void form.copy()}>Copiar enlace</Button>
          {form.link.email_available ? <form noValidate aria-label="Enviar enlace por email" aria-busy={form.pending}
            className="flex flex-col items-start gap-4" onSubmit={(event) => { event.preventDefault(); void form.email(); }}>
            <TextField appearance="brand" name="recipient" label="Email de destino" type="email" autoComplete="email"
              value={form.recipient} onChange={form.setRecipient} error={form.recipientError} inputRef={form.recipientRef}
              isSubmitting={form.pending} hint="El correo contiene el enlace, sin adjuntar ni copiar el resumen." />
            <Button appearance="brand" type="submit" disabled={form.pending}>Enviar enlace por email</Button>
          </form> : <p className="text-sm text-muted">El envío de correo no está configurado en este entorno. Podés copiar el enlace.</p>}
        </div> : null}
        <div aria-live="assertive">{form.error ? <Alert tone="error" title={form.error} focusRef={form.errorRef}>{form.consentRequired ? <ConsentRequiredLink /> : null}</Alert> : null}</div>
        <div role="status">{form.notice ? <Alert tone="success" title={form.notice} /> : null}</div>
        <Button appearance="brand" variant="secondary" disabled={form.pending} className="self-start" onClick={close}>Cerrar</Button>
      </div> : null}
    </section>
  );
}
