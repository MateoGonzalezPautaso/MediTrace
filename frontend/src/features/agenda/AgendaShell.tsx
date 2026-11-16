import { CalendarDays, ClipboardList, HeartHandshake, History, LockKeyhole, LogOut, Package, Pill, Share2, Users } from 'lucide-react';
import { useContext } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { Button } from '../../components/ui/Button';
import { StockAlertsContext } from '../../context/StockAlertsContext';

interface AgendaShellProps {
  children: ReactNode;
  isLoggingOut: boolean;
  onLogout: () => void;
  activeSection?: 'agenda' | 'treatments' | 'privacy' | 'medications' | 'stock' | 'history' | 'caregivers' | 'cared-people' | 'summary';
}

export function AgendaShell({ children, isLoggingOut, onLogout, activeSection = 'agenda' }: AgendaShellProps) {
  // Read only: the provider in MainLayout makes the request. Without it there is no badge.
  const lowStockCount = useContext(StockAlertsContext)?.alerts.length ?? 0;
  return (
    <div className="agenda-shell" data-section={activeSection}>
      <aside className="agenda-sidebar" aria-label="Tu espacio personal">
        <Link to="/" className="agenda-brand-link" aria-label="MediTrace, inicio">
          <img src={logo} alt="MediTrace" width="912" height="160" />
        </Link>
        <div className="agenda-profile">
          <p className="font-semibold">Tu espacio personal</p>
          <p className="mt-1 text-sm text-muted">Mi organización diaria</p>
        </div>
        <nav aria-label="Secciones" className="agenda-navigation">
          <Link to="/agenda" aria-current={activeSection === 'agenda' ? 'page' : undefined} className={activeSection === 'agenda' ? 'agenda-navigation-active' : undefined}>
            <CalendarDays size={20} aria-hidden="true" /> Agenda
          </Link>
          <Link to="/tratamientos" aria-current={activeSection === 'treatments' ? 'page' : undefined} className={activeSection === 'treatments' ? 'agenda-navigation-active' : undefined}>
            <ClipboardList size={20} aria-hidden="true" />
            Tratamientos
          </Link>
          <Link to="/medicamentos" aria-current={activeSection === 'medications' ? 'page' : undefined} className={activeSection === 'medications' ? 'agenda-navigation-active' : undefined}>
            <Pill size={20} aria-hidden="true" />
            Medicamentos
          </Link>
          <Link to="/stock" aria-current={activeSection === 'stock' ? 'page' : undefined} className={activeSection === 'stock' ? 'agenda-navigation-active' : undefined}>
            <Package size={20} aria-hidden="true" />
            Stock y reposición
            {lowStockCount > 0 ? (
              <span className="agenda-navigation-badge">
                <span aria-hidden="true">{lowStockCount}</span>
                <span className="sr-only">, {lowStockCount === 1 ? '1 aviso de stock bajo' : `${lowStockCount} avisos de stock bajo`}</span>
              </span>
            ) : null}
          </Link>
          <Link to="/historial" aria-current={activeSection === 'history' ? 'page' : undefined} className={activeSection === 'history' ? 'agenda-navigation-active' : undefined}>
            <History size={20} aria-hidden="true" />
            Historial
          </Link>
          <Link to="/cuidadores" aria-current={activeSection === 'caregivers' ? 'page' : undefined} className={activeSection === 'caregivers' ? 'agenda-navigation-active' : undefined}>
            <Users size={20} aria-hidden="true" />
            Mis cuidadores
          </Link>
          <Link to="/personas-que-cuido" aria-current={activeSection === 'cared-people' ? 'page' : undefined} className={activeSection === 'cared-people' ? 'agenda-navigation-active' : undefined}>
            <HeartHandshake size={20} aria-hidden="true" />
            Personas que cuido
          </Link>
          <Link to="/resumenes" aria-current={activeSection === 'summary' ? 'page' : undefined} className={activeSection === 'summary' ? 'agenda-navigation-active' : undefined}>
            <Share2 size={20} aria-hidden="true" />
            Compartir resumen
          </Link>
          <Link to="/privacidad" aria-current={activeSection === 'privacy' ? 'page' : undefined} className={activeSection === 'privacy' ? 'agenda-navigation-active' : undefined}>
            <LockKeyhole size={20} aria-hidden="true" />
            Privacidad y consentimiento
          </Link>
        </nav>
        <div className="agenda-sidebar-footer">
          <p className="text-sm text-muted">MediTrace organiza lo que vos cargás. No toma decisiones clínicas.</p>
          <Button appearance="brand" variant="secondary" className="agenda-logout" disabled={isLoggingOut} onClick={onLogout}>
            <LogOut size={18} aria-hidden="true" />
            {isLoggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Button>
        </div>
      </aside>
      <div className="agenda-workspace">
        <header className="agenda-topbar">
          <p className="font-medium">Mi organización diaria</p>
          <span className="inline-flex items-center gap-2 text-sm text-focus">
            <LockKeyhole size={16} aria-hidden="true" /> Tu espacio personal
          </span>
        </header>
        {children}
      </div>
    </div>
  );
}
