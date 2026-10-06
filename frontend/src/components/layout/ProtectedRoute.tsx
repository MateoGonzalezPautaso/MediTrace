import { Navigate, Outlet } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';

export function ProtectedRoute() {
  const { status } = useAuth();

  if (status === 'restoring') {
    return (
      <main id="contenido-principal" className="mx-auto w-full max-w-xl px-4 py-10">
        <p aria-live="polite" className="text-slate-700">
          Verificando tu sesión…
        </p>
      </main>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}