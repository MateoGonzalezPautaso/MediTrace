import { Navigate, Route, Routes } from 'react-router-dom';

import { MainLayout } from './components/layout/MainLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './context/AuthProvider';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { RegistrationRoute } from './features/auth/RegistrationRoute';
import { HomePage } from './features/home/HomePage';
import { MedicationsPage } from './features/medications/MedicationPage';
import { PrivacyPage } from './features/privacy/PrivacyPage';
import { SchedulePage } from './features/treatments/SchedulePage';
import { TreatmentPage } from './features/treatments/TreatmentPage';
import { TreatmentDetailPage } from './features/treatments/TreatmentDetailPage';
import { TreatmentListPage } from './features/treatments/TreatmentListPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<HomePage />} />
        </Route>
        <Route element={<MainLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RegistrationRoute />}>
            <Route path="/registro" element={<RegisterPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/medicamentos" element={<MedicationsPage />} />
            <Route path="/tratamientos/nuevo" element={<TreatmentPage />} />
            <Route path="/tratamientos" element={<TreatmentListPage />} />
            <Route path="/tratamientos/:id" element={<TreatmentDetailPage />} />
            <Route path="/tratamientos/:treatmentId/horarios" element={<SchedulePage />} />
          </Route>

          {/* La página decide sola a dónde mandar si no hay sesión abierta. */}
          <Route path="/privacidad" element={<PrivacyPage />} />

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
