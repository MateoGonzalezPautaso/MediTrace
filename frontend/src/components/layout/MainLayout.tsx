import { startTransition, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import { AgendaShell } from '../../features/agenda/AgendaShell';
import { Button } from '../ui/Button';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Inicio',
  '/agenda': 'Agenda',
  '/registro': 'Crear tu cuenta',
  '/login': 'Iniciar sesión',
  '/privacidad': 'Configuración y privacidad',
  '/medicamentos': 'Mis medicamentos',
  '/tratamientos/nuevo': 'Crear tratamiento',
  '/tratamientos': 'Mis tratamientos',
};

export interface MainLayoutContext {
  isLoggingOut: boolean;
}

function resolveRouteTitle(pathname: string): string {
  if (/^\/agenda\/?$/i.test(pathname)) return 'Agenda';
  if (/^\/medicamentos\/?$/i.test(pathname)) return 'Mis medicamentos';
  if (/^\/tratamientos\/nuevo\/?$/i.test(pathname)) return 'Crear tratamiento';
  if (/^\/tratamientos\/[^/]+\/editar\/?$/i.test(pathname)) return 'Editar tratamiento';
  if (/^\/tratamientos\/[^/]+\/?$/i.test(pathname)) return 'Detalle del tratamiento';
  if (/^\/tratamientos\/[^/]+\/horarios\/?$/i.test(pathname)) return 'Configurar horarios';
  return (
    ROUTE_TITLES[pathname] ??
    (pathname.startsWith('/tratamientos/') ? 'Detalle del tratamiento' : 'MediTrace')
  );
}

export function MainLayout() {
  const location = useLocation();
  const { status, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const previousPath = useRef(location.pathname);
  const routeTitle = resolveRouteTitle(location.pathname);
  const isStandalonePage = ['/', '/login', '/registro'].includes(location.pathname);
  const isAgendaPage = /^\/agenda\/?$/i.test(location.pathname);
  const isTreatmentListPage = /^\/tratamientos\/?$/i.test(location.pathname);
  const isNewTreatmentPage = /^\/tratamientos\/nuevo\/?$/i.test(location.pathname);
  const isSchedulePage = /^\/tratamientos\/[^/]+\/horarios\/?$/i.test(location.pathname);
  const isEditTreatmentPage = /^\/tratamientos\/[^/]+\/editar\/?$/i.test(location.pathname);
  const isTreatmentDetailPage = !isNewTreatmentPage && !isEditTreatmentPage && /^\/tratamientos\/[^/]+\/?$/i.test(location.pathname);
  const isPrivacyPage = /^\/privacidad\/?$/i.test(location.pathname);
  const isMedicationsPage = /^\/medicamentos\/?$/i.test(location.pathname);
  const usesWorkspaceShell = isAgendaPage || isTreatmentListPage || isNewTreatmentPage || isTreatmentDetailPage || isSchedulePage || isEditTreatmentPage || isPrivacyPage || isMedicationsPage;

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

      {!isStandalonePage && !usesWorkspaceShell ? (
        <header className="border-b border-slate-300 bg-white">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4">
            <Link
              to="/"
              className="rounded text-xl font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800"
            >
              MediTrace
            </Link>
            <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2">
              <p className="text-sm text-slate-700">
                Gestión y seguimiento de tratamientos farmacológicos
              </p>

              {/*
                El consentimiento es revocable, así que el acceso a la pantalla tiene
                que estar a la vista y no escondido detrás de la sesión.
              */}
              {status === 'authenticated' ? (
                <nav aria-label="Secciones" className="flex flex-wrap items-center gap-4">
                  <Link to="/agenda" className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
                    Agenda
                  </Link>
                  <Link to="/medicamentos" className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
                    Mis medicamentos
                  </Link>
                  <Link to="/tratamientos" className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
                    Mis tratamientos
                  </Link>
                  <Link to="/tratamientos/nuevo" className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
                    Crear tratamiento
                  </Link>
                  <Link
                    to="/privacidad"
                    className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
                  >
                    Privacidad y consentimiento
                  </Link>
                  <Button type="button" variant="secondary" disabled={isLoggingOut} onClick={() => void handleLogout()}>
                    {isLoggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
                  </Button>
                </nav>
              ) : null}
            </div>
          </div>
        </header>
      ) : null}

      {/*
        react-router deja el foco en el body al navegar, así que este aviso
        hace que los lectores de pantalla anuncien la página nueva.
      */}
      <div aria-live="polite" className="sr-only">
        {routeTitle}
      </div>

      <div className={isStandalonePage || usesWorkspaceShell ? 'flex-1' : 'mx-auto w-full max-w-5xl flex-1 px-4'}>
        {usesWorkspaceShell && (status === 'authenticated' || isLoggingOut) ? (
          <AgendaShell activeSection={isPrivacyPage ? 'privacy' : isMedicationsPage ? 'medications' : isTreatmentListPage || isNewTreatmentPage || isTreatmentDetailPage || isSchedulePage || isEditTreatmentPage ? 'treatments' : 'agenda'} isLoggingOut={isLoggingOut} onLogout={() => void handleLogout()}>
            <Outlet context={{ isLoggingOut }} />
          </AgendaShell>
        ) : <Outlet context={{ isLoggingOut }} />}
      </div>

      {!isStandalonePage && !usesWorkspaceShell ? (
        <footer className="border-t border-slate-300 bg-white">
          <div className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-slate-700">
            <p>
              MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de
              salud.
            </p>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
