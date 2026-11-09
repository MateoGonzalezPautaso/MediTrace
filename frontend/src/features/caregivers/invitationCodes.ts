/**
 * The code of an invitation link (HU21). Accepting needs it: account emails are not
 * verified, so the code shows that whoever accepts got the link. The link opens the
 * login first, so the code waits in this tab's sessionStorage until the answer, and is
 * removed then. It never goes to a server except to accept.
 */
const STORAGE_KEY = 'meditrace.invitation-codes';

type Codes = Record<string, string>;

function read(): Codes {
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = saved === null ? {} : JSON.parse(saved);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Codes) : {};
  } catch {
    return {};
  }
}

function write(codes: Codes): void {
  try {
    if (Object.keys(codes).length === 0) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(codes));
  } catch {
    // Without storage the person opens the link again after signing in.
  }
}

/** The invitation and code of a link `/invitacion-cuidador#invitacion=…&codigo=…`, or null. */
export function invitationCodeFrom(hash: string): { id: number; code: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const id = Number(params.get('invitacion'));
  const code = params.get('codigo')?.trim() ?? '';
  return Number.isInteger(id) && id > 0 && code !== '' ? { id, code } : null;
}

export function rememberInvitationCode(id: number, code: string): void {
  write({ ...read(), [String(id)]: code });
}

export function invitationCodeFor(id: number): string | null {
  return read()[String(id)] ?? null;
}

export function forgetInvitationCode(id: number): void {
  const codes = read();
  delete codes[String(id)];
  write(codes);
}
