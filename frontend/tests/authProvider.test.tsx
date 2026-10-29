import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import { REFRESH_SKEW_MS } from '../src/context/sessionController';
import { clearAccessToken, getAccessToken } from '../src/services/accessTokenStore';
import { api } from '../src/services/api';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(),
  refreshSession: refreshSessionMock,
  loginUser: loginUserMock,
}));

const EXPIRES_IN_SECONDS = 900;

function session(token: string) {
  return {
    user: { id: '00000000-0000-4000-8000-000000000007', email: 'persona@example.invalid', full_name: 'Persona Sintética', is_active: true, created_at: '2026-10-01T00:00:00Z' },
    token: { access_token: token, token_type: 'bearer', expires_in: EXPIRES_IN_SECONDS },
  };
}

function httpError(status: number): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: 'La sesión es inválida o expirada.' }, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

/** Fake HTTP layer: answers each path with a status, recording the token it received. */
function fakeServer(routes: Record<string, number[]>, requests: string[]): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    const path = config.url ?? '';
    requests.push(`${config.method?.toUpperCase()} ${path} ${String(config.headers.get('Authorization'))}`);
    const status = routes[path]?.shift() ?? 200;
    const response = { data: status < 400 ? [] : { detail: 'No autorizado.' }, status, statusText: '', headers: {}, config };
    if (status >= 400) {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response);
    }
    return response;
  };
}

const originalAdapter = api.defaults.adapter;

beforeEach(() => {
  clearAccessToken();
  refreshSessionMock.mockReset();
  loginUserMock.mockReset();
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  vi.useRealTimers();
  clearAccessToken();
});

describe('AuthProvider with the HTTP interceptors', () => {
  it('keeps the page and what was typed when the scheduled refresh fails transiently', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const requests: string[] = [];
    api.defaults.adapter = fakeServer({}, requests);
    refreshSessionMock
      .mockResolvedValueOnce(session('token-1'))
      .mockRejectedValueOnce(new axios.AxiosError('Network Error', 'ERR_NETWORK'))
      .mockResolvedValueOnce(session('token-2'));

    render(<MemoryRouter initialEntries={['/medicamentos']}><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Cargar manualmente' }));
    const name = await screen.findByLabelText(/^nombre del medicamento/i);
    fireEvent.change(name, { target: { value: 'Medicamento en borrador' } });

    await act(() => vi.advanceTimersByTimeAsync(EXPIRES_IN_SECONDS * 1000 - REFRESH_SKEW_MS));
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/^nombre del medicamento/i)).toHaveValue('Medicamento en borrador');
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(refreshSessionMock).toHaveBeenCalledTimes(3);
    expect(getAccessToken()).toBe('token-2');
    expect(screen.getByLabelText(/^nombre del medicamento/i)).toHaveValue('Medicamento en borrador');
  });

  it('recovers a request rejected with 401 by refreshing once', async () => {
    const requests: string[] = [];
    api.defaults.adapter = fakeServer({ '/medications': [401, 200] }, requests);
    refreshSessionMock
      .mockResolvedValueOnce(session('token-1'))
      .mockResolvedValueOnce(session('token-2'));

    render(<MemoryRouter initialEntries={['/medicamentos']}><App /></MemoryRouter>);

    expect(await screen.findByText('Todavía no registraste medicamentos')).toBeInTheDocument();
    // The page also reads /treatments (to know which medications are in use); only /medications fails.
    expect(requests.filter((request) => request.startsWith('GET /medications'))).toEqual(['GET /medications Bearer token-1', 'GET /medications Bearer token-2']);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
  });

  it('sends the person to login, keeping the destination, when the refresh is rejected', async () => {
    const requests: string[] = [];
    api.defaults.adapter = fakeServer({ '/medications': [401] }, requests);
    refreshSessionMock
      .mockResolvedValueOnce(session('token-1'))
      .mockRejectedValueOnce(httpError(401));
    loginUserMock.mockResolvedValueOnce(session('token-login'));

    render(<MemoryRouter initialEntries={['/medicamentos']}><App /></MemoryRouter>);

    expect(await screen.findByRole('heading', { level: 1, name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();

    fireEvent.change(screen.getByLabelText(/^correo electrónico/i), { target: { value: 'persona@example.invalid' } });
    fireEvent.change(screen.getByLabelText(/^contraseña/i), { target: { value: 'Synthetic#2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Medicamentos' })).toBeInTheDocument();
    await waitFor(() => expect(requests.filter((request) => request.startsWith('GET /medications')).at(-1)).toBe('GET /medications Bearer token-login'));
  });
});
