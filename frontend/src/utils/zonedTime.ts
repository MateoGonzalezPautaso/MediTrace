/** Partes de fecha y hora de un instante leídas en una zona IANA. */
function zonedParts(instant: Date, timeZone: string) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(format.formatToParts(instant).find((part) => part.type === type)?.value);
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour'), minute: read('minute'), second: read('second') };
}

/** Diferencia (ms) entre la hora de pared de la zona y UTC en ese instante. */
function zoneOffset(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * El instante en que en `timeZone` el reloj marca `date` ("AAAA-MM-DD") y `time` ("HH:MM").
 */
export function zonedTimeToInstant(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  // Dos pasadas: la segunda corrige el desfase cuando hay un cambio de horario en el medio.
  let guess = new Date(wallAsUtc - zoneOffset(new Date(wallAsUtc), timeZone));
  guess = new Date(wallAsUtc - zoneOffset(guess, timeZone));
  return guess;
}

/** "HH:MM" de un instante en la zona indicada. */
export function formatTimeInZone(instant: string | Date, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  try {
    return new Intl.DateTimeFormat('es-AR', { ...options, timeZone }).format(new Date(instant));
  } catch {
    return new Intl.DateTimeFormat('es-AR', options).format(new Date(instant));
  }
}