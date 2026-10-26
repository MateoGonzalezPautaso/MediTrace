import { CalendarDays, ClipboardList, HeartHandshake, History, LockKeyhole, LogOut, Pill, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { Button } from '../../components/ui/Button';

interface AgendaShellProps {
  children: ReactNode;
  isLoggingOut: boolean;
  onLogout: () => void;
  activeSection?: 'agenda' | 'treatments' | 'privacy' | 'medications' | 'history' | 'caregivers' | 'cared-people';
}

export function AgendaShell({ children, isLoggingOut, onLogout, activeSection = 'agenda' }: AgendaShellProps) {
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
            {activeSection === 'treatments' ? <ClipboardList size={20} aria-hidden="true" /> : null}
            Tratamientos
          </Link>
          <Link to="/medicamentos" aria-current={activeSection === 'medications' ? 'page' : undefined} className={activeSection === 'medications' ? 'agenda-navigation-active' : undefined}>
            {activeSection === 'medications' ? <Pill size={20} aria-hidden="true" /> : null}
            Medicamentos
          </Link>
          <span className="agenda-navigation-pending">Stock<small>En progreso</small></span>
          <Link to="/historial" aria-current={activeSection === 'history' ? 'page' : undefined} className={activeSection === 'history' ? 'agenda-navigation-active' : undefined}>
            {activeSection === 'history' ? <History size={20} aria-hidden="true" /> : null}
            Historial
          </Link>
          <Link to="/cuidadores" aria-current={activeSection === 'caregivers' ? 'page' : undefined} className={activeSection === 'caregivers' ? 'agenda-navigation-active' : undefined}>
            {activeSection === 'caregivers' ? <Users size={20} aria-hidden="true" /> : null}
            Mis cuidadores
          </Link>
          <Link to="/personas-que-cuido" aria-current={activeSection === 'cared-people' ? 'page' : undefined} className={activeSection === 'cared-people' ? 'agenda-navigation-active' : undefined}>
            {activeSection === 'cared-people' ? <HeartHandshake size={20} aria-hidden="true" /> : null}
            Personas que cuido
          </Link>
          <span className="agenda-navigation-pending">Compartir resumen<small>En progreso</small></span>
          <Link to="/privacidad" aria-current={activeSection === 'privacy' ? 'page' : undefined} className={activeSection === 'privacy' ? 'agenda-navigation-active' : undefined}>
            {activeSection === 'privacy' ? <LockKeyhole size={20} aria-hidden="true" /> : null}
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
