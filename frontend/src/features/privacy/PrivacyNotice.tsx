import { ClipboardList } from 'lucide-react';
import { useId } from 'react';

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
        'inline-flex min-w-20 items-center justify-center whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ring-1',
        required ? REQUIRED_BADGE_CLASSES : OPTIONAL_BADGE_CLASSES,
      )}
    >
      {/* El texto diferencia los estados: el color nunca es el único indicador. */}
      {required ? 'Obligatorio' : 'Opcional'}
    </span>
  );
}

function CategoryItem({ category, isBrand }: { category: DataCategory; isBrand: boolean }) {
  return (
    <li className={cn('flex flex-col gap-1', isBrand ? 'border-t border-control-border/40 py-3' : 'rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200')}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <span className={cn('font-semibold', isBrand ? 'text-ink' : 'text-slate-900')}>{category.category}</span>
        <RequirementBadge required={category.required} />
      </div>
      <p className={cn('text-sm', isBrand ? 'leading-relaxed text-muted' : 'text-slate-700')}>{category.purpose}</p>
    </li>
  );
}

export interface PrivacyNoticeProps {
  notice: PrivacyNoticeData;
  className?: string;
  heading?: string;
  appearance?: 'default' | 'brand';
  collapsibleCategories?: boolean;
  /** Heading level inside the page outline. Defaults to 2; nested uses pass a deeper level. */
  headingLevel?: 2 | 3 | 4;
}

export function PrivacyNotice({ notice, className, heading = NOTICE_HEADING, appearance = 'default', collapsibleCategories = false, headingLevel = 2 }: PrivacyNoticeProps) {
  const isBrand = appearance === 'brand';
  const Heading = `h${headingLevel}` as const;
  // The notice can appear twice on a page (landing, login), so the id must be unique.
  const headingId = `aviso-privacidad-titulo-${useId()}`;
  const categories = (
    <ul className={isBrand ? 'grid gap-x-6 min-[80rem]:grid-cols-2' : 'flex flex-col gap-2'} data-testid="categorias-datos">
      {notice.data_categories.map((category) => (
        <CategoryItem key={category.category} category={category} isBrand={isBrand} />
      ))}
    </ul>
  );
  return (
    <section
      aria-labelledby={headingId}
      className={cn('flex flex-col gap-3', className)}
    >
      <div className="flex items-start gap-2">
        {!isBrand ? <ClipboardList className="mt-0.5 size-5 shrink-0 text-blue-800" aria-hidden="true" /> : null}
        <Heading
          id={headingId}
          className={cn(
            isBrand ? 'text-2xl font-semibold tracking-tight text-ink' : 'text-lg font-bold text-slate-900',
            isBrand && headingLevel > 2 && 'text-lg tracking-normal',
          )}
        >
          {heading}
        </Heading>
      </div>

      <p className={isBrand ? 'mt-2 text-base leading-relaxed text-ink' : 'text-sm text-slate-700'}>{notice.summary}</p>

      {collapsibleCategories ? (
        <details className="rounded-md">
          <summary className="min-h-11 cursor-pointer content-center rounded font-semibold text-focus underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
            Ver qué datos tratamos y para qué
          </summary>
          <div className="pt-3">{categories}</div>
        </details>
      ) : categories}

      <p className={isBrand ? 'text-sm text-muted' : 'text-sm text-slate-700'}>
        Condiciones vigentes: versión{' '}
        <span className="font-semibold">{notice.policy_version}</span>, publicadas el{' '}
        {formatEffectiveDate(notice.effective_from)}.
      </p>
    </section>
  );
}
