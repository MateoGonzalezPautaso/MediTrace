import type { SummaryCategories, SummaryCategory } from '../../types/summary';

/** The categories a summary can include (HU25), in the order they are shown. */
export const CATEGORIES: readonly { key: SummaryCategory; label: string; description: string }[] = [
  {
    key: 'personal_data',
    label: 'Tu nombre',
    description: 'El nombre de tu cuenta, para que se sepa de quién es el resumen. Tu correo no se incluye.',
  },
  {
    key: 'current_medications',
    label: 'Medicamentos actuales',
    description: 'Nombre y presentación de los medicamentos que tenés cargados.',
  },
  {
    key: 'active_treatments',
    label: 'Tratamientos activos',
    description: 'Qué medicamento, cuánto, cada cuánto, en qué horarios y desde cuándo.',
  },
  {
    key: 'recent_treatments',
    label: 'Tratamientos finalizados recientes',
    description: 'Los que terminaron en los últimos 90 días, con sus fechas.',
  },
  {
    key: 'dose_history',
    label: 'Registro de tomas',
    description: 'Cuántas tomas de cada medicamento quedaron realizadas, omitidas, pospuestas o sin registrar en los últimos 30 días. No incluye los motivos de las omisiones.',
  },
];

/** Names of the chosen categories, e.g. "Tu nombre y Tratamientos activos"; null when none. */
export function chosenSummary(categories: SummaryCategories): string | null {
  const labels = CATEGORIES.filter(({ key }) => categories[key]).map(({ label }) => label);
  if (labels.length === 0) return null;
  return new Intl.ListFormat('es', { style: 'long', type: 'conjunction' }).format(labels);
}
