import type { RefObject } from 'react';

import type { DayDoses, Dose } from '../../types/dose';
import { browserTimeZone, isSameTimeZone } from '../../utils/timeZone';
import { AgendaDoseList } from './AgendaDoseList';

interface AgendaDosesSectionProps {
  day: DayDoses | null;
  isLoading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onDoseRegistered: (dose: Dose) => void;
  onDosePostponed: (dose: Dose) => void;
  /** Heading that receives focus when a day is opened; only the Day view needs it. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
  /** Dose opened from a reminder (HU11): highlighted and focused once it loads. */
  targetDoseId?: number | null;
  className?: string;
}

/**
 * The generated doses of the selected day: heading with the count, the account timezone note
 * and the interactive `AgendaDoseList`. The same block is shown in the Day view and, since
 * the daily list also appears in the Week view, right below the weekly grid.
 */
export function AgendaDosesSection(props: AgendaDosesSectionProps) {
  const { day, isLoading, loadError, onRetry, onDoseRegistered, onDosePostponed, headingRef, targetDoseId = null, className = 'mt-6' } = props;
  const available = day !== null && day.date <= day.available_until;
  const count = available ? day.doses.length : null;
  const includesManual = day?.doses.some((dose) => dose.scheduled_at === null) ?? false;

  return (
    <section className={`agenda-card agenda-dose-list ${className}`} aria-labelledby="agenda-doses-title">
      <h2 id="agenda-doses-title" ref={headingRef} tabIndex={-1} aria-describedby="agenda-period-title" className="agenda-eyebrow text-focus focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
        {count === null || count === 0 ? 'Tomas programadas' : includesManual
          ? `${count} ${count === 1 ? 'toma del día' : 'tomas del día'}`
          : `${count} ${count === 1 ? 'toma programada' : 'tomas programadas'}`}
      </h2>
      {day !== null && !isSameTimeZone(day.timezone, browserTimeZone() ?? day.timezone) && (
        <p className="mt-2 text-sm text-muted">Los horarios se muestran en la zona horaria de tu cuenta ({day.timezone}).</p>
      )}
      <AgendaDoseList day={day} isLoading={isLoading} loadError={loadError} onRetry={onRetry} onDoseRegistered={onDoseRegistered} onDosePostponed={onDosePostponed}
        targetDoseId={targetDoseId} />
    </section>
  );
}
