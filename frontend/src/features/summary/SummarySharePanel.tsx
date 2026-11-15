import { Check, CircleCheck, Copy, Link2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useSummarySharing } from '../../hooks/useSummarySharing';
import { formatTimestamp } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

const PRESETS = [
  { hours: '1', label: '1 hora' },
  { hours: '24', label: '24 horas' },
  { hours: '72', label: '72 horas', hint: 'máximo' },
] as const;

/** Selects the whole link but keeps its start (the site) in view, ready to copy. */
function selectFromStart(input: HTMLInputElement | null) {
  input?.setSelectionRange(0, input.value.length, 'backward');
  if (input) input.scrollLeft = 0;
}

/**
 * Sharing one version (HU27) in three clear steps: start, choose how long the link
 * works, and copy or email the link. Each step replaces the previous one, so the
 * button that was pressed never stays on screen as if nothing had happened.
 */
export function SummarySharePanel({ summaryId, onLinkCreated }: { summaryId: string; onLinkCreated?: () => void }) {
  const form = useSummarySharing(summaryId, onLinkCreated);
  const { hoursRef, urlRef, recipientRef, errorRef } = form;
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const id = useId();
  const firstChoiceRef = useRef<HTMLInputElement>(null);
  const step = !open ? 'start' : form.link ? 'done' : 'choose';

  useEffect(() => {
    if (step === 'choose' && !custom) firstChoiceRef.current?.focus();
  }, [step, custom]);
  useEffect(() => {
    if (form.link) { urlRef.current?.focus(); selectFromStart(urlRef.current); }
  }, [form.link, urlRef]);
  useEffect(() => {
    if (custom) hoursRef.current?.focus();
  }, [custom, hoursRef]);

  function finish() {
    setOpen(false); setCustom(false); form.reset(); form.setHours('24');
    requestAnimationFrame(() => document.getElementById(`${id}-start`)?.focus());
  }
  function another() {
    form.reset(); setCustom(false); form.setHours('24');
  }
  function choosePreset(hours: string) { setCustom(false); form.setHours(hours); }

  return (
    <section className="summary-panel summary-share-panel" aria-labelledby={`${id}-title`}
      onKeyDown={(event) => { if (event.key === 'Escape' && open && !form.pending) { event.stopPropagation(); finish(); } }}>
      <div className="summary-share-panel-heading">
        <span className="summary-section-icon"><Link2 className="size-5 shrink-0" aria-hidden="true" /></span>
        <h2 id={`${id}-title`} className="text-xl font-semibold">Compartir esta versión</h2>
      </div>

      {step === 'start' ? (
        <>
          <p className="mt-3 text-sm text-muted">
            Creá un enlace temporal: quien lo reciba puede leer esta versión sin iniciar sesión, pero no modificarla. Cada
            vez que lo abra, vas a ver su nombre y la hora en «Enlaces y accesos».
          </p>
          <Button id={`${id}-start`} appearance="brand" className="mt-4 w-full sm:w-auto" onClick={() => setOpen(true)}>
            <Link2 className="size-5 shrink-0" aria-hidden="true" />
            Crear enlace para compartir
          </Button>
        </>
      ) : null}

      {step === 'choose' ? (
        <form noValidate aria-label="Crear enlace temporal" aria-busy={form.pending} className="mt-4 flex flex-col gap-4"
          onSubmit={(event) => { event.preventDefault(); void form.create(); }}>
          <fieldset className="summary-fieldset" disabled={form.pending}>
            <legend className="font-semibold">¿Por cuánto tiempo va a funcionar?</legend>
            <p className="mt-1 text-sm text-muted">Después de ese plazo, el enlace deja de abrir el resumen.</p>
            <div className="summary-duration-options mt-3">
              {PRESETS.map((preset) => (
                <label key={preset.hours} className="summary-duration-option">
                  <input type="radio" name={`${id}-duration`} value={preset.hours}
                    ref={preset.hours === '24' ? firstChoiceRef : undefined}
                    checked={!custom && form.hours === preset.hours} onChange={() => choosePreset(preset.hours)} />
                  <span>{preset.label}{'hint' in preset ? <span className="summary-duration-hint">({preset.hint})</span> : null}</span>
                </label>
              ))}
              <label className="summary-duration-option">
                <input type="radio" name={`${id}-duration`} value="custom" checked={custom} onChange={() => setCustom(true)} />
                <span>Otra</span>
              </label>
            </div>
          </fieldset>
          {custom ? (
            <TextField appearance="brand" name="expires_in_hours" label="Duración del enlace (horas)" type="number"
              min="1" max="72" step="1" autoComplete="off" hint="Un número entero entre 1 y 72."
              value={form.hours} onChange={form.setHours} error={form.hoursError} inputRef={hoursRef} isSubmitting={form.pending} />
          ) : form.hoursError ? <p className="summary-share-error" role="alert">{form.hoursError}</p> : null}
          <div className="summary-share-actions">
            <Button appearance="brand" type="submit" disabled={form.pending}>{form.pending ? 'Creando…' : 'Crear enlace'}</Button>
            <Button appearance="brand" variant="secondary" disabled={form.pending} onClick={finish}>Cancelar</Button>
          </div>
        </form>
      ) : null}

      {step === 'done' && form.link ? (
        <div className="mt-4 flex min-w-0 flex-col gap-4">
          <div className="summary-share-ready">
            <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="font-semibold">Enlace listo</h3>
              <p className="text-sm">
                Funciona hasta el <time dateTime={form.link.expires_at}>{formatTimestamp(form.link.expires_at)}</time>.
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor={`${id}-url`} className="font-semibold">Enlace para compartir</label>
            <div className="summary-share-url">
              <input id={`${id}-url`} ref={urlRef} readOnly value={form.link.url} aria-describedby={`${id}-url-hint`}
                className="summary-share-url-input" onFocus={(event) => selectFromStart(event.currentTarget)} />
              <Button appearance="brand" variant={form.copied ? 'secondary' : 'primary'} className="summary-share-copy"
                disabled={form.pending} onClick={() => void form.copy()}>
                {form.copied ? <Check className="size-5 shrink-0" aria-hidden="true" /> : <Copy className="size-5 shrink-0" aria-hidden="true" />}
                {form.copied ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
            <p id={`${id}-url-hint`} className="text-sm text-muted">
              Copialo ahora: por seguridad, no lo volvemos a mostrar. Compartilo solo con quien elijas.
            </p>
          </div>
          {form.link.email_available ? (
            <form noValidate aria-label="Enviar enlace por email" aria-busy={form.pending}
              className="summary-share-email" onSubmit={(event) => { event.preventDefault(); void form.email(); }}>
              <TextField appearance="brand" name="recipient" label="O enviarlo por email" type="email" autoComplete="email"
                value={form.recipient} onChange={form.setRecipient} error={form.recipientError} inputRef={recipientRef}
                isSubmitting={form.pending} hint="El correo lleva solo el enlace, sin adjuntar ni copiar el resumen." />
              <Button appearance="brand" variant="secondary" type="submit" disabled={form.pending}>Enviar enlace por email</Button>
              {form.emailSent ? (
                <p className="summary-share-sent"><Check className="size-4 shrink-0" aria-hidden="true" />Correo enviado.</p>
              ) : null}
            </form>
          ) : <p className="text-sm text-muted">El envío por email no está configurado en este entorno: copiá el enlace.</p>}
          <div className="summary-share-actions">
            <Button appearance="brand" variant="secondary" disabled={form.pending} onClick={finish}>Listo</Button>
            <Button appearance="brand" variant="secondary" disabled={form.pending} onClick={another}>Crear otro enlace</Button>
          </div>
        </div>
      ) : null}

      <div aria-live="assertive">
        {form.error ? (
          <Alert tone="error" title={form.error} focusRef={errorRef} className="mt-4">
            {form.consentRequired ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>
      <div role="status" className="sr-only">{form.notice}</div>
    </section>
  );
}
