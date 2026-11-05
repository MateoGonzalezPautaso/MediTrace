import { useEffect } from 'react';

/** Revalidate shared data when returning to the page; permissions may have changed. */
export function useRefreshOnFocus(refresh: () => void): void {
  useEffect(() => {
    function revalidate() {
      if (document.visibilityState === 'visible') refresh();
    }
    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', revalidate);
    return () => {
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', revalidate);
    };
  }, [refresh]);
}
