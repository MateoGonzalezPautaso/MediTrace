import { startTransition, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import { CaredPeopleProvider } from '../../context/CaredPeopleProvider';
import { StockAlertsProvider } from '../../context/StockAlertsProvider';
import { AgendaShell } from '../../features/agenda/AgendaShell';

type WorkspaceSection = 'agenda' | 'treatments' | 'privacy' | 'medications' | 'stock' | 'history' | 'caregivers' | 'cared-people' | 'summary';

/**
 * Title and section of each route, also with a trailing slash or capitals in the URL.
 * Private routes are framed by AgendaShell; `/`, `/login` and `/registro` bring their own layout.
 */
const ROUTES: { pattern: RegExp; title: string; section: WorkspaceSection | null }[] = [
  { pattern: /^\/$/, title: 'Inicio', section: null },
  { pattern: /^\/login\/?$/i, title: 'Iniciar sesión', section: null },
  { pattern: /^\/registro\/?$/i, title: 'Crear tu cuenta', section: null },
  { pattern: /^\/confirmar-correo\/?$/i, title: 'Confirmar el correo', section: null },
  { pattern: /^\/resumen-compartido\/?$/i, title: 'Resumen compartido', section: null },
  { pattern: /^\/agenda\/?$/i, title: 'Agenda', section: 'agenda' },
  { pattern: /^\/historial\/?$/i, title: 'Historial y seguimiento', section: 'history' },
  { pattern: /^\/medicamentos\/?$/i, title: 'Medicamentos', section: 'medications' },
  { pattern: /^\/stock\/?$/i, title: 'Stock y reposición', section: 'stock' },
  { pattern: /^\/privacidad\/?$/i, title: 'Configuración y privacidad', section: 'privacy' },
  { pattern: /^\/cuidadores\/?$/i, title: 'Mis cuidadores', section: 'caregivers' },
  { pattern: /^\/personas-que-cuido\/?$/i, title: 'Personas que cuido', section: 'cared-people' },
  { pattern: /^\/personas-que-cuido\/[^/]+\/?$/i, title: 'Lo que te comparte', section: 'cared-people' },
  { pattern: /^\/resumenes\/?$/i, title: 'Preparar un resumen', section: 'summary' },
  { pattern: /^\/resumenes\/[^/]+\/?$/i, title: 'Resumen generado', section: 'summary' },
  { pattern: /^\/tratamientos\/?$/i, title: 'Mis tratamientos', section: 'treatments' },
  { pattern: /^\/tratamientos\/nuevo\/?$/i, title: 'Crear tratamiento', section: 'treatments' },
  { pattern: /^\/tratamientos\/[^/]+\/editar\/?$/i, title: 'Editar tratamiento', section: 'treatments' },
  { pattern: /^\/tratamientos\/[^/]+\/horarios\/?$/i, title: 'Configurar horarios', section: 'treatments' },
  { pattern: /^\/tratamientos\/[^/]+\/?$/i, title: 'Detalle del tratamiento', section: 'treatments' },
];

export interface MainLayoutContext {
  isLoggingOut: boolean;
}

export function MainLayout() {
  const location = useLocation();
  const { status, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const previousPath = useRef(location.pathname);
  const route = ROUTES.find(({ pattern }) => pattern.test(location.pathname));
  const routeTitle = route?.title ?? 'MediTrace';
  const section = route?.section ?? null;

  useEffect(() => {
    document.title = `${routeTitle} | MediTrace`;
  }, [routeTitle]);

  useEffect(() => {
    const hasNavigated = previousPath.current !== location.pathname;
    previousPath.current = location.pathname;
    if (!hasNavigated || ['/login', '/registro'].includes(location.pathname)) return;
    const main = document.getElementById('contenido-principal');
    if (main !== null) {
      main.setAttribute('tabindex', '-1');
      main.classList.add('focus:outline-none');
      main.focus({ preventScroll: true });
    }
  }, [location.pathname]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      startTransition(() => {
        void navigate('/', { replace: true });
        setIsLoggingOut(false);
      });
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido-principal"
        className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:outline-2 focus:outline-offset-2 focus:outline-blue-800"
      >
        Saltar al contenido principal
      </a>

      {/*
        react-router deja el foco en el body al navegar, así que este aviso
        hace que los lectores de pantalla anuncien la página nueva.
      */}
      <div aria-live="polite" className="sr-only">
        {routeTitle}
      </div>

      <div className="flex-1">
        {section !== null && (status === 'authenticated' || isLoggingOut) ? (
          <StockAlertsProvider>
            <CaredPeopleProvider>
              <AgendaShell activeSection={section} isLoggingOut={isLoggingOut} onLogout={() => void handleLogout()}>
                <Outlet context={{ isLoggingOut }} />
              </AgendaShell>
            </CaredPeopleProvider>
          </StockAlertsProvider>
        ) : <Outlet context={{ isLoggingOut }} />}
      </div>
    </div>
  );
}
