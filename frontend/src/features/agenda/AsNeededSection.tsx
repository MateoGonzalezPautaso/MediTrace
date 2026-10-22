import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { TimeField } from '../../components/ui/TimeField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { registerAsNeededDose } from '../../services/doseService';
import { extractErrorMessage, extractValidationIssues, isConsentRequiredError, issueRootField } from '../../services/errors';
import { listTreatments } from '../../services/treatmentService';
import type { Dose } from '../../types/dose';
import type { TreatmentDetail } from '../../types/treatment';
import { formatTimeInZone, zonedTimeToInstant } from '../../utils/zonedTime';
import { historyDate } from '../doses/historyDates';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface Props { timeZone: string; ready?: boolean; onRegistered: (dose: Dose) => void }

export function AsNeededSection({ timeZone, onRegistered, ready = true }: Props) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const id = useId();
  function close() { setOpen(false); document.getElementById(`${id}-open`)?.focus(); }
  return (
    <section className="mt-6 min-w-0" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-semibold">Según necesidad</h2>
      <p className="mt-2 text-sm text-muted">Registrá lo que tomaste según tu indicación profesional. No genera pendientes ni recordatorios automáticos.</p>
      <Button id={`${id}-open`} appearance="brand" variant="secondary" className="mt-3"
        disabled={pending || !ready}
        aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen((value) => !value)}>
        Registrar toma según necesidad
      </Button>
      {open && <AsNeededForm id={`${id}-form`} timeZone={timeZone} onRegistered={onRegistered} onCancel={close} onSavingChange={setPending} />}
    </section>
  );
}

export function AsNeededForm({ id, timeZone: initialTimeZone, onRegistered, onCancel, onSavingChange }: Props & { id: string; onCancel: () => void; onSavingChange?: (saving: boolean) => void }) {
  const [timeZone] = useState(initialTimeZone);
  const [treatments, setTreatments] = useState<TreatmentDetail[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [values, setValues] = useState(() => ({
    treatment_id: '', quantity: '', date: historyDate(new Date(), timeZone), time: formatTimeInZone(new Date(), timeZone),
  }));
  type Field = keyof typeof values;
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedCount, setFailedCount] = useState(0);
  const errorRef = useFocusOnFailure(failedCount);
  const formRef = useRef<HTMLFormElement>(null);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    let cancelled = false;
    listTreatments().then((items) => {
      if (!cancelled) setTreatments(items.filter((item) => item.schedule_type === 'as_needed'));
    }).catch((failure: unknown) => { if (!cancelled) setLoadError(extractErrorMessage(failure)); });
    return () => { cancelled = true; };
  }, [reload]);

  useEffect(() => { if (treatments !== null) selectRef.current?.focus(); }, [treatments]);
  useEffect(() => { if (notice !== null && !saving) selectRef.current?.focus(); }, [notice, saving]);

  function change(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value,
      ...(field === 'treatment_id' ? { quantity: treatments?.find((item) => item.id === Number(value))?.quantity ?? '' } : {}),
    }));
    setErrors({}); setError(null); setNotice(null); setRequiresConsent(false);
  }
  function fail(fields: Partial<Record<Field, string>>, message: string) {
    setErrors(fields); setError(message);
    const first = Object.keys(fields)[0];
    const input = first ? formRef.current?.elements.namedItem(first) : null;
    if (input instanceof HTMLElement) requestAnimationFrame(() => input.focus());
    else setFailedCount((count) => count + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const problems: Partial<Record<Field, string>> = {};
    if (!treatments?.some((item) => item.id === Number(values.treatment_id))) problems.treatment_id = 'Seleccioná un tratamiento según necesidad.';
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(values.quantity) || Number(values.quantity) <= 0) problems.quantity = 'Ingresá una cantidad positiva con hasta 3 decimales.';
    let instant: Date | null = null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) problems.date = 'Ingresá una fecha válida.';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.time)) problems.time = 'Ingresá una hora válida en formato 24 horas.';
    if (!problems.date && !problems.time) {
      instant = zonedTimeToInstant(values.date, values.time, timeZone);
      if (Number.isNaN(instant.getTime()) || historyDate(instant, timeZone) !== values.date || formatTimeInZone(instant, timeZone) !== values.time) problems.time = 'La fecha y hora no existen en la zona de tu cuenta.';
      else if (instant.getTime() > Date.now()) problems.time = 'No podés registrar una toma en el futuro.';
    }
    if (Object.keys(problems).length || instant === null) { fail(problems, 'Revisá los campos marcados.'); return; }
    const fingerprint = JSON.stringify(values);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setSaving(true); setError(null); setNotice(null); setRequiresConsent(false);
    onSavingChange?.(true);
    try {
      const dose = await registerAsNeededDose({ treatment_id: Number(values.treatment_id), quantity: values.quantity,
        occurred_at: instant.toISOString(), client_request_id: request.current.key });
      request.current = null;
      setNotice('Toma según necesidad registrada correctamente. Podés consultarla en el historial.');
      onRegistered(dose);
      setValues((current) => ({ ...current, treatment_id: '', quantity: '' }));
    } catch (failure) {
      const fields: Partial<Record<Field, string>> = {};
      for (const issue of extractValidationIssues(failure)) {
        const field = issueRootField(issue);
        if (field === 'quantity' || field === 'treatment_id') fields[field] = issue.msg;
        if (field === 'occurred_at') fields.time = issue.msg;
      }
      setRequiresConsent(isConsentRequiredError(failure));
      fail(fields, extractErrorMessage(failure));
    } finally { setSaving(false); onSavingChange?.(false); }
  }

  return (
    <form ref={formRef} id={id} aria-label="Registrar toma según necesidad" noValidate aria-busy={saving}
      className="mt-4 flex min-w-0 flex-col gap-4 rounded-lg border border-control-border bg-surface p-4"
      onKeyDown={(event) => { if (event.key === 'Escape' && !saving) { event.stopPropagation(); onCancel(); } }}
      onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-muted">Fecha y hora en la zona de tu cuenta: {timeZone}.</p>
      {loadError ? <Alert tone="error" title={loadError}><Button type="button" appearance="brand" variant="secondary" onClick={() => { setLoadError(null); setReload((key) => key + 1); }}>Reintentar</Button></Alert>
        : treatments === null ? <p role="status">Cargando tratamientos…</p>
        : treatments.length === 0 ? <p>No hay tratamientos según necesidad. <Link to="/tratamientos/nuevo" className="treatment-text-link underline">Crear tratamiento</Link></p>
        : <>
          <label htmlFor={`${id}-treatment`} className="font-semibold">Tratamiento <span aria-hidden="true">*</span></label>
          <select ref={selectRef} id={`${id}-treatment`} name="treatment_id" required aria-required="true" disabled={saving}
            value={values.treatment_id} aria-invalid={Boolean(errors.treatment_id)} aria-describedby={errors.treatment_id ? `${id}-treatment-error` : undefined}
            onChange={(event) => change('treatment_id', event.target.value)} className="min-h-12 w-full min-w-0 rounded border border-control-border bg-surface px-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <option value="">Seleccioná un tratamiento</option>
            {treatments.map((item) => <option key={item.id} value={item.id}>{item.medication.name} — {item.medication.presentation}{item.status === 'finished' ? ' (finalizado)' : ''}</option>)}
          </select>
          {errors.treatment_id && <p id={`${id}-treatment-error`} className="text-danger">{errors.treatment_id}</p>}
          <TextField appearance="brand" label="Cantidad utilizada" name="quantity" type="number" min="0.001" max="999999999.999" step="0.001" autoComplete="off"
            hint="En las unidades del medicamento, según tu indicación profesional." value={values.quantity} onChange={(value) => change('quantity', value)} error={errors.quantity} isSubmitting={saving} />
          <TextField appearance="brand" label="Fecha de la toma" name="date" type="date" autoComplete="off" value={values.date} onChange={(value) => change('date', value)} error={errors.date} isSubmitting={saving} />
          <TimeField label="Hora de la toma" name="time" value={values.time} onChange={(value) => change('time', value)} error={errors.time} isSubmitting={saving} />
          <Button appearance="brand" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar toma realizada'}</Button>
        </>}
      <div aria-live="assertive">{error && <Alert tone="error" title={error} focusRef={errorRef}>{requiresConsent && <ConsentRequiredLink />}</Alert>}</div>
      <div role="status">{notice && <Alert tone="success" title={notice} />}</div>
      <Button appearance="brand" variant="secondary" type="button" disabled={saving} onClick={onCancel}>Cancelar</Button>
    </form>
  );
}
