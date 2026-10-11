import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import type { AuthContextValue, AuthStatus } from '../src/context/AuthContext';
import { MainLayout } from '../src/components/layout/MainLayout';
import { RegistrationRoute } from '../src/features/auth/RegistrationRoute';
import { HomePage } from '../src/features/home/HomePage';

function HistoryBack() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Back</button>;
}

function renderRoute(status: AuthStatus) {
  const context: AuthContextValue = {
    status,
    user: null,
    login: vi.fn(),
    logout: vi.fn(),
    getValidAccessToken: vi.fn(),
  };
  return render(
    <AuthContext.Provider value={context}>
      <MemoryRouter initialEntries={['/previous', '/registro']} initialIndex={1}>
        <HistoryBack />
        <Routes>
          <Route path="/previous" element={<h1>Previous page</h1>} />
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route element={<RegistrationRoute />}>
              <Route path="/registro" element={<form aria-label="Registration form" />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RegistrationRoute', () => {
  it('shows neither the form nor navigation while restoring a session', () => {
    renderRoute('restoring');
    expect(screen.getByRole('status')).toHaveTextContent('Verificando tu sesión…');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('allows registration without a session', () => {
    renderRoute('unauthenticated');
    expect(screen.getByRole('form')).toBeInTheDocument();
  });

  it('replaces registration with the home page for an active session', async () => {
    const user = userEvent.setup();
    renderRoute('authenticated');
    expect(await screen.findByRole('heading', { level: 1, name: /Más claridad/ })).toBeInTheDocument();
    expect(document.title).toBe('Inicio | MediTrace');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Previous page' })).toBeInTheDocument();
  });
});
