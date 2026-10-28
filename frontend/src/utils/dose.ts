import type { Dose } from '../types/dose';

/** Every API dose has exactly one of these instants (enforced in the database). */
export function doseInstant(dose: Dose): string {
  const instant = dose.scheduled_at ?? dose.occurred_at;
  if (!instant) throw new Error('La toma no tiene fecha y hora.');
  return instant;
}

/** Una toma se puede registrar como realizada u omitida desde una hora antes de su horario (igual que el backend). */
export const EARLY_REGISTRATION_MS = 60 * 60 * 1000;

/** Desde cuándo se puede registrar la toma, o `null` si es según necesidad. */
export function registrableFrom(dose: Dose): number | null {
  if (dose.scheduled_at === null) return null;
  return Date.parse(dose.scheduled_at) - EARLY_REGISTRATION_MS;
}
