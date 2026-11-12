/**
 * Id of a route such as `/tratamientos/:id`: only plain positive digits. `Number()` alone
 * would read "0x10" as 16 or "1e3" as 1000 and open another treatment.
 */
export function parseRouteId(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Id of a route such as `/resumenes/:id`, where the API uses a UUID. An invalid
 * value is treated as not found instead of asking the server for another resource.
 */
export function parseUuidRouteId(raw: string | undefined): string | null {
  return raw !== undefined && UUID_PATTERN.test(raw) ? raw.toLowerCase() : null;
}
