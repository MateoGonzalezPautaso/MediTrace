/**
 * Closes a sentence with a period unless the text already ends with one. Some
 * values already end in "." (dates formatted as "… p. m.", reasons typed by the
 * person), and appending another would show "..".
 */
export function withFinalPeriod(text: string): string {
  const trimmed = text.trimEnd();
  return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
}
