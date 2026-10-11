import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import type { MainLayoutContext } from './MainLayout';

export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();
  const layout = useOutletContext<MainLayoutContext | null>();

  if (status === 'restoring' || layout?.isLoggingOut) {
    return (
      <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
        <p aria-live="polite" className="text-slate-700">
          {layout?.isLoggingOut ? 'Cerrando sesión…' : 'Verificando tu sesión…'}
        </p>
      </main>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ returnTo: `${location.pathname}${location.search}${location.hash}` }} />;
  }

  return <Outlet />;
}
