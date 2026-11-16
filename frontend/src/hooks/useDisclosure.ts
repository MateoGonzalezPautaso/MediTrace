import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent } from 'react';

/**
 * A button that shows and hides a panel next to it (disclosure pattern, not a
 * menu: the panel holds ordinary links and buttons reached with Tab). It closes
 * with Escape (the focus goes back to the button), when the focus or a click
 * lands outside, and when a link inside it is followed.
 */
export function useDisclosure() {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((current) => !current), []);

  useEffect(() => {
    if (!isOpen) return undefined;
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setIsOpen(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const rootProps = {
    ref: rootRef,
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      if (event.key !== 'Escape' || !isOpen) return;
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    },
    onBlur(event: FocusEvent<HTMLDivElement>) {
      const next = event.relatedTarget;
      if (next instanceof Node && !event.currentTarget.contains(next)) setIsOpen(false);
    },
  };

  /** Following a link inside the panel navigates away: the panel closes and the layout moves the focus. */
  function handlePanelClick(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest('a') !== null) setIsOpen(false);
  }

  return { isOpen, close, toggle, rootProps, triggerRef, handlePanelClick };
}
