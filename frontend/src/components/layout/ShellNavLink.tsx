import { Link } from 'react-router-dom';

import { cn } from '../../utils/cn';
import type { ShellNavItem } from './shellSections';

interface ShellNavLinkProps {
  item: ShellNavItem;
  isActive: boolean;
  /** Open low-stock alerts, shown on «Stock y reposición». */
  badgeCount?: number;
  onClick?: () => void;
}

export function ShellNavLink({ item, isActive, badgeCount = 0, onClick }: ShellNavLinkProps) {
  const Icon = item.icon;
  return (
    <Link to={item.to} aria-current={isActive ? 'page' : undefined} onClick={onClick}
      className={cn('shell-nav-link', isActive && 'is-active', item.shortLabel !== undefined && 'has-short-label')}>
      <span className="shell-nav-icon"><Icon size={20} aria-hidden="true" /></span>
      <span className="shell-nav-label">{item.label}</span>
      {item.shortLabel !== undefined ? <span className="shell-nav-short-label" aria-hidden="true">{item.shortLabel}</span> : null}
      {badgeCount > 0 ? (
        <span className="agenda-navigation-badge">
          <span aria-hidden="true">{badgeCount}</span>
          <span className="sr-only">, {badgeCount === 1 ? '1 aviso de stock bajo' : `${badgeCount} avisos de stock bajo`}</span>
        </span>
      ) : null}
    </Link>
  );
}
