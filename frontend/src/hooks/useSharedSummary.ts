import { useEffect, useRef, useState } from 'react';

import { extractErrorMessage, getErrorStatus } from '../services/errors';
import { openSharedSummary } from '../services/summaryShareService';
import type { SharedSummary } from '../types/summaryShare';

const UNAVAILABLE = 'Este enlace no está disponible o ya venció. Pedile un enlace nuevo a quien te lo compartió.';

export function useSharedSummary(token: string) {
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [summary, setSummary] = useState<SharedSummary | null>(null);
  const [error, setError] = useState<string | null>(valid ? null : UNAVAILABLE);
  const [loading, setLoading] = useState(valid);
  const [retry, setRetry] = useState(0);
  // StrictMode replays effects; reuse the in-flight request so one opening does
  // not create two access records. Nothing is cached beyond this component.
  const request = useRef<{ key: number; promise: Promise<SharedSummary>; started: number } | null>(null);

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline = Infinity;
    const expire = () => {
      if (cancelled) return;
      const remaining = deadline - performance.now();
      if (remaining <= 0) { setSummary(null); setError(UNAVAILABLE); }
      else if (Number.isFinite(remaining)) {
        // Browsers can round a timeout down and fire just before its deadline.
        clearTimeout(timer); timer = setTimeout(expire, remaining);
      }
    };
    if (request.current?.key !== retry) {
      request.current = { key: retry, promise: openSharedSummary(token), started: performance.now() };
    }
    const pending = request.current;
    pending.promise.then((value) => {
      if (cancelled) return;
      const remaining = new Date(value.expires_at).getTime() - new Date(value.accessed_at).getTime();
      deadline = pending.started + remaining;
      if (deadline <= performance.now()) { setError(UNAVAILABLE); return; }
      setSummary(value);
      timer = setTimeout(expire, deadline - performance.now());
    }).catch((failure: unknown) => {
      if (!cancelled) setError(getErrorStatus(failure) === 404 ? UNAVAILABLE : extractErrorMessage(failure));
    }).finally(() => { if (!cancelled) setLoading(false); });
    window.addEventListener('focus', expire);
    document.addEventListener('visibilitychange', expire);
    return () => {
      cancelled = true; clearTimeout(timer);
      window.removeEventListener('focus', expire);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [token, valid, retry]);

  function reload() { setSummary(null); setError(null); setLoading(true); setRetry((key) => key + 1); }
  return { summary, error, loading, reload, valid };
}
