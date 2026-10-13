/**
 * Zona IANA del navegador, por ejemplo "America/Argentina/Buenos_Aires". Se manda al
 * registrarse para que el backend calcule las tomas en la hora de la persona. Si el
 * navegador no la informa, el backend usa la de Argentina.
 */
export function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Si dos nombres IANA son la misma zona. Los navegadores pueden usar otro nombre
 * para la misma zona (Chrome dice "America/Buenos_Aires" por
 * "America/Argentina/Buenos_Aires"), así que se comparan ya normalizados.
 */
export function isSameTimeZone(first: string, second: string): boolean {
  try {
    const canonical = (zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
    return canonical(first) === canonical(second);
  } catch {
    return first === second;
  }
}
