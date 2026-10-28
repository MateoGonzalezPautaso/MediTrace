import { useCallback, useContext, useEffect, useState } from 'react';

import { AuthContext } from '../context/AuthContext';

import { extractErrorMessage, extractValidationIssues, issueField, issueMessage } from '../services/errors';
import {
  addPushSubscription,
  getReminderSettings,
  removePushSubscription,
  resendEmailConfirmation,
  sendTestReminder,
  updateReminderSettings,
} from '../services/reminderService';
import type { ReminderSettings } from '../types/reminder';
import {
  currentPushSubscription,
  pushSupport,
  rememberedPushEndpoint,
  rememberPushEndpoint,
  rememberPushOwner,
  subscribeThisBrowser,
  unsubscribeThisBrowser,
} from '../utils/pushNotifications';
import type { PushSupport } from '../utils/pushNotifications';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface Feedback {
  tone: 'success' | 'error';
  text: string;
}

function testFeedback(pushDelivered: number, emailDelivered: boolean, emailEnabled: boolean): Feedback {
  const parts: string[] = [];
  if (pushDelivered > 0) parts.push(pushDelivered === 1 ? 'la notificación a 1 navegador' : `la notificación a ${pushDelivered} navegadores`);
  if (emailDelivered) parts.push('el correo');
  if (parts.length === 0) {
    return { tone: 'error', text: 'No pudimos entregar la prueba. Revisá que las notificaciones sigan permitidas y que el correo sea correcto, y volvé a intentar.' };
  }
  const missing = emailEnabled && !emailDelivered ? ' El correo no se pudo enviar.' : '';
  const spam = emailDelivered ? ' Si el correo no aparece en unos minutos, revisá la carpeta de spam.' : '';
  return { tone: 'success', text: `Enviamos ${parts.join(' y ')}.${missing}${spam}` };
}

/** A mailbox not confirmed yet waits for its link before any reminder goes there. */
function pendingText(saved: ReminderSettings): string {
  return `Te mandamos un correo a ${saved.email} con un enlace para confirmarlo. Los recordatorios por correo empiezan cuando lo abras.`;
}

/**
 * Forget on the server the subscription this browser registered before, when the
 * browser no longer has it (it dropped or replaced it without telling the page).
 * Best effort: if it fails, the next load tries again.
 */
async function forgetReplacedSubscription(current: string | null): Promise<void> {
  const previous = rememberedPushEndpoint();
  if (previous !== null && previous !== current) {
    try {
      await removePushSubscription(previous);
    } catch {
      return;
    }
  }
  if (previous !== current) rememberPushEndpoint(current);
}

async function loadSettings(): Promise<[ReminderSettings, PushSubscription | null]> {
  const subscription = await currentPushSubscription().catch(() => null);
  await forgetReplacedSubscription(subscription?.endpoint ?? null);
  return [await getReminderSettings(), subscription];
}

/** Ajustes de recordatorios de la cuenta y estado de las notificaciones en este navegador (HU11). */
export function useReminderSettings() {
  const ownerId = useContext(AuthContext)?.user?.id ?? null;
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [support, setSupport] = useState<PushSupport>(() => pushSupport());
  const [browserSubscribed, setBrowserSubscribed] = useState(false);

  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<Feedback | null>(null);

  const [emailEnabled, setEmailEnabled] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<Feedback | null>(null);
  const [saveFailures, setSaveFailures] = useState(0);
  const [emailFailures, setEmailFailures] = useState(0);

  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<Feedback | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<Feedback | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSettings()
      .then(([loaded, subscription]) => {
        if (cancelled) return;
        setSettings(loaded);
        setEmailEnabled(loaded.email_enabled);
        setEmail(loaded.email);
        setBrowserSubscribed(subscription !== null && loaded.push_subscriptions > 0);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setLoadError(null);
    setSettings(null);
    setReloadKey((current) => current + 1);
  }, []);

  async function enablePush() {
    const publicKey = settings?.channels.push_public_key;
    if (pushBusy || publicKey == null) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      // Antes de suscribir: una renovación de la sesión en el medio no la confunde con otra cuenta.
      rememberPushOwner(ownerId);
      const subscription = await subscribeThisBrowser(publicKey);
      setSupport(pushSupport());
      if (subscription === null) {
        setPushFeedback({ tone: 'error', text: 'No diste el permiso, así que este navegador no va a mostrar recordatorios.' });
        return;
      }
      await forgetReplacedSubscription(subscription.endpoint);
      setSettings(await addPushSubscription(subscription));
      rememberPushEndpoint(subscription.endpoint);
      setBrowserSubscribed(true);
      setPushFeedback({ tone: 'success', text: 'Activaste las notificaciones en este navegador.' });
    } catch (error: unknown) {
      setPushFeedback({ tone: 'error', text: extractErrorMessage(error) });
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const endpoint = await unsubscribeThisBrowser();
      if (endpoint !== null) await removePushSubscription(endpoint);
      rememberPushEndpoint(null);
      rememberPushOwner(null);
      setSettings(await getReminderSettings());
      setBrowserSubscribed(false);
      setPushFeedback({ tone: 'success', text: 'Desactivaste las notificaciones en este navegador.' });
    } catch (error: unknown) {
      setPushFeedback({ tone: 'error', text: extractErrorMessage(error) });
    } finally {
      setPushBusy(false);
    }
  }

  async function changeEmailEnabled(value: boolean) {
    if (saving || settings === null) return;
    // The box is saved as soon as it changes, so it never shows something the server
    // does not do. Turning it on uses the saved address: the account's, unless the
    // person chose another one.
    setEmailEnabled(value);
    setEmail(settings.email);
    setEmailError(undefined);
    setSaveFeedback(null);
    setSaving(true);
    try {
      const saved = await updateReminderSettings(value ? { email_enabled: true, email: settings.email } : { email_enabled: false });
      setSettings(saved);
      setSaveFeedback({
        tone: 'success',
        text: !saved.email_enabled
          ? 'Desactivaste los recordatorios por correo.'
          : saved.email_verified ? `Activaste los recordatorios por correo en ${saved.email}.` : pendingText(saved),
      });
    } catch (error: unknown) {
      setEmailEnabled(!value);
      setSaveFeedback({ tone: 'error', text: extractErrorMessage(error) });
      setSaveFailures((current) => current + 1);
    } finally {
      setSaving(false);
    }
  }

  async function saveEmail() {
    if (saving) return;
    const trimmed = email.trim();
    const error = emailEnabled && trimmed === ''
      ? 'Ingresá el correo donde querés recibir los recordatorios.'
      : trimmed !== '' && !EMAIL_PATTERN.test(trimmed) ? 'El correo electrónico no tiene un formato válido.' : undefined;
    if (error !== undefined) {
      setEmailError(error);
      setEmailFailures((current) => current + 1);
      return;
    }
    setSaving(true);
    setEmailError(undefined);
    setSaveFeedback(null);
    try {
      const saved = await updateReminderSettings({ email_enabled: emailEnabled, ...(trimmed === '' ? {} : { email: trimmed }) });
      setSettings(saved);
      setEmail(saved.email);
      setSaveFeedback({
        tone: 'success',
        text: !saved.email_enabled
          ? 'Guardado. No vas a recibir recordatorios por correo.'
          : saved.email_verified ? `Guardado. Vas a recibir los recordatorios también en ${saved.email}.` : `Guardado. ${pendingText(saved)}`,
      });
    } catch (error: unknown) {
      const emailIssue = extractValidationIssues(error).find((issue) => issueField(issue) === 'email');
      if (emailIssue !== undefined) {
        setEmailError(issueMessage(emailIssue));
        setEmailFailures((current) => current + 1);
      } else {
        setSaveFeedback({ tone: 'error', text: extractErrorMessage(error) });
        setSaveFailures((current) => current + 1);
      }
    } finally {
      setSaving(false);
    }
  }

  async function resendConfirmation() {
    if (resending) return;
    setResending(true);
    setResendFeedback(null);
    try {
      const saved = await resendEmailConfirmation();
      setSettings(saved);
      setResendFeedback({ tone: 'success', text: `Te mandamos otro enlace a ${saved.email}. Revisá también la carpeta de spam.` });
    } catch (error: unknown) {
      setResendFeedback({ tone: 'error', text: extractErrorMessage(error) });
    } finally {
      setResending(false);
    }
  }

  async function sendTest() {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await sendTestReminder();
      // The server forgets the browsers its push service no longer knows: refresh the count.
      const refreshed = await getReminderSettings().catch(() => null);
      if (refreshed !== null) setSettings(refreshed);
      setTestResult(testFeedback(result.push_delivered, result.email_delivered, (settings?.email_enabled ?? false) && (settings?.email_verified ?? false)));
    } catch (error: unknown) {
      setTestResult({ tone: 'error', text: extractErrorMessage(error) });
    } finally {
      setTesting(false);
    }
  }

  return {
    settings,
    loadError,
    reload,
    support,
    browserSubscribed,
    pushBusy,
    pushFeedback,
    enablePush,
    disablePush,
    emailEnabled,
    changeEmailEnabled,
    /** The address in the field differs from the saved one: only then is there something to save. */
    emailChanged: settings !== null && email.trim() !== settings.email,
    email,
    setEmail: (value: string) => {
      setEmail(value);
      setEmailError(undefined);
      setSaveFeedback(null);
    },
    emailError,
    emailFailures,
    saving,
    saveFeedback,
    saveFailures,
    saveEmail,
    resending,
    resendFeedback,
    resendConfirmation,
    testing,
    testResult,
    sendTest,
  };
}
