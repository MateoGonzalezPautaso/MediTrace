import { Navigate } from 'react-router-dom';

import transparentLogo from '../../assets/meditrace-logo-transparent.png';
import { useAuth } from '../../context/AuthContext';
import { DEFAULT_AUTHENTICATED_PATH } from '../../utils/authNavigation';
import { HomePage } from './HomePage';

export function HomeRoute() {
  const { status } = useAuth();

  if (status === 'restoring') {
    return (
      <main id="contenido-principal" tabIndex={-1} className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-canvas px-6 text-ink focus:outline-none">
        <img src={transparentLogo} alt="MediTrace" width={912} height={160} className="h-auto w-48 max-w-full" />
        <p role="status" className="text-muted">Verificando tu sesión…</p>
      </main>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to={DEFAULT_AUTHENTICATED_PATH} replace />;
  }

  return <HomePage />;
}
