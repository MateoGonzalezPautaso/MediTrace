import type { AvatarColor } from '../types/user';

/** The palette of «Mi perfil», in the order it is offered. Each name has its colors in index.css. */
export const AVATAR_COLORS: { value: AvatarColor; label: string }[] = [
  { value: 'teal', label: 'Turquesa' },
  { value: 'blue', label: 'Azul' },
  { value: 'green', label: 'Verde' },
  { value: 'amber', label: 'Ámbar' },
  { value: 'rose', label: 'Rosa' },
  { value: 'violet', label: 'Violeta' },
];
