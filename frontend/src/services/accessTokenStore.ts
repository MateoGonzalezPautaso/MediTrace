import type { AccessToken } from '../types/user';

const EXPIRY_SKEW_MS = 30_000;

let accessToken: string | null = null;
let expiresAtMs: number | null = null;

/**
 * El access token vive solo en memoria, nunca en localStorage ni sessionStorage.
 *
 * localStorage es legible desde cualquier script que se ejecute en la pagina, asi
 * que un XSS se llevaria el token. El refresh token, que es la credencial que
 * dura, ya esta en una cookie httpOnly que el JavaScript no puede leer. Perder el
 * access token al recargar no cuesta nada: se recupera con /auth/refresh.
 */
export function storeAccessToken(token: AccessToken): void {
  accessToken = token.access_token;
  expiresAtMs = Date.now() + token.expires_in * 1000;
}

export function clearAccessToken(): void {
  accessToken = null;
  expiresAtMs = null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function isAccessTokenUsable(skewMs: number = EXPIRY_SKEW_MS): boolean {
  if (accessToken === null || expiresAtMs === null) {
    return false;
  }
  return Date.now() < expiresAtMs - skewMs;
}

export function getMillisecondsUntilExpiry(): number | null {
  if (expiresAtMs === null) {
    return null;
  }
  return Math.max(0, expiresAtMs - Date.now());
}
