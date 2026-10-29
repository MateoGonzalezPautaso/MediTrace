/** A valid time in the 24-hour format: 00:00 to 23:59. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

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

/**
 * Completes the time when leaving the field: "8:30" becomes "08:30", and an hour
 * alone ("8", "20" or "8:") becomes that hour sharp ("08:00", "20:00").
 */
export function padTimeInput(value: string): string {
  const hourOnly = /^(\d{1,2}):?$/.exec(value);
  if (hourOnly !== null && Number(hourOnly[1]) <= 23) return `${hourOnly[1].padStart(2, '0')}:00`;
  return /^\d:\d{2}$/.test(value) ? `0${value}` : value;
}
