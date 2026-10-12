import { CalendarDays, LockKeyhole, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import logo from '../../assets/meditrace-logo-transparent.png';
import { Button } from '../../components/ui/Button';

interface AgendaShellProps {
  children: ReactNode;
  isLoggingOut: boolean;
  onLogout: () => void;
}

export function AgendaShell({ children, isLoggingOut, onLogout }: AgendaShellProps) {
  return (
    <div className="agenda-shell">
      <aside className="agenda-sidebar" aria-label="Tu espacio personal">
        <Link to="/" className="agenda-brand-link" aria-label="MediTrace, inicio">
          <img src={logo} alt="MediTrace" width="912" height="160" />
        </Link>
        <div className="agenda-profile">
          <p className="font-semibold">Tu espacio personal</p>
          <p className="mt-1 text-sm text-muted">Mi organización diaria</p>
        </div>
        <nav aria-label="Secciones" className="agenda-navigation">
          <Link to="/agenda" aria-current="page" className="agenda-navigation-active">
            <CalendarDays size={20} aria-hidden="true" /> Agenda
          </Link>
          <Link to="/tratamientos">Tratamientos</Link>
          <Link to="/medicamentos">Medicamentos</Link>
          {['Stock', 'Historial', 'Cuidadores', 'Compartir resumen'].map((label) => (
            <span key={label} className="agenda-navigation-pending">
              {label}<small>En progreso</small>
            </span>
          ))}
          <Link to="/privacidad">Privacidad y consentimiento</Link>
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
