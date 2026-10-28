import { Navigate, Route, Routes } from 'react-router-dom';

import { MainLayout } from './components/layout/MainLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './context/AuthProvider';
import { AgendaPage } from './features/agenda/AgendaPage';
import { CaredPeoplePage } from './features/caregivers/CaredPeoplePage';
import { CaregiversPage } from './features/caregivers/CaregiversPage';
import { DoseHistoryPage } from './features/doses/DoseHistoryPage';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { RegistrationRoute } from './features/auth/RegistrationRoute';
import { HomeRoute } from './features/home/HomeRoute';
import { MedicationsPage } from './features/medications/MedicationPage';
import { ConfirmEmailPage } from './features/privacy/ConfirmEmailPage';
import { PrivacyPage } from './features/privacy/PrivacyPage';
import { SchedulePage } from './features/treatments/SchedulePage';
import { TreatmentEditPage } from './features/treatments/TreatmentEditPage';
import { TreatmentPage } from './features/treatments/TreatmentPage';
import { TreatmentDetailPage } from './features/treatments/TreatmentDetailPage';
import { TreatmentListPage } from './features/treatments/TreatmentListPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/confirmar-correo" element={<ConfirmEmailPage />} />
          <Route element={<RegistrationRoute />}>
            <Route path="/registro" element={<RegisterPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/agenda" element={<AgendaPage />} />
            <Route path="/historial" element={<DoseHistoryPage />} />
            <Route path="/medicamentos" element={<MedicationsPage />} />
            <Route path="/tratamientos/nuevo" element={<TreatmentPage />} />
            <Route path="/tratamientos" element={<TreatmentListPage />} />
            <Route path="/tratamientos/:id" element={<TreatmentDetailPage />} />
            <Route path="/tratamientos/:id/editar" element={<TreatmentEditPage />} />
            <Route path="/tratamientos/:treatmentId/horarios" element={<SchedulePage />} />
            <Route path="/privacidad" element={<PrivacyPage />} />
            <Route path="/cuidadores" element={<CaregiversPage />} />
            <Route path="/personas-que-cuido" element={<CaredPeoplePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
