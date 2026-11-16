import type { AvatarColor } from '../../types/user';
import { initialsOf } from '../../utils/initials';
import { cn } from '../../utils/cn';

interface InitialsAvatarProps {
  fullName: string;
  email: string;
  size?: 'sm' | 'md' | 'lg';
  /** Chosen in «Mi perfil»; null or missing uses the default color. */
  color?: AvatarColor | null;
  className?: string;
}

/**
 * Decorative: the name is always shown or announced next to it, so screen
 * readers skip the letters. There is no photo: the person picks a color instead.
 */
export function InitialsAvatar({ fullName, email, size = 'sm', color, className }: InitialsAvatarProps) {
  return (
    <span aria-hidden="true" data-color={color ?? 'teal'} className={cn('initials-avatar', `initials-avatar-${size}`, className)}>
      {initialsOf(fullName, email)}
    </span>
  );
}
