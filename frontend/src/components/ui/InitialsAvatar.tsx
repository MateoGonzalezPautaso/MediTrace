import { initialsOf } from '../../utils/initials';
import { cn } from '../../utils/cn';

interface InitialsAvatarProps {
  fullName: string;
  email: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Decorative: the name is always shown or announced next to it, so screen
 * readers skip the letters. There is no photo yet: the API stores none.
 */
export function InitialsAvatar({ fullName, email, size = 'sm', className }: InitialsAvatarProps) {
  return (
    <span aria-hidden="true" className={cn('initials-avatar', `initials-avatar-${size}`, className)}>
      {initialsOf(fullName, email)}
    </span>
  );
}
