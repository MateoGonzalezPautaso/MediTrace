export const MIN_AGENDA_DATE = '1900-01-01';
export const MAX_AGENDA_DATE = '2100-12-31';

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

export function formatFullDate(value: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(parseLocalDate(value));
}

export function formatWeekRange(dates: string[]): string {
  const formatter = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${formatter.format(parseLocalDate(dates[0]))} – ${formatter.format(parseLocalDate(dates[6]))}`;
}
