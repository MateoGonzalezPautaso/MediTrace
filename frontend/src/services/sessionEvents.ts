/** Ephemeral signals only: no credential or account identifier is persisted. */
const CHANNEL = 'meditrace-session';
const STORAGE_SIGNAL = 'meditrace.session-ended';

function openChannel(): BroadcastChannel | null {
  try {
    return typeof window.BroadcastChannel === 'function'
      ? new window.BroadcastChannel(CHANNEL)
      : null;
  } catch {
    return null;
  }
}

export function listenForAccountDeletion(onDeleted: (userId: string | null) => void): () => void {
  const channel = openChannel();
  if (channel !== null) {
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (
        typeof data === 'object' && data !== null &&
        'type' in data && data.type === 'account-deleted' &&
        'userId' in data && typeof data.userId === 'string'
      ) {
        onDeleted(data.userId);
      }
    };
  }
  const storage = (event: StorageEvent) => {
    if (event.key === STORAGE_SIGNAL && event.newValue !== null) onDeleted(null);
  };
  window.addEventListener('storage', storage);
  return () => {
    channel?.close();
    window.removeEventListener('storage', storage);
  };
}

export function announceAccountDeletion(userId: string): void {
  const channel = openChannel();
  if (channel !== null) {
    try {
      channel.postMessage({ type: 'account-deleted', userId });
      channel.close();
      return;
    } catch {
      channel.close();
      // A local notification failure must never undo a confirmed server result.
    }
  }
  try {
    window.localStorage.setItem(STORAGE_SIGNAL, String(Date.now()));
    window.localStorage.removeItem(STORAGE_SIGNAL);
  } catch {
    // The server still rejects every later access from other tabs.
  }
}
