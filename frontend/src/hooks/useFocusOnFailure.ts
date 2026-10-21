import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/**
 * Forms disable their controls while a request is pending, so when the server
 * rejects it the browser drops the focus to <body>. Each time `failureCount`
 * grows, the focus moves to the element of the returned ref: the form-level
 * error alert (pass the ref to `Alert`'s `focusRef`, which makes it focusable).
 *
 * Failures that point at a field keep focusing that field instead: the caller
 * only counts the failures that have no field to focus.
 */
export function useFocusOnFailure<T extends HTMLElement = HTMLDivElement>(
  failureCount: number,
): RefObject<T | null> {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (failureCount > 0) {
      ref.current?.focus();
    }
  }, [failureCount]);

  return ref;
}
