import type { CaregiverPermission, CaregiverPermissions } from '../../types/caregiver';

/** The categories a patient can share with a caregiver (HU22, HU24), in the order they are shown. */
export const PERMISSIONS: readonly { key: CaregiverPermission; label: string; description: string }[] = [
  {
    key: 'active_treatments',
    label: 'Tratamientos activos',
    description: 'Qué medicamentos tomás, cuánto, cada cuánto y en qué horarios.',
  },
  {
    key: 'upcoming_doses',
    label: 'Próximas tomas',
    description: 'Las tomas pendientes de los próximos 7 días, y si pospusiste alguna.',
  },
  {
    key: 'skipped_doses',
    label: 'Tomas omitidas',
    description: 'Las que registraste como omitidas en los últimos 30 días, con el motivo que elegiste. Lo que escribas en «Otro» no se comparte.',
  },
  {
    key: 'dose_alerts',
    label: 'Alertas de tomas sin registrar',
    description: 'Le avisamos si una toma sigue sin registrar una hora después de su horario, con el medicamento y la hora. Nunca le decimos que no la tomaste: solo que no está registrada.',
  },
  {
    key: 'stock',
    label: 'Stock de medicamentos',
    description: 'MediTrace todavía no registra el stock. Si lo marcás, lo va a ver cuando esté disponible.',
  },
];

export const NO_PERMISSIONS: CaregiverPermissions = {
  active_treatments: false,
  upcoming_doses: false,
  skipped_doses: false,
  stock: false,
  dose_alerts: false,
};

/** Names of the shared categories, e.g. "Tratamientos activos y Próximas tomas"; null when none. */
export function sharedSummary(permissions: CaregiverPermissions): string | null {
  const labels = PERMISSIONS.filter(({ key }) => permissions[key]).map(({ label }) => label);
  if (labels.length === 0) return null;
  return new Intl.ListFormat('es', { style: 'long', type: 'conjunction' }).format(labels);
}

export function samePermissions(first: CaregiverPermissions, second: CaregiverPermissions): boolean {
  return PERMISSIONS.every(({ key }) => first[key] === second[key]);
}
