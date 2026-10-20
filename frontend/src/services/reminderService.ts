import { api } from './api';
import type {
  NextReminder,
  PushSubscriptionPayload,
  ReminderSettings,
  ReminderSettingsPayload,
  ReminderTestResult,
} from '../types/reminder';

export async function getReminderSettings(): Promise<ReminderSettings> {
  const response = await api.get<ReminderSettings>('/reminders/settings');
  return response.data;
}

export async function updateReminderSettings(payload: ReminderSettingsPayload): Promise<ReminderSettings> {
  const response = await api.put<ReminderSettings>('/reminders/settings', payload);
  return response.data;
}

/** Registra este navegador para recibir las notificaciones de la cuenta. */
export async function addPushSubscription(payload: PushSubscriptionPayload): Promise<ReminderSettings> {
  const response = await api.post<ReminderSettings>('/reminders/push-subscriptions', payload);
  return response.data;
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  await api.delete('/reminders/push-subscriptions', { data: { endpoint } });
}

/** Envía un recordatorio de prueba, sin datos de ninguna toma, a los canales activados. */
export async function sendTestReminder(): Promise<ReminderTestResult> {
  const response = await api.post<ReminderTestResult>('/reminders/test');
  return response.data;
}

/** La próxima toma sin registrar que se va a recordar (próximos 7 días). */
export async function getNextReminder(): Promise<NextReminder> {
  const response = await api.get<NextReminder>('/reminders/next');
  return response.data;
}
