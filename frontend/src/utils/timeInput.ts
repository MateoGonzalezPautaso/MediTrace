/**
 * Keeps what is typed in the HH:MM shape: digits only, with the colon after the
 * hour. "0830" becomes "08:30"; a typed colon is kept, so "8:30" stays as is.
 */
export function formatTimeInput(raw: string): string {
  const [hourPart, ...rest] = raw.split(':');
  if (rest.length > 0) {
    const hours = hourPart.replace(/\D/g, '').slice(0, 2);
    const minutes = rest.join('').replace(/\D/g, '').slice(0, 2);
    return `${hours}:${minutes}`;
  }
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/** Completes a one-digit hour when leaving the field: "8:30" becomes "08:30". */
export function padTimeInput(value: string): string {
  return /^\d:\d{2}$/.test(value) ? `0${value}` : value;
}
