import type { SkipReason } from '../../types/dose';

/** Motivos preestablecidos de una omisión, en el orden en que se ofrecen (HU14). */
export const SKIP_REASON_OPTIONS: { value: SkipReason; label: string }[] = [
  { value: 'forgot', label: 'Me la olvidé' },
  { value: 'not_available', label: 'No la tenía' },
  { value: 'unwanted_effect', label: 'Efecto no deseado' },
  { value: 'professional_advice', label: 'Indicación profesional' },
  { value: 'other', label: 'Otro' },
];

/** Largo máximo del texto libre del motivo «Otro», igual que en la API. */
export const MAX_SKIP_NOTE_LENGTH = 200;
