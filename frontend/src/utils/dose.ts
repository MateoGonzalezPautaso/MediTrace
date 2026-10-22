import type { Dose } from '../types/dose';

/** Every API dose has exactly one of these instants (enforced in the database). */
export function doseInstant(dose: Dose): string {
  const instant = dose.scheduled_at ?? dose.occurred_at;
  if (!instant) throw new Error('La toma no tiene fecha y hora.');
  return instant;
}
