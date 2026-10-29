import { describe, expect, it, vi } from 'vitest';

import SOURCE from '../public/sw.js?raw';

const ORIGIN = 'https://meditrace.example';

type Handler = (event: Record<string, unknown>) => void;

/** Runs sw.js against a fake `self` and returns its listeners and spies. */
function loadWorker() {
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    registration: { showNotification },
    clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow, claim: vi.fn() },
    skipWaiting: vi.fn(),
  };
  // The worker only sees `self` and `URL`, as in the browser.
  new Function('self', 'URL', SOURCE)(self, URL);
  return { handlers, showNotification, openWindow };
}

async function pushAndClick(url: unknown) {
  const { handlers, showNotification, openWindow } = loadWorker();
  const waits: Promise<unknown>[] = [];
  handlers.get('push')!({ data: { json: () => ({ title: 'Recordatorio', url }) }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
  const options = showNotification.mock.calls[0][1] as { data: { url: string } };
  handlers.get('notificationclick')!({ notification: { close: vi.fn(), data: options.data }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
  return { stored: options.data.url, opened: openWindow.mock.calls[0][0] as string };
}

describe('Service worker: where a reminder opens (FE-10)', () => {
  it('opens the agenda path of the reminder on this site', async () => {
    const { stored, opened } = await pushAndClick('/agenda?fecha=2026-10-13&toma=4');
    expect(stored).toBe('/agenda?fecha=2026-10-13&toma=4');
    expect(opened).toBe(`${ORIGIN}/agenda?fecha=2026-10-13&toma=4`);
  });

  it.each(['//evil.example/x', '/\\evil.example/x', 'https://evil.example/x', 42, undefined])('never opens another site for %o', async (url) => {
    const { stored, opened } = await pushAndClick(url);
    expect(stored).toBe('/agenda');
    expect(new URL(opened).origin).toBe(ORIGIN);
  });
});
