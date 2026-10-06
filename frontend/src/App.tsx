import { Navigate, Route, Routes } from 'react-router-dom';

import { MainLayout } from './components/layout/MainLayout';
import { AuthProvider } from './context/AuthProvider';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { PrivacyPage } from './features/privacy/PrivacyPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registro" element={<RegisterPage />} />
          {/* La página decide sola a dónde mandar si no hay sesión abierta. */}
          <Route path="/privacidad" element={<PrivacyPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
