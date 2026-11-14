import { useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { BellOff, BellRing, Info, Mail, Send } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useReminderSettings } from '../../hooks/useReminderSettings';
import type { Feedback } from '../../hooks/useReminderSettings';
import { cn } from '../../utils/cn';
import { needsHomeScreenForPush } from '../../utils/pushNotifications';
import type { PushSupport } from '../../utils/pushNotifications';

interface PushStatus {
  label: string;
  help: string;
  active: boolean;
}

function pushStatus(support: PushSupport, serverAvailable: boolean, subscribed: boolean): PushStatus {
  if (!serverAvailable) {
    return { label: 'No disponibles', help: 'El servidor de MediTrace todavía no tiene configuradas las notificaciones del navegador. Podés usar el correo y la agenda.', active: false };
  }
  if (support === 'unsupported' && needsHomeScreenForPush()) {
    return {
      label: 'En iPhone y iPad, desde la pantalla de inicio',
      help: 'Agregá MediTrace a la pantalla de inicio: en Safari, tocá Compartir y después «Agregar a inicio». Abrí MediTrace desde ese ícono y activalas acá. Mientras tanto, podés usar el correo y la agenda.',
      active: false,
    };
  }
  if (support === 'unsupported') {
    return { label: 'Este navegador no las admite', help: 'Probá con otro navegador actualizado o usá el correo y la agenda.', active: false };
  }
  if (support === 'insecure') {
    return { label: 'Requieren una conexión segura', help: 'Las notificaciones solo funcionan cuando MediTrace se abre con https.', active: false };
  }
  if (support === 'denied') {
    return {
      label: 'Bloqueadas en este navegador',
      help: 'Para activarlas, permití las notificaciones de este sitio desde la configuración del navegador (el ícono junto a la dirección) y volvé a esta pantalla.',
      active: false,
    };
  }
  if (subscribed) {
    return {
      label: 'Activadas en este navegador',
      help: 'Este navegador muestra un aviso cuando corresponde una toma, aunque MediTrace esté cerrado, siempre que el navegador esté abierto. El aviso dice solo la hora; qué medicamento te toca lo ves en la agenda. Si cerrás la sesión o entra otra cuenta en este navegador, deja de recibirlos. Activalas en cada navegador donde quieras recibirlas.',
      active: true,
    };
  }
  return {
    label: support === 'granted' ? 'Desactivadas en este navegador' : 'Navegador compatible · permiso no solicitado',
    help: 'Necesitan tu permiso. Funcionan en cada navegador donde las actives, también con MediTrace cerrado. El aviso dice solo la hora de la toma, sin el medicamento.',
    active: false,
  };
}

function FeedbackText({ feedback }: { feedback: Feedback | null }) {
  return (
    <p role="status" className={cn('text-sm font-semibold', feedback?.tone === 'error' ? 'text-danger' : 'text-focus')}>
      {feedback?.text ?? ''}
    </p>
  );
}

/** Tarjeta «Recordatorios» de Configuración y privacidad (HU11). */
export function ReminderSettings() {
  const reminders = useReminderSettings();
  const { settings } = reminders;
  const emailInputRef = useRef<HTMLInputElement>(null);
  const saveAlertRef = useFocusOnFailure(reminders.saveFailures);

  useEffect(() => {
    if (reminders.emailFailures > 0) emailInputRef.current?.focus();
  }, [reminders.emailFailures]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void reminders.saveEmail();
  }

  const push = settings === null ? null : pushStatus(reminders.support, settings.channels.push_available, reminders.browserSubscribed);
  const canRequestPush = settings !== null && settings.channels.push_available && (reminders.support === 'default' || reminders.support === 'granted');
  const emailAvailable = settings?.channels.email_available ?? false;
  const emailPending = settings !== null && settings.email_enabled && !settings.email_verified;
  const hasChannel = settings !== null && (settings.push_subscriptions > 0 || (settings.email_enabled && settings.email_verified));

  return (
    <section className="privacy-card" aria-labelledby="reminders-title">
      <h2 id="reminders-title" className="privacy-card-title">Recordatorios</h2>
      <div className="privacy-info mt-4">
        <Info size={20} className="shrink-0" aria-hidden="true" />
        <div><h3 className="font-semibold">La agenda es tu referencia principal</h3>
          <p className="mt-1 text-sm">Los avisos complementan la agenda: no se garantiza su entrega y nunca registran una toma automáticamente.</p>
        </div>
      </div>

      {reminders.loadError !== null ? (
        <Alert tone="error" title="No pudimos cargar tus recordatorios" className="mt-5">
          <p>{reminders.loadError}</p>
          <Button appearance="brand" variant="secondary" className="mt-3" onClick={reminders.reload}>Reintentar recordatorios</Button>
        </Alert>
      ) : null}
      {settings === null && reminders.loadError === null ? <p role="status" className="mt-5 text-sm text-muted">Cargando tus recordatorios…</p> : null}

      {settings !== null && push !== null ? (
        <>
          <section className="reminder-block" aria-labelledby="reminder-push-title">
            <h3 id="reminder-push-title" className="font-semibold">Notificaciones del navegador</h3>
            <p className={cn('reminder-state', push.active && 'reminder-state-on')}>
              {push.active ? <BellRing size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />} {push.label}
            </p>
            <p id="reminder-push-help" className="mt-2 text-sm text-muted">{push.help}</p>
            {settings.push_subscriptions > 0 && !reminders.browserSubscribed ? (
              <p className="mt-2 text-sm text-muted">
                {settings.push_subscriptions === 1 ? 'Ya están activadas en otro navegador.' : `Ya están activadas en ${settings.push_subscriptions} navegadores.`}
              </p>
            ) : null}
            {reminders.browserSubscribed ? (
              <Button appearance="brand" variant="secondary" className="mt-4" aria-disabled={reminders.pushBusy || undefined} aria-describedby="reminder-push-help"
                onClick={() => void reminders.disablePush()}>
                {reminders.pushBusy ? 'Desactivando…' : 'Desactivar en este navegador'}
              </Button>
            ) : canRequestPush ? (
              <Button appearance="brand" variant="secondary" className="mt-4" aria-disabled={reminders.pushBusy || undefined} aria-describedby="reminder-push-help"
                onClick={() => void reminders.enablePush()}>
                {reminders.pushBusy ? 'Activando…' : reminders.support === 'granted' ? 'Activar en este navegador' : 'Solicitar permiso de notificaciones'}
              </Button>
            ) : null}
            <div className="mt-2"><FeedbackText feedback={reminders.pushFeedback} /></div>
          </section>

          {emailAvailable || settings.email_enabled ? (
            <form className="reminder-block" aria-labelledby="reminder-email-title" noValidate onSubmit={handleSubmit}>
              <h3 id="reminder-email-title" className="font-semibold">Correo</h3>
              <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3" htmlFor="reminder-email-enabled">
                <input id="reminder-email-enabled" type="checkbox" className="mt-0.5 size-6 shrink-0 accent-focus" checked={reminders.emailEnabled}
                  disabled={reminders.saving} aria-describedby="reminder-email-help"
                  onChange={(event) => void reminders.changeEmailEnabled(event.target.checked)} />
                <span><span className="font-semibold">Recibir también los recordatorios por correo</span>
                  <span id="reminder-email-help" className="mt-1 block text-sm text-muted">
                    El correo incluye el nombre del medicamento y la cantidad. Usá una casilla a la que solo vos accedas.
                  </span>
                </span>
              </label>
              {reminders.emailEnabled ? (
                <div className="mt-4">
                  <TextField appearance="brand" label="Correo para los recordatorios" name="reminder-email" type="email" autoComplete="email"
                    value={reminders.email} onChange={reminders.setEmail} error={reminders.emailError} isSubmitting={reminders.saving}
                    inputRef={emailInputRef} />
                </div>
              ) : null}
              {emailPending && !reminders.emailChanged ? (
                <div className="mt-4">
                  <p id="reminder-email-pending" className="reminder-state"><Mail size={18} aria-hidden="true" /> Falta confirmar {settings.email}</p>
                  <p id="reminder-email-pending-help" className="mt-2 text-sm text-muted">
                    Te mandamos un correo con un enlace. Hasta que lo abras no te llegan recordatorios por correo, así un error de tipeo no le manda tus datos a otra persona.
                  </p>
                  <Button appearance="brand" variant="secondary" className="mt-3" aria-disabled={reminders.resending || undefined}
                    aria-describedby="reminder-email-pending-help" onClick={() => void reminders.resendConfirmation()}>
                    {reminders.resending ? 'Enviando…' : 'Reenviar el enlace'}
                  </Button>
                  <div className="mt-2"><FeedbackText feedback={reminders.resendFeedback} /></div>
                </div>
              ) : null}
              {reminders.saveFeedback?.tone === 'error' ? (
                <Alert tone="error" title="No pudimos guardar el correo" className="mt-4" focusRef={saveAlertRef}>
                  <p>{reminders.saveFeedback.text}</p>
                </Alert>
              ) : null}
              {reminders.emailEnabled && reminders.emailChanged ? (
                <Button type="submit" appearance="brand" className="mt-4" aria-disabled={reminders.saving || undefined}>
                  {reminders.saving ? 'Guardando…' : 'Guardar correo'}
                </Button>
              ) : null}
              <div className="mt-2"><FeedbackText feedback={reminders.saveFeedback?.tone === 'success' ? reminders.saveFeedback : null} /></div>
            </form>
          ) : (
            <section className="reminder-block" aria-labelledby="reminder-email-title">
              <h3 id="reminder-email-title" className="font-semibold">Correo</h3>
              <p className="reminder-state"><Mail size={18} aria-hidden="true" /> No disponible</p>
              <p className="mt-2 text-sm text-muted">El servidor de MediTrace todavía no tiene configurado el envío de correos.</p>
            </section>
          )}

          <section className="reminder-block" aria-labelledby="reminder-test-title">
            <h3 id="reminder-test-title" className="font-semibold">Probar los avisos</h3>
            <p id="reminder-test-help" className="mt-2 text-sm text-muted">
              {hasChannel
                ? 'Enviá un aviso de prueba a los canales activados. No incluye datos de tus tomas.'
                : 'Activá las notificaciones o el correo para enviar un aviso de prueba.'}
            </p>
            {hasChannel ? (
              <Button appearance="brand" variant="secondary" className="mt-3" aria-disabled={reminders.testing || undefined}
                aria-describedby="reminder-test-help" onClick={() => void reminders.sendTest()}>
                <Send size={18} aria-hidden="true" /> {reminders.testing ? 'Enviando…' : 'Enviar recordatorio de prueba'}
              </Button>
            ) : null}
            <div className="mt-2"><FeedbackText feedback={reminders.testResult} /></div>
          </section>

          <p className="mt-5 text-sm text-muted">Si le compartís «Alertas de tomas sin registrar» a un cuidador, le avisamos cuando una toma sigue sin registrar una hora después de su horario. Lo elegís en Mis cuidadores.</p>
        </>
      ) : null}
    </section>
  );
}
