import type { DoseHistoryPeriod } from '../../types/dose';
import { issueRootField } from '../../services/errors';
import type { ApiValidationIssue } from '../../services/errors';
import { clampAgendaDate, shiftDate } from '../agenda/agendaCalendar';

export function historyIssueField(issue: ApiValidationIssue): keyof DoseHistoryPeriod | undefined {
  const field = issueRootField(issue);
  return field === 'start_date' || field === 'end_date' ? field : undefined;
}

/** Calendar date of an instant in the account's zone, independent of the device. */
export function historyDate(instant: Date | string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

export function initialHistoryPeriod(timeZone: string, now = new Date()): DoseHistoryPeriod {
  const end_date = clampAgendaDate(historyDate(now, timeZone));
  return { start_date: clampAgendaDate(shiftDate(end_date, -6)), end_date };
}

export function historyTimestamp(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(instant));
}

/** Closed days only; never use the device's local calendar for this limit. */
export function lastHistoryDate(timeZone: string, now = new Date()): string {
  return clampAgendaDate(shiftDate(historyDate(now, timeZone), -1));
}

export function isHistoryPeriod(period: DoseHistoryPeriod, maxDate: string): boolean {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && value >= '1900-01-01' && value <= maxDate
    && !Number.isNaN(Date.parse(`${value}T12:00:00Z`))
    && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
  return valid(period.start_date) && valid(period.end_date) && period.start_date <= period.end_date;
}
