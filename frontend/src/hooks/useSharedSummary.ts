import { useEffect, useRef, useState } from 'react';

import { extractErrorMessage, extractValidationIssues, getErrorStatus, issueRootField } from '../services/errors';
import { openSharedSummary } from '../services/summaryShareService';
import type { SharedSummary } from '../types/summaryShare';

const UNAVAILABLE = 'Este enlace no está disponible o ya venció. Pedile un enlace nuevo a quien te lo compartió.';
export const MIN_VIEWER_NAME_LENGTH = 2;
export const MAX_VIEWER_NAME_LENGTH = 80;

/** The name as the API stores it: trimmed, with single spaces. */
export function normalizeViewerName(value: string): string {
  return value.trim().split(/\s+/).join(' ');
}

/**
 * Reads a shared summary (HU27) once the reader typed their name (HU29). Nothing is
 * requested, and no access is recorded, until `open` is called with a valid name.
 */
export function useSharedSummary(token: string) {
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [summary, setSummary] = useState<SharedSummary | null>(null);
  const [error, setError] = useState<string | null>(valid ? null : UNAVAILABLE);
  const [nameError, setNameError] = useState<string>();
  const [viewerName, setViewerName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // StrictMode replays effects; reuse the in-flight request so one opening does
  // not create two access records. Nothing is cached beyond this component.
  const request = useRef<{ key: number; promise: Promise<SharedSummary>; started: number } | null>(null);

  useEffect(() => {
    if (!valid || viewerName === null) return;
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
    if (request.current?.key !== attempt) {
      request.current = { key: attempt, promise: openSharedSummary(token, viewerName), started: performance.now() };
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
      if (cancelled) return;
      const issue = extractValidationIssues(failure).find((item) => issueRootField(item) === 'viewer_name');
      // The server rejected the name: ask for it again instead of showing a dead end.
      if (issue) { setNameError(issue.msg); setViewerName(null); return; }
      setError(getErrorStatus(failure) === 404 ? UNAVAILABLE : extractErrorMessage(failure));
    }).finally(() => { if (!cancelled) setLoading(false); });
    window.addEventListener('focus', expire);
    document.addEventListener('visibilitychange', expire);
    return () => {
      cancelled = true; clearTimeout(timer);
      window.removeEventListener('focus', expire);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [token, valid, attempt, viewerName]);

  /** Validates the name and, if it is fine, opens the summary with it. */
  function open(name: string): boolean {
    const normalized = normalizeViewerName(name);
    if (normalized.length < MIN_VIEWER_NAME_LENGTH) {
      setNameError('Escribí tu nombre para ver el resumen.'); return false;
    }
    if (normalized.length > MAX_VIEWER_NAME_LENGTH) {
      setNameError(`El nombre puede tener hasta ${MAX_VIEWER_NAME_LENGTH} caracteres.`); return false;
    }
    setNameError(undefined); setError(null); setSummary(null); setLoading(true);
    setViewerName(normalized); setAttempt((key) => key + 1);
    return true;
  }
  function clearNameError() { setNameError(undefined); }
  function reload() {
    if (viewerName === null) return;
    setSummary(null); setError(null); setLoading(true); setAttempt((key) => key + 1);
  }
  return { summary, error, loading, reload, valid, viewerName, nameError, open, clearNameError };
}
