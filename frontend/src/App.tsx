import { lazy, Suspense, useEffect } from 'react';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { MainLayout } from './components/layout/MainLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './context/AuthProvider';
import { LoginPage } from './features/auth/LoginPage';
import { RegistrationRoute } from './features/auth/RegistrationRoute';
import { CaregiverInvitationRoute } from './features/caregivers/CaregiverInvitationRoute';
import { HomeRoute } from './features/home/HomeRoute';

// Pages load when they are opened: /login doesn't download the agenda, the calendar or the privacy notice.
const AgendaPage = lazy(() => import('./features/agenda/AgendaPage').then((module) => ({ default: module.AgendaPage })));
const CaredPeoplePage = lazy(() => import('./features/caregivers/CaredPeoplePage').then((module) => ({ default: module.CaredPeoplePage })));
const CaredPersonPage = lazy(() => import('./features/caregivers/CaredPersonPage').then((module) => ({ default: module.CaredPersonPage })));
const CaregiversPage = lazy(() => import('./features/caregivers/CaregiversPage').then((module) => ({ default: module.CaregiversPage })));
const DoseHistoryPage = lazy(() => import('./features/doses/DoseHistoryPage').then((module) => ({ default: module.DoseHistoryPage })));
const RegisterPage = lazy(() => import('./features/auth/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const StockPage = lazy(() => import('./features/stock/StockPage').then((module) => ({ default: module.StockPage })));
const MedicationsPage = lazy(() => import('./features/medications/MedicationPage').then((module) => ({ default: module.MedicationsPage })));
const ConfirmEmailPage = lazy(() => import('./features/privacy/ConfirmEmailPage').then((module) => ({ default: module.ConfirmEmailPage })));
const ProfilePage = lazy(() => import('./features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const PrivacyPage = lazy(() => import('./features/privacy/PrivacyPage').then((module) => ({ default: module.PrivacyPage })));
const SchedulePage = lazy(() => import('./features/treatments/SchedulePage').then((module) => ({ default: module.SchedulePage })));
const TreatmentEditPage = lazy(() => import('./features/treatments/TreatmentEditPage').then((module) => ({ default: module.TreatmentEditPage })));
const SummaryPage = lazy(() => import('./features/summary/SummaryPage').then((module) => ({ default: module.SummaryPage })));
const GeneratedSummaryPage = lazy(() => import('./features/summary/GeneratedSummaryPage').then((module) => ({ default: module.GeneratedSummaryPage })));
const SharedSummaryPage = lazy(() => import('./features/summary/SharedSummaryPage').then((module) => ({ default: module.SharedSummaryPage })));
const TreatmentPage = lazy(() => import('./features/treatments/TreatmentPage').then((module) => ({ default: module.TreatmentPage })));
const TreatmentDetailPage = lazy(() => import('./features/treatments/TreatmentDetailPage').then((module) => ({ default: module.TreatmentDetailPage })));
const TreatmentListPage = lazy(() => import('./features/treatments/TreatmentListPage').then((module) => ({ default: module.TreatmentListPage })));

/**
 * While a page loads, its place is a main region that says so. The layout moves the
 * focus to the main region on each navigation: if that was this placeholder, the focus
 * goes on to the page's own main region once it arrives (the placeholder may be gone by
 * then, so the flag lives outside any one Suspense).
 */
let placeholderHadFocus = false;

function PagePlaceholder() {
  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content focus:outline-none"
      onFocus={() => { placeholderHadFocus = true; }}
      // Moving on to something else on purpose cancels the hand-over.
      onBlur={(event) => { if (event.relatedTarget !== null) placeholderHadFocus = false; }}>
      <p role="status" className="text-muted">Cargando…</p>
    </main>
  );
}

function PassFocusToMain() {
  useEffect(() => {
    if (!placeholderHadFocus) return;
    placeholderHadFocus = false;
    const focused = document.activeElement;
    const main = document.getElementById('contenido-principal');
    if (main !== null && (focused === null || focused === document.body)) {
      // As the layout does: not every page makes its main region focusable itself.
      main.setAttribute('tabindex', '-1');
      main.classList.add('focus:outline-none');
      main.focus({ preventScroll: true });
    }
  }, []);
  return null;
}

function Page({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PagePlaceholder />}>
      <PassFocusToMain />
      {children}
    </Suspense>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/invitacion-cuidador" element={<CaregiverInvitationRoute />} />
          <Route path="/confirmar-correo" element={<Page><ConfirmEmailPage /></Page>} />
          <Route path="/resumen-compartido" element={<Page><SharedSummaryPage /></Page>} />
          <Route element={<RegistrationRoute />}>
            <Route path="/registro" element={<Page><RegisterPage /></Page>} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/agenda" element={<Page><AgendaPage /></Page>} />
            <Route path="/historial" element={<Page><DoseHistoryPage /></Page>} />
            <Route path="/medicamentos" element={<Page><MedicationsPage /></Page>} />
            <Route path="/stock" element={<Page><StockPage /></Page>} />
            <Route path="/tratamientos/nuevo" element={<Page><TreatmentPage /></Page>} />
            <Route path="/tratamientos" element={<Page><TreatmentListPage /></Page>} />
            <Route path="/tratamientos/:id" element={<Page><TreatmentDetailPage /></Page>} />
            <Route path="/tratamientos/:id/editar" element={<Page><TreatmentEditPage /></Page>} />
            <Route path="/tratamientos/:treatmentId/horarios" element={<Page><SchedulePage /></Page>} />
            <Route path="/privacidad" element={<Page><PrivacyPage /></Page>} />
            <Route path="/perfil" element={<Page><ProfilePage /></Page>} />
            <Route path="/cuidadores" element={<Page><CaregiversPage /></Page>} />
            <Route path="/personas-que-cuido" element={<Page><CaredPeoplePage /></Page>} />
            <Route path="/personas-que-cuido/:id" element={<Page><CaredPersonPage /></Page>} />
            <Route path="/resumenes" element={<Page><SummaryPage /></Page>} />
            <Route path="/resumenes/:id" element={<Page><GeneratedSummaryPage /></Page>} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
