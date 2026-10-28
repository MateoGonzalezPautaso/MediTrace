/** bcrypt only reads the first 72 bytes, so the backend rejects longer passwords. */
export const MAX_PASSWORD_BYTES = 72;
export const MAX_FULL_NAME_LENGTH = 120;

export const PASSWORD_TOO_LONG_MESSAGE =
  `La contraseña es demasiado larga: puede tener hasta ${MAX_PASSWORD_BYTES} caracteres simples. Las letras con tilde, la ñ y los emojis ocupan más de uno.`;

/** Something@domain.tld: the backend validates the address itself; this only catches typos. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const encoder = new TextEncoder();

/** Length in UTF-8 bytes, the unit the backend uses for the password limit. */
export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}
