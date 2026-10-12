export const REFRESH_LOCK_NAME = 'meditrace-refresh';

/**
 * The refresh token rotates on every use and the backend revokes the whole
 * session family when an old one is reused. Two tabs refreshing at the same
 * time would send the same cookie twice, so the call runs under a Web Lock
 * shared by every tab of the origin. Browsers without the API run it directly.
 */
export async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks: LockManager | undefined =
    typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : undefined;

  if (locks === undefined || typeof locks.request !== 'function') {
    return task();
  }

  // The lock is held until the task settles, rotation included.
  return await locks.request(REFRESH_LOCK_NAME, () => task());
}
