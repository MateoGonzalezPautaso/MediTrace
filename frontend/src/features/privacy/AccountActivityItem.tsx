import { ShieldAlert } from 'lucide-react';

import type { AccountActivityEvent } from '../../types/activity';
import { formatTimestamp } from '../../utils/date';

// Failure codes the backend records today; any other one falls back to the generic text.
const FAILURE_DETAILS: Record<string, string> = {
  invalid_credentials: 'No se completó: la contraseña era incorrecta.',
  account_disabled: 'No se completó: la cuenta estaba desactivada.',
  refresh_token_reused: 'Por seguridad, cerramos esa sesión.',
};

function failureDetail(event: AccountActivityEvent): string {
  return (event.reason !== null ? FAILURE_DETAILS[event.reason] : undefined) ?? 'No se completó.';
}

interface AccountActivityItemProps {
  event: AccountActivityEvent;
  /** Set when the focus may move to this event (the first one a new page adds). */
  id?: string;
}

/** One event of the account activity: date, action and, if it failed, why. */
export function AccountActivityItem({ event, id }: AccountActivityItemProps) {
  return (
    <li id={id} tabIndex={id === undefined ? undefined : -1} className="activity-event" data-outcome={event.outcome}>
      <time dateTime={event.created_at} className="activity-time">{formatTimestamp(event.created_at)}</time>
      <p className="font-semibold text-ink">{event.action_label}</p>
      {event.outcome === 'failure' ? (
        <p className="activity-failure">
          <ShieldAlert size={16} aria-hidden="true" className="shrink-0" />
          <span>{failureDetail(event)}</span>
        </p>
      ) : null}
    </li>
  );
}
