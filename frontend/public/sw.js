/*
 * MediTrace service worker: shows the dose reminders (HU11) sent by the backend
 * with Web Push, also with the app closed. Tapping a reminder opens the agenda on
 * that dose. It never registers a dose: the person does it in the agenda.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let reminder = {};
  try {
    reminder = event.data ? event.data.json() : {};
  } catch {
    reminder = {};
  }
  const title = reminder.title || 'Recordatorio de MediTrace';
  const options = {
    body: reminder.body || 'Abrí tu agenda para ver la toma.',
    tag: reminder.tag || 'meditrace-recordatorio',
    // A reminder that replaces another with the same tag still alerts.
    renotify: Boolean(reminder.tag),
    icon: '/favicon.png',
    badge: '/favicon.png',
    lang: 'es',
    data: { url: typeof reminder.url === 'string' && reminder.url.startsWith('/') ? reminder.url : '/agenda' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : '/agenda', self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === target.origin);
    if (open) {
      await open.focus();
      return open.navigate(target.href);
    }
    return self.clients.openWindow(target.href);
  })());
});
