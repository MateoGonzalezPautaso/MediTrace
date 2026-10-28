/**
 * Id of a route such as `/tratamientos/:id`: only plain positive digits. `Number()` alone
 * would read "0x10" as 16 or "1e3" as 1000 and open another treatment.
 */
export function parseRouteId(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
