export const DEFAULT_AUTHENTICATED_PATH = '/agenda';

const INTERNAL_ORIGIN = 'https://meditrace.invalid';
const PRIVATE_PATH_PATTERN = /^\/(?:agenda|historial|medicamentos|privacidad|cuidadores|personas-que-cuido(?:\/\d+)?|tratamientos(?:\/(?:nuevo|\d+(?:\/(?:horarios|editar))?))?)\/?$/i;

export function getLoginDestination(state: unknown): string {
  if (
    typeof state !== 'object' || state === null ||
    !('returnTo' in state) || typeof state.returnTo !== 'string' ||
    !state.returnTo.startsWith('/')
  ) {
    return DEFAULT_AUTHENTICATED_PATH;
  }

  try {
    const destination = new URL(state.returnTo, INTERNAL_ORIGIN);
    if (destination.origin !== INTERNAL_ORIGIN || !PRIVATE_PATH_PATTERN.test(destination.pathname)) {
      return DEFAULT_AUTHENTICATED_PATH;
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return DEFAULT_AUTHENTICATED_PATH;
  }
}
