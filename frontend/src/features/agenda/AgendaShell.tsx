import { useContext } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { AccountMenu } from '../../components/layout/AccountMenu';
import { MoreSectionsDialog } from '../../components/layout/MoreSectionsDialog';
import { NoticesMenu } from '../../components/layout/NoticesMenu';
import { ShellNavLink } from '../../components/layout/ShellNavLink';
import { CLINICAL_NOTICE, NAV_GROUPS, PRIVACY_ITEM } from '../../components/layout/shellSections';
import type { WorkspaceSection } from '../../components/layout/shellSections';
import { StockAlertsContext } from '../../context/StockAlertsContext';
import { cn } from '../../utils/cn';

interface AgendaShellProps {
  children: ReactNode;
  isLoggingOut: boolean;
  onLogout: () => void;
  activeSection?: WorkspaceSection;
}

/**
 * Frame of every private route: a top bar with the logo, the notices and the
 * account, and the grouped navigation. Wide screens show the navigation as a
 * sidebar; small ones as a bottom bar with the daily sections and «Más». The same
 * links serve both layouts, so each one exists once in the page.
 */
export function AgendaShell({ children, isLoggingOut, onLogout, activeSection = 'agenda' }: AgendaShellProps) {
  // Read only: the provider in MainLayout makes the request. Without it there is no badge.
  const lowStockCount = useContext(StockAlertsContext)?.alerts.length ?? 0;
  return (
    <div className="agenda-shell" data-section={activeSection}>
      <header className="shell-topbar">
        <Link to="/" className="agenda-brand-link" aria-label="MediTrace, inicio">
          <img src={logo} alt="MediTrace" width="912" height="160" />
        </Link>
        <div className="shell-topbar-actions">
          <NoticesMenu />
          <AccountMenu isLoggingOut={isLoggingOut} onLogout={onLogout} isProfileActive={activeSection === 'profile'} />
        </div>
      </header>
      <nav aria-label="Secciones" className="shell-nav">
        {NAV_GROUPS.map((group) => {
          const headingId = `shell-nav-${group.id}`;
          return (
            <div key={group.id} className="shell-nav-group">
              {group.label !== null ? <p id={headingId} className="shell-nav-heading">{group.label}</p> : null}
              <ul className="shell-nav-list" aria-labelledby={group.label !== null ? headingId : undefined}>
                {group.items.map((item) => (
                  <li key={item.section} className={cn(item.primary && 'is-primary')}>
                    <ShellNavLink item={item} isActive={activeSection === item.section}
                      badgeCount={item.section === 'stock' ? lowStockCount : 0} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <ul className="shell-nav-list shell-nav-footer">
          <li><ShellNavLink item={PRIVACY_ITEM} isActive={activeSection === PRIVACY_ITEM.section} /></li>
        </ul>
        <p className="shell-sidebar-notice">{CLINICAL_NOTICE}</p>
        <MoreSectionsDialog activeSection={activeSection} />
      </nav>
      <div className="agenda-workspace">{children}</div>
    </div>
  );
}
