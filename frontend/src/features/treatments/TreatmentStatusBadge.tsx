import { Archive, CheckCircle2 } from 'lucide-react';

import type { TreatmentDetail } from '../../types/treatment';
import { cn } from '../../utils/cn';

export function TreatmentStatusBadge({
  treatment,
}: {
  treatment: Pick<TreatmentDetail, 'status' | 'status_label'>;
}) {
  const isActive = treatment.status === 'active';
  const Icon = isActive ? CheckCircle2 : Archive;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1',
        isActive
          ? 'bg-emerald-50 text-emerald-900 ring-emerald-300'
          : 'bg-slate-100 text-slate-800 ring-slate-400',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {treatment.status_label}
    </span>
  );
}