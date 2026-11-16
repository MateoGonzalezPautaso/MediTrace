import { ChevronDown, CircleUserRound, LockKeyhole, LogOut } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import { useDisclosure } from '../../hooks/useDisclosure';
import { cn } from '../../utils/cn';
import { InitialsAvatar } from '../ui/InitialsAvatar';

interface AccountMenuProps {
  isLoggingOut: boolean;
  onLogout: () => void;
  isProfileActive: boolean;
}

/** Whose account this is, with the profile, privacy and the way out (kept apart, in the danger color). */
export function AccountMenu({ isLoggingOut, onLogout, isProfileActive }: AccountMenuProps) {
  const { user } = useAuth();
  const { isOpen, toggle, rootProps, triggerRef, handlePanelClick } = useDisclosure();
  const panelId = useId();
  const fullName = user?.full_name ?? '';
  const email = user?.email ?? '';
  const visibleName = fullName.trim() || 'Tu cuenta';

  return (
    <div className="shell-popover-root" {...rootProps}>
      <button ref={triggerRef} type="button" className={cn('shell-account-trigger', isProfileActive && 'is-active')}
        aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} onClick={toggle}>
        <InitialsAvatar fullName={fullName} email={email} color={user?.avatar_color} />
        <span className="shell-account-name"><span className="sr-only">Cuenta de</span> {visibleName}</span>
        <ChevronDown size={18} aria-hidden="true" className="shell-account-chevron" />
      </button>
      {isOpen ? (
        <div id={panelId} className="shell-popover" onClick={handlePanelClick}>
          <div className="shell-account-summary">
            <InitialsAvatar fullName={fullName} email={email} size="md" color={user?.avatar_color} />
            <div className="min-w-0">
              <p className="font-semibold">{visibleName}</p>
              {email !== '' ? <p className="text-sm text-muted">{email}</p> : null}
            </div>
          </div>
          <ul className="shell-popover-list">
            <li>
              <Link to="/perfil" className="shell-popover-link" aria-current={isProfileActive ? 'page' : undefined}>
                <CircleUserRound size={18} aria-hidden="true" /> Mi perfil
              </Link>
            </li>
            <li>
              <Link to="/privacidad" className="shell-popover-link">
                <LockKeyhole size={18} aria-hidden="true" /> Privacidad y consentimiento
              </Link>
            </li>
          </ul>
          <div className="shell-popover-separator" />
          <button type="button" className="shell-popover-link shell-logout" disabled={isLoggingOut} onClick={onLogout}>
            <LogOut size={18} aria-hidden="true" />
            {isLoggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
