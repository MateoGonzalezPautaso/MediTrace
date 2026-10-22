import type { TreatmentDetail } from '../types/treatment';
import { formatEffectiveDate } from './date';

/** El backend manda Decimal como string ("0.500"): se muestra como "0,5". */
export function formatQuantity(quantity: string): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(Number(quantity));
}

export function formatFrequency(hours: number | null): string {
  if (hours === null) return 'Según necesidad';
  return hours === 1 ? 'Cada hora' : `Cada ${hours} horas`;
}

export function formatPeriod(
  treatment: Pick<TreatmentDetail, 'start_date' | 'end_date'>,
): string {
  const start = formatEffectiveDate(treatment.start_date);
  if (treatment.end_date === null) {
    return `Desde el ${start}, sin fecha de finalización`;
  }
  return `Del ${start} al ${formatEffectiveDate(treatment.end_date)}`;
}
