/** Canales que el servidor puede usar. Sin configuración, un canal no se ofrece. */
export interface ReminderChannels {
  push_available: boolean;
  /** Clave pública VAPID para suscribir el navegador; `null` sin notificaciones. */
  push_public_key: string | null;
  email_available: boolean;
}

/** Ajustes de recordatorios de la cuenta (HU11). */
export interface ReminderSettings {
  email_enabled: boolean;
  /** Correo de los recordatorios; si nunca se guardó, el de la cuenta. */
  email: string;
  /** Se abrió el enlace de confirmación de `email`: sin eso no salen recordatorios por correo. */
  email_verified: boolean;
  /** Navegadores con las notificaciones activadas para esta cuenta. */
  push_subscriptions: number;
  channels: ReminderChannels;
}

export interface ReminderSettingsPayload {
  email_enabled: boolean;
  email?: string;
}

/** Lo que devuelve `PushSubscription.toJSON()` y espera el backend. */
export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface ReminderTestResult {
  push_delivered: number;
  email_delivered: boolean;
}

export interface NextReminderDose {
  id: number;
  /** Instante de la toma en UTC. */
  scheduled_at: string;
  /** Horario de la toma en la zona de la cuenta, "HH:MM". */
  local_time: string;
  /** Cuándo sale el recordatorio, en UTC: el horario o la hora a la que se pospuso (HU13). */
  remind_at: string;
  /** `remind_at` en la zona de la cuenta, "HH:MM". */
  remind_time: string;
  postponed: boolean;
  medication_name: string;
  presentation: string;
  quantity: string;
}

export interface NextReminder {
  /** La próxima toma sin registrar dentro de 7 días; `null` si no hay. */
  dose: NextReminderDose | null;
  /** Día del recordatorio en el calendario de la cuenta ("AAAA-MM-DD"). */
  date: string | null;
  push_subscriptions: number;
  email_enabled: boolean;
}

export interface ReminderEmailConfirmation {
  /** El correo que quedó confirmado para los recordatorios. */
  email: string;
}
