import { useEffect, useRef, useState } from 'react';

import { extractErrorMessage, extractValidationIssues, isConsentRequiredError, issueRootField } from '../services/errors';
import { createSummaryShare, emailSummaryShare } from '../services/summaryShareService';
import type { SummaryShareLink } from '../types/summaryShare';
import { EMAIL_PATTERN } from '../utils/credentials';
import { useFocusOnFailure } from './useFocusOnFailure';

export function useSummarySharing(summaryId: string, onCreated?: () => void) {
  const [hours, setHours] = useState('24');
  const [recipient, setRecipient] = useState('');
  const [link, setLink] = useState<SummaryShareLink | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoursError, setHoursError] = useState<string>();
  const [recipientError, setRecipientError] = useState<string>();
  const [notice, setNotice] = useState('');
  const [consentRequired, setConsentRequired] = useState(false);
  // The copy button says «Copiado» for a moment, next to where the person clicked.
  const [copied, setCopied] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  const [failed, setFailed] = useState(0);
  const errorRef = useFocusOnFailure(failed);
  const hoursRef = useRef<HTMLInputElement>(null);
  const recipientRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  // State updates alone do not guard two events in the same render.
  const sending = useRef(false);

  function fail(failure: unknown) {
    setError(extractErrorMessage(failure));
    setConsentRequired(isConsentRequiredError(failure));
    let fieldError = false;
    for (const issue of extractValidationIssues(failure)) {
      const field = issueRootField(issue);
      if (field === 'expires_in_hours') {
        setHoursError(issue.msg); requestAnimationFrame(() => hoursRef.current?.focus()); fieldError = true;
      } else if (field === 'recipient') {
        setRecipientError(issue.msg); requestAnimationFrame(() => recipientRef.current?.focus()); fieldError = true;
      }
    }
    if (!fieldError) setFailed((count) => count + 1);
  }
  function resetFeedback() {
    setError(null); setNotice(''); setConsentRequired(false); setEmailSent(false);
    setHoursError(undefined); setRecipientError(undefined);
  }
  function changeHours(value: string) { setHours(value); resetFeedback(); }
  function changeRecipient(value: string) { setRecipient(value); resetFeedback(); }
  async function create() {
    if (sending.current) return;
    resetFeedback();
    if (!/^\d+$/.test(hours) || Number(hours) < 1 || Number(hours) > 72) {
      setHoursError('Elegí entre 1 y 72 horas enteras.'); hoursRef.current?.focus(); return;
    }
    sending.current = true; setPending(true);
    try {
      const created = await createSummaryShare(summaryId, Number(hours));
      setLink(created); setNotice('Enlace creado. Copialo antes de salir de esta pantalla.');
      onCreated?.();
    } catch (failure) { fail(failure); }
    finally { sending.current = false; setPending(false); }
  }
  async function email() {
    if (sending.current || link === null) return;
    resetFeedback();
    if (!EMAIL_PATTERN.test(recipient.trim()) || recipient.trim().length > 254) {
      setRecipientError('Ingresá un email válido.'); recipientRef.current?.focus(); return;
    }
    sending.current = true; setPending(true);
    try {
      await emailSummaryShare(link, recipient.trim());
      setNotice('Correo enviado con el enlace temporal.'); setEmailSent(true);
      requestAnimationFrame(() => recipientRef.current?.focus());
    } catch (failure) { fail(failure); }
    finally { sending.current = false; setPending(false); }
  }
  async function copy() {
    if (link === null) return;
    setError(null);
    try { await navigator.clipboard.writeText(link.url); setNotice('Enlace copiado.'); setCopied(true); }
    catch { setNotice('Seleccioná el enlace y copialo con el teclado.'); urlRef.current?.focus(); urlRef.current?.select(); }
  }
  /** Back to choosing a duration, to create another link. The previous one keeps working. */
  function reset() {
    resetFeedback(); setLink(null); setRecipient(''); setCopied(false);
  }
  return { hours, setHours: changeHours, copied, emailSent, reset, recipient, setRecipient: changeRecipient, link, pending, error, hoursError, recipientError,
    notice, consentRequired, errorRef, hoursRef, recipientRef, urlRef, create, email, copy };
}
