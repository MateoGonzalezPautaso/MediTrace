import { ClipboardList } from 'lucide-react';

import { cn } from '../../utils/cn';
import { formatEffectiveDate } from '../../utils/date';
import type { DataCategory, PrivacyNotice as PrivacyNoticeData } from '../../types/consent';

const NOTICE_HEADING = 'Antes de crear tu cuenta: qué datos tratamos y para qué';

const REQUIRED_BADGE_CLASSES = 'bg-blue-50 text-blue-900 ring-blue-300';
const OPTIONAL_BADGE_CLASSES = 'bg-slate-100 text-slate-800 ring-slate-400';

function RequirementBadge({ required }: { required: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ring-1',
        required ? REQUIRED_BADGE_CLASSES : OPTIONAL_BADGE_CLASSES,
      )}
    >
      {/* El texto diferencia los estados: el color nunca es el único indicador. */}
      {required ? 'Obligatorio' : 'Opcional'}
    </span>
  );
}

function CategoryItem({ category }: { category: DataCategory }) {
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">{category.category}</span>
        <RequirementBadge required={category.required} />
      </div>
      <p className="text-sm text-slate-700">{category.purpose}</p>
    </li>
  );
}

export interface PrivacyNoticeProps {
  notice: PrivacyNoticeData;
  className?: string;
  heading?: string;
}

export function PrivacyNotice({ notice, className, heading = NOTICE_HEADING }: PrivacyNoticeProps) {
  return (
    <section
      aria-labelledby="aviso-privacidad-titulo"
      className={cn('flex flex-col gap-3', className)}
    >
      <div className="flex items-start gap-2">
        <ClipboardList className="mt-0.5 size-5 shrink-0 text-blue-800" aria-hidden="true" />
        <h2 id="aviso-privacidad-titulo" className="text-lg font-bold text-slate-900">
          {heading}
        </h2>
      </div>

      <p className="text-sm text-slate-700">{notice.summary}</p>

      <ul className="flex flex-col gap-2" data-testid="categorias-datos">
        {notice.data_categories.map((category) => (
          <CategoryItem key={category.category} category={category} />
        ))}
      </ul>

      <p className="text-sm text-slate-700">
        Condiciones vigentes: versión{' '}
        <span className="font-semibold">{notice.policy_version}</span>, publicadas el{' '}
        {formatEffectiveDate(notice.effective_from)}.
      </p>
    </section>
  );
}
