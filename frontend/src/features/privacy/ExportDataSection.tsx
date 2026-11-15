import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Download } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import {
  extractErrorMessage, extractValidationIssues, issueRootField,
} from '../../services/errors';
import { requestDataExport } from '../../services/userDataService';
import { downloadFile } from '../../utils/download';

const INCLUDED_DATA = [
  'Los datos de tu cuenta: correo, nombre y zona horaria.',
  'Tus medicamentos, incluidos los que ya eliminaste de tu lista, con su stock.',
  'Tus tratamientos y sus horarios.',
  'El registro de tus tomas: realizadas, omitidas y pospuestas.',
  'Tus alertas de stock bajo y los ajustes de recordatorios.',
  'Las invitaciones que enviaste a cuidadores y lo que les compartís.',
  'Tus decisiones de consentimiento y la actividad de tu cuenta.',
];

interface ExportDataSectionProps {
  /**
   * Grows each time another part of the page asks to open this step (the
   * «Exportar mis datos primero» shortcut of the account deletion).
   */
  openRequest?: number;
}

export function ExportDataSection({ openRequest = 0 }: ExportDataSectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [handledRequest, setHandledRequest] = useState(openRequest);
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | undefined>(undefined);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [failure, setFailure] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLDivElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const restoreFocus = useRef(false);

  // Adjusting state while rendering (instead of in an effect) opens the step in
  // the same render; the effect below then moves the focus to its heading.
  if (openRequest !== handledRequest) {
    setHandledRequest(openRequest);
    if (!isOpen) {
      setDownloadedFile(null);
      setIsOpen(true);
    }
  }

  // Al cerrar con Cancelar o Escape el foco vuelve al botón que abrió el paso.
  useEffect(() => {
    if (!isOpen && restoreFocus.current) {
      opener.current?.querySelector('button')?.focus();
      restoreFocus.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) heading.current?.focus();
  }, [isOpen, handledRequest]);

  // Un rechazo apunta al campo de la contraseña o, si no, al aviso de error.
  useEffect(() => {
    if (failure === 0) return;
    if (passwordError) passwordInput.current?.focus();
    else errorRef.current?.focus();
  }, [failure, passwordError]);

  useEffect(() => {
    if (downloadedFile !== null) resultRef.current?.focus();
  }, [downloadedFile]);

  function open() {
    setDownloadedFile(null);
    setIsOpen(true);
  }

  function cancel() {
    if (busy.current) return;
    restoreFocus.current = true;
    setIsOpen(false);
    setPassword('');
    setError(null);
    setPasswordError(undefined);
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && isOpen && !busy.current) {
      event.preventDefault();
      cancel();
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setError(null);
    if (password === '') {
      setPasswordError('Ingresá tu contraseña actual.');
      setFailure((value) => value + 1);
      return;
    }
    setPasswordError(undefined);
    busy.current = true;
    setIsSubmitting(true);
    try {
      const file = await requestDataExport({ password });
      downloadFile(file.filename, file.blob);
      setPassword('');
      setIsOpen(false);
      setDownloadedFile(file.filename);
    } catch (cause) {
      const issues = extractValidationIssues(cause);
      const fieldMessage = issues.find((issue) => issueRootField(issue) === 'password')?.msg;
      setPasswordError(fieldMessage);
      // Con un error en el campo no se repite el mensaje en el aviso.
      setError(fieldMessage === undefined ? extractErrorMessage(cause) : null);
      setPassword('');
      setFailure((value) => value + 1);
    } finally {
      busy.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="privacy-card" aria-labelledby="export-title" onKeyDown={keyDown}>
      <h3 id="export-title" className="privacy-card-title">Exportar mis datos</h3>
      <p className="mt-3 text-sm text-muted">
        Descargá una copia de tu información de MediTrace en un documento PDF, con títulos
        y tablas en español.
      </p>
      {downloadedFile !== null && !isOpen ? (
        <Alert tone="success" title="Tu copia se descargó" focusRef={resultRef} className="mt-4">
          <p>
            Se descargó el archivo <span className="font-semibold">{downloadedFile}</span>.
            Revisá la carpeta de descargas de tu navegador.
          </p>
        </Alert>
      ) : null}
      {!isOpen ? (
        <div ref={opener}>
          <Button appearance="brand" className="mt-4" onClick={open}>
            <Download size={18} aria-hidden="true" /> Exportar mis datos
          </Button>
        </div>
      ) : (
        <form
          noValidate
          aria-labelledby="export-confirm-title"
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => void submit(event)}
          aria-busy={isSubmitting}
        >
          <h4
            id="export-confirm-title"
            ref={heading}
            tabIndex={-1}
            className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            Qué incluye tu copia
          </h4>
          <ul id="export-included" className="flex list-disc flex-col gap-2 pl-5 text-sm">
            {INCLUDED_DATA.map((text) => <li key={text}>{text}</li>)}
          </ul>
          <p className="text-sm">
            No incluye tu contraseña ni datos de otras personas.
          </p>
          <Alert tone="warning" title="Guardá el archivo en un lugar seguro">
            <p>
              El archivo no está cifrado y contiene tus datos de salud. No lo compartas por
              medios inseguros ni lo dejes en una computadora de uso compartido.
            </p>
          </Alert>
          {/* Solo deshabilita los controles mientras se envía: sin rol de grupo, no se anuncia un «grupo» sin nombre. */}
          <fieldset role="none" disabled={isSubmitting} className="min-w-0">
            <TextField
              appearance="brand"
              name="export-password"
              type="password"
              label="Contraseña actual"
              hint="La pedimos para confirmar que sos vos."
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              inputRef={passwordInput}
              error={passwordError}
              isSubmitting={isSubmitting}
              maxLength={72}
              describedBy="export-included"
            />
          </fieldset>
          {error !== null ? (
            <Alert tone="error" title="No pudimos exportar tus datos" focusRef={errorRef}>
              <p>{error}</p>
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Preparando tu archivo…' : 'Descargar mis datos'}
            </Button>
            <Button appearance="brand" variant="secondary" onClick={cancel} disabled={isSubmitting}>
              Cancelar
            </Button>
          </div>
          <p role="status" className="text-sm">
            {isSubmitting ? 'Estamos armando tu archivo. No cierres esta pantalla.' : ''}
          </p>
        </form>
      )}
    </section>
  );
}