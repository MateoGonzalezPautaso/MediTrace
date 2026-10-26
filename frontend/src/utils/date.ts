/**
 * "2026-10-01" son fechas de calendario que Pydantic serializa como medianoche
 * UTC. Pasarlas por new Date() y formatear en la zona local corre un día para
 * atrás en América/Buenos_Aires, así que se arman a mano de sus partes.
 */
export function formatEffectiveDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return isoDate;
  }
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

/** El backend escribe las marcas en UTC con sufijo Z, que Date entiende tal cual. */
export function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(parsed);
}
/** Day of an instant from the API, e.g. "26 de octubre de 2026". */
export function formatDay(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' }).format(parsed);
}
