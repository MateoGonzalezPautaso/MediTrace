import { Navigate, Outlet } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import { AuthLayout } from './AuthLayout';

export function RegistrationRoute() {
  const { status } = useAuth();

  if (status === 'restoring') {
    return (
      <AuthLayout variant="register">
        <h1 className="text-3xl font-semibold tracking-tight">Creá tu cuenta</h1>
        <p role="status" className="mt-6 text-muted">Verificando tu sesión…</p>
      </AuthLayout>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
