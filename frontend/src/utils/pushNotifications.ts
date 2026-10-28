import type { PushSubscriptionPayload } from '../types/reminder';

/** Service worker de `public/sw.js`: muestra las notificaciones y abre la toma al tocarlas. */
export const SERVICE_WORKER_URL = '/sw.js';

/**
 * Endpoint que este navegador registró en el servidor. El navegador puede descartar o
 * reemplazar su suscripción sin avisarle a la página (por ejemplo, al restablecer el
 * permiso): con este dato se borra la vieja del servidor y no figura como «otro navegador».
 */
export const PUSH_ENDPOINT_STORAGE_KEY = 'meditrace.push.endpoint';

export function rememberedPushEndpoint(): string | null {
  try {
    return window.localStorage.getItem(PUSH_ENDPOINT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberPushEndpoint(endpoint: string | null): void {
  try {
    if (endpoint === null) window.localStorage.removeItem(PUSH_ENDPOINT_STORAGE_KEY);
    else window.localStorage.setItem(PUSH_ENDPOINT_STORAGE_KEY, endpoint);
  } catch {
    // Sin almacenamiento, el backend igual borra la suscripción vieja cuando su servicio la rechaza.
  }
}

/**
 * Cuenta dueña de la suscripción de este navegador. Una computadora compartida no
 * tiene que seguir mostrando los avisos de otra persona: cuando inicia sesión una
 * cuenta distinta, la suscripción se da de baja (ver `releaseBrowserForAccount`).
 */
export const PUSH_OWNER_STORAGE_KEY = 'meditrace.push.owner';

export function rememberedPushOwner(): string | null {
  try {
    return window.localStorage.getItem(PUSH_OWNER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberPushOwner(userId: string | null): void {
  try {
    if (userId === null) window.localStorage.removeItem(PUSH_OWNER_STORAGE_KEY);
    else window.localStorage.setItem(PUSH_OWNER_STORAGE_KEY, userId);
  } catch {
    // Sin almacenamiento no se puede saber de quién es: se pierde solo esta protección.
  }
}

/** Qué permite este navegador: el permiso se pide recién cuando la persona lo activa. */
export type PushSupport = 'unsupported' | 'insecure' | 'denied' | 'default' | 'granted';

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return 'unsupported';
  }
  // Web Push solo funciona en https o en localhost.
  if (!window.isSecureContext) return 'insecure';
  return Notification.permission;
}

/**
 * iPhone o iPad en el navegador, sin haber agregado MediTrace a la pantalla de inicio:
 * ahí Safari no ofrece notificaciones web, pero la app instalada sí (iOS 16.4 o posterior).
 */
export function needsHomeScreenForPush(): boolean {
  if (typeof window === 'undefined') return false;
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    // iPadOS se presenta como una Mac, pero con pantalla táctil.
    || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches === true
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return appleMobile && !installed;
}

/** La clave VAPID llega en base64url; `subscribe` la necesita en bytes. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const binary = window.atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  return navigator.serviceWorker.ready;
}

/** La suscripción de este navegador, si ya existe. No pide permiso. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'granted') return null;
  const existing = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return existing ? existing.pushManager.getSubscription() : null;
}

function toPayload(subscription: PushSubscription): PushSubscriptionPayload {
  const json = subscription.toJSON();
  return { endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } };
}

/**
 * Pide el permiso (tiene que llamarse desde un clic) y suscribe este navegador.
 * Devuelve `null` si la persona no dio el permiso.
 */
export async function subscribeThisBrowser(publicKey: string): Promise<PushSubscriptionPayload | null> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return null;
  const worker = await registration();
  const applicationServerKey = base64UrlToBytes(publicKey);
  let subscription = await worker.pushManager.getSubscription();
  // Una suscripción hecha con otra clave del servidor ya no recibe nada: se renueva.
  const currentKey = subscription?.options.applicationServerKey;
  if (subscription !== null && currentKey != null && !sameBytes(new Uint8Array(currentKey), applicationServerKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  return toPayload(subscription);
}

/** Da de baja este navegador en su servicio de notificaciones. Devuelve el endpoint que tenía. */
export async function unsubscribeThisBrowser(): Promise<string | null> {
  const subscription = await currentPushSubscription();
  if (subscription === null) return null;
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  return endpoint;
}

/**
 * Al iniciar sesión, da de baja la suscripción de este navegador si es de otra cuenta
 * (o de una cuenta desconocida). Sin sesión de esa cuenta no se la puede borrar del
 * servidor, pero el servicio de notificaciones la rechaza en el próximo aviso y el
 * backend la olvida. Nunca falla: el inicio de sesión no depende de esto.
 */
export async function releaseBrowserForAccount(userId: string): Promise<void> {
  const owner = rememberedPushOwner();
  if (owner === userId) return;
  try {
    const subscription = await currentPushSubscription();
    if (subscription !== null) await subscription.unsubscribe();
  } catch {
    return;
  }
  rememberPushEndpoint(null);
  rememberPushOwner(null);
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
