/**
 * Up to two letters for the account avatar: first and last word of the name.
 * Falls back to the first letter of the email when the name has no letters to show.
 */
export function initialsOf(fullName: string, email: string): string {
  const words = fullName.trim().split(/\s+/u).filter((word) => word !== '');
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  const initials = picked.map((word) => Array.from(word ?? '')[0] ?? '').join('');
  const fallback = Array.from(email.trim())[0] ?? '';
  return (initials || fallback).toLocaleUpperCase('es-AR');
}
