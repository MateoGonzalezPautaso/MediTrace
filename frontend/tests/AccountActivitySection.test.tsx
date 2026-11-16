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

function previewRows() {
  return within(screen.getByRole('list', { name: 'Actividad más reciente de tu cuenta' })).getAllByRole('listitem');
}

function dialogRows() {
  const dialog = screen.getByRole('dialog', { name: 'Actividad de tu cuenta' });
  return within(dialog).getAllByRole('listitem');
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Ver toda la actividad' }));
  return screen.getByRole('dialog', { name: 'Actividad de tu cuenta' });
}

beforeEach(() => {
  getAccountActivity.mockReset();
});

describe('AccountActivitySection', () => {
  it('shows only the five latest events in the card, so the page does not grow', async () => {
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    const { container } = renderSection();

    expect(screen.getByText('Cargando tu actividad…')).toBeInTheDocument();
    expect(await screen.findByText('Acción sintética 1')).toBeInTheDocument();
    expect(getAccountActivity).toHaveBeenCalledExactlyOnceWith({ limit: 11, offset: 0 });
    expect(previewRows()).toHaveLength(5);
    expect(previewRows()[0]).toHaveTextContent('Acción sintética 1');
    expect(within(previewRows()[0]).getByText((_, element) => element?.tagName === 'TIME')).toHaveAttribute('dateTime', '2026-10-06T10:58:00Z');
    expect(screen.queryByText('Acción sintética 6')).not.toBeInTheDocument();
    // Resource ids mean nothing to the person: they are not shown.
    expect(screen.queryByText(/dose/)).not.toBeInTheDocument();
    expect(screen.getByText('Mostramos los 5 eventos más recientes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver toda la actividad' })).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('button', { name: 'Ver más actividad' })).not.toBeInTheDocument();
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
    expect(previewRows().map((row) => row.dataset.outcome)).toEqual(['failure', 'failure', 'failure', 'success']);
    expect(within(previewRows()[3]).queryByText(/No se completó/)).not.toBeInTheDocument();
    // Everything fits in the card: there is nothing else to open.
    expect(screen.queryByRole('button', { name: 'Ver toda la actividad' })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('offers the whole activity when the first page already has more than five events', async () => {
    getAccountActivity.mockResolvedValueOnce(events(1, 6));
    renderSection();

    expect(await screen.findByRole('button', { name: 'Ver toda la actividad' })).toBeInTheDocument();
    expect(previewRows()).toHaveLength(5);
  });

  it('opens the whole activity over the page, with its list focused and a way to close it', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    const { container } = renderSection();
    const dialog = await openDialog(user);

    expect(dialog).toHaveAttribute('open');
    expect(dialogRows()).toHaveLength(10);
    expect(within(dialog).getByRole('region', { name: 'Toda la actividad de tu cuenta (desplazable)' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    expect(within(dialog).getByRole('button', { name: 'Ver más actividad' })).toBeEnabled();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar la actividad de tu cuenta' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver toda la actividad' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes with Escape and keeps the Tab key inside the dialog', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    renderSection();
    const dialog = await openDialog(user);
    const close = within(dialog).getByRole('button', { name: 'Cerrar la actividad de tu cuenta' });
    const more = within(dialog).getByRole('button', { name: 'Ver más actividad' });

    more.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(more).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver toda la actividad' })).toHaveFocus();
  });

  it('extends the list inside the dialog, without repeating events, and focuses the first new one', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    renderSection();
    const dialog = await openDialog(user);

    let finish: (page: AccountActivityEvent[]) => void = () => undefined;
    getAccountActivity.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await user.click(within(dialog).getByRole('button', { name: 'Ver más actividad' }));
    expect(getAccountActivity).toHaveBeenLastCalledWith({ limit: 11, offset: 10 });
    expect(within(dialog).getByRole('button', { name: 'Cargando más…' })).toBeDisabled();

    // A new event pushed the list forward: number 10 arrives again.
    finish(events(10, 12));
    await waitFor(() => expect(dialogRows()).toHaveLength(12));
    expect(dialogRows().map((row) => row.querySelector('p')?.textContent)).toEqual(
      Array.from({ length: 12 }, (_, position) => `Acción sintética ${position + 1}`),
    );
    expect(dialogRows()[10]).toHaveFocus();
    expect(within(dialog).queryByRole('button', { name: /Ver más actividad|Cargando más/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText('No hay actividad más antigua.')).toBeInTheDocument();
    // The card keeps its five events.
    expect(previewRows()).toHaveLength(5);
  });

  it('keeps the loaded events when the next page fails, and retries the same page', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockResolvedValueOnce(events(1, 11));
    renderSection();
    const dialog = await openDialog(user);

    getAccountActivity.mockRejectedValueOnce(new Error('Falla sintética'));
    await user.click(within(dialog).getByRole('button', { name: 'Ver más actividad' }));
    const alert = await within(dialog).findByText('No pudimos cargar más actividad');
    expect(alert.closest('[tabindex="-1"]')).toHaveFocus();
    expect(within(dialog).getByText('La actividad que ya cargaste sigue disponible.')).toBeInTheDocument();
    expect(dialogRows()).toHaveLength(10);

    getAccountActivity.mockResolvedValueOnce(events(11, 13));
    await user.click(within(dialog).getByRole('button', { name: 'Reintentar carga' }));
    await waitFor(() => expect(dialogRows()).toHaveLength(13));
    expect(getAccountActivity).toHaveBeenLastCalledWith({ limit: 11, offset: 10 });
    expect(dialogRows()[10]).toHaveFocus();
    expect(within(dialog).queryByText('No pudimos cargar más actividad')).not.toBeInTheDocument();
  });

  it('offers a retry when the activity cannot be read, and focuses the section afterwards', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockRejectedValueOnce(new Error('Falla sintética'));
    renderSection();

    expect(await screen.findByText('No pudimos cargar tu actividad')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver toda la actividad' })).not.toBeInTheDocument();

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
