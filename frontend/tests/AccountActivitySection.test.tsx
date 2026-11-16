import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountActivitySection } from '../src/features/privacy/AccountActivitySection';
import type { AccountActivityEvent } from '../src/types/activity';

const getAccountActivity = vi.hoisted(() => vi.fn());
vi.mock('../src/services/activityService', () => ({ getAccountActivity }));

/** Synthetic events, newest first: number 1 is the most recent. */
function event(index: number, overrides: Partial<AccountActivityEvent> = {}): AccountActivityEvent {
  const minute = String(59 - index).padStart(2, '0');
  return {
    id: `evento-${index}`,
    action: 'dose_taken',
    action_label: `Acción sintética ${index}`,
    outcome: 'success',
    reason: null,
    resource_type: 'dose',
    resource_id: String(index),
    created_at: `2026-10-06T10:${minute}:00Z`,
    ...overrides,
  };
}

function events(from: number, to: number): AccountActivityEvent[] {
  return Array.from({ length: to - from + 1 }, (_, position) => event(from + position));
}

function renderSection() {
  return render(<AccountActivitySection />);
}

function rows() {
  return within(screen.getByRole('list', { name: /Actividad de tu cuenta/ })).getAllByRole('listitem');
}

beforeEach(() => {
  getAccountActivity.mockReset();
});

describe('AccountActivitySection', () => {
  it('shows the latest ten events and asks for one more to know if there is another page', async () => {
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    const { container } = renderSection();

    expect(screen.getByText('Cargando tu actividad…')).toBeInTheDocument();
    expect(await screen.findByText('Acción sintética 1')).toBeInTheDocument();
    expect(getAccountActivity).toHaveBeenCalledExactlyOnceWith({ limit: 11, offset: 0 });
    expect(rows()).toHaveLength(10);
    expect(screen.queryByText('Acción sintética 11')).not.toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Acción sintética 1');
    expect(within(rows()[0]).getByText((_, element) => element?.tagName === 'TIME')).toHaveAttribute('dateTime', '2026-10-06T10:58:00Z');
    // Resource ids mean nothing to the person: they are not shown.
    expect(screen.queryByText(/dose/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver más actividad' })).toBeEnabled();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('says a failed event in words, with the reason the backend recorded', async () => {
    getAccountActivity.mockResolvedValueOnce([
      event(1, { action: 'login', action_label: 'Inicio de sesión', outcome: 'failure', reason: 'invalid_credentials', resource_type: null, resource_id: null }),
      event(2, { action: 'session_reuse_detected', action_label: 'Sesión cerrada por un uso sospechoso', outcome: 'failure', reason: 'refresh_token_reused' }),
      event(3, { action: 'login', action_label: 'Inicio de sesión', outcome: 'failure', reason: 'unknown_code' }),
      event(4, { action: 'login', action_label: 'Inicio de sesión' }),
    ]);
    const { container } = renderSection();

    await screen.findByText('No se completó: la contraseña era incorrecta.');
    expect(screen.getByText('Por seguridad, cerramos esa sesión.')).toBeInTheDocument();
    expect(screen.getByText('No se completó.')).toBeInTheDocument();
    expect(rows().map((row) => row.dataset.outcome)).toEqual(['failure', 'failure', 'failure', 'success']);
    expect(within(rows()[3]).queryByText(/No se completó/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver más actividad' })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('extends the same list, without repeating events, and focuses the first new one', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    renderSection();
    await screen.findByText('Acción sintética 1');

    let finish: (page: AccountActivityEvent[]) => void = () => undefined;
    getAccountActivity.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await user.click(screen.getByRole('button', { name: 'Ver más actividad' }));
    expect(getAccountActivity).toHaveBeenLastCalledWith({ limit: 11, offset: 10 });
    expect(screen.getByRole('button', { name: 'Cargando más…' })).toBeDisabled();
    expect(rows()).toHaveLength(10);

    // A new event pushed the list forward: number 10 arrives again.
    finish(events(10, 12));
    await waitFor(() => expect(rows()).toHaveLength(12));
    expect(rows().map((row) => row.querySelector('p')?.textContent)).toEqual(
      Array.from({ length: 12 }, (_, position) => `Acción sintética ${position + 1}`),
    );
    expect(rows()[10]).toHaveFocus();
    expect(screen.queryByRole('button', { name: /Ver más actividad|Cargando más/ })).not.toBeInTheDocument();
  });

  it('keeps the loaded events when the next page fails, and retries the same page', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    renderSection();
    await screen.findByText('Acción sintética 1');

    getAccountActivity.mockRejectedValueOnce(new Error('Falla sintética'));
    await user.click(screen.getByRole('button', { name: 'Ver más actividad' }));
    const alert = await screen.findByText('No pudimos cargar más actividad');
    expect(alert.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.getByText('La actividad que ya cargaste sigue disponible.')).toBeInTheDocument();
    expect(rows()).toHaveLength(10);

    getAccountActivity.mockResolvedValueOnce(events(11, 13));
    await user.click(screen.getByRole('button', { name: 'Reintentar carga' }));
    await waitFor(() => expect(rows()).toHaveLength(13));
    expect(getAccountActivity).toHaveBeenLastCalledWith({ limit: 11, offset: 10 });
    expect(rows()[10]).toHaveFocus();
    expect(screen.queryByText('No pudimos cargar más actividad')).not.toBeInTheDocument();
  });

  it('offers a retry when the activity cannot be read, and focuses the section afterwards', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockRejectedValueOnce(new Error('Falla sintética'));
    renderSection();

    expect(await screen.findByText('No pudimos cargar tu actividad')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();

    getAccountActivity.mockResolvedValueOnce(events(1, 2));
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Acción sintética 1');
    expect(screen.getByRole('heading', { level: 3, name: 'Actividad de tu cuenta' })).toHaveFocus();
    expect(screen.queryByText('No pudimos cargar tu actividad')).not.toBeInTheDocument();
  });

  it('distinguishes an empty activity from a failed read', async () => {
    getAccountActivity.mockResolvedValueOnce([]);
    renderSection();

    expect(await screen.findByText('Todavía no hay actividad registrada.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
