export const MIN_AGENDA_DATE = '1900-01-01';
export const MAX_AGENDA_DATE = '2100-12-31';

export function clampAgendaDate(value: string): string {
  return value < MIN_AGENDA_DATE ? MIN_AGENDA_DATE : value > MAX_AGENDA_DATE ? MAX_AGENDA_DATE : value;
}

export function localDateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseLocalDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

export function shiftDate(value: string, offset: number): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + offset);
  return localDateValue(date);
}

export function getWeekDates(value: string): string[] {
  const weekday = parseLocalDate(value).getDay();
  const monday = shiftDate(value, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftDate(monday, index));
}

export function dateInSelectedWeek(weekStart: string, selectedDate: string): string {
  const weekday = (parseLocalDate(selectedDate).getDay() + 6) % 7;
  return clampAgendaDate(shiftDate(weekStart, weekday));
}

export function shiftMonth(value: string, offset: number): string {
  const date = parseLocalDate(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return clampAgendaDate(localDateValue(date));
}

export function getMonthWeeks(value: string): string[][] {
  const first = `${value.slice(0, 7)}-01`;
  const last = parseLocalDate(first);
  last.setMonth(last.getMonth() + 1, 0);
  const firstMonday = getWeekDates(first)[0];
  const lastMonday = getWeekDates(localDateValue(last))[0];
  const weeks: string[][] = [];
  for (let monday = firstMonday; monday <= lastMonday; monday = shiftDate(monday, 7)) weeks.push(getWeekDates(monday));
  return weeks;
}

export function formatFullDate(value: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(parseLocalDate(value));
}

export function formatWeekRange(dates: string[]): string {
  const formatter = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
  return formatter.formatRange(parseLocalDate(dates[0]), parseLocalDate(dates[6]));
}
