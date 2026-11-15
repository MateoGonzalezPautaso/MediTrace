import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { DeleteAccountSection } from '../src/features/privacy/DeleteAccountSection';

const getInfo = vi.hoisted(() => vi.fn());
const deleteAccount = vi.hoisted(() => vi.fn());
vi.mock('../src/services/userDataService', () => ({ getAccountDeletionInfo: getInfo }));
const INFO = { policy_version: '1.0', consequences: ['La eliminación es definitiva.', 'Cerramos todas tus sesiones.'] };

function renderSection(onExportFirst?: () => void) {
  return render(<AuthContext.Provider value={{ status: 'authenticated', user: null, login: vi.fn(), logout: vi.fn(), getValidAccessToken: vi.fn(), deleteAccount }}><DeleteAccountSection onExportFirst={onExportFirst} /></AuthContext.Provider>);
}

beforeEach(() => { getInfo.mockReset().mockResolvedValue(INFO); deleteAccount.mockReset().mockResolvedValue(undefined); });

async function open() {
  const user = userEvent.setup();
  const result = renderSection();
  await user.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
  await screen.findByText('Cerramos todas tus sesiones.');
  return { user, ...result };
}

describe('account deletion confirmation', () => {
  it('shows consequences first and cancels with Escape without sending', async () => {
    const { user, container } = await open();
    expect(screen.getByRole('heading', { name: 'Antes de eliminar tu cuenta' })).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');
    await user.keyboard('{Escape}');
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Eliminar mi cuenta' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    expect(await screen.findByLabelText(/Contraseña actual/)).toHaveValue('');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('requires the password and an explicit checkbox, preserving focus and descriptions', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    expect(screen.getByLabelText(/Contraseña actual/)).toHaveFocus();
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');
    await user.click(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    expect(screen.getByRole('checkbox')).toHaveFocus();
    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription(/Confirmá que entendés/);
    expect(deleteAccount).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    expect(deleteAccount).toHaveBeenCalledExactlyOnceWith({ password: 'Synthetic#2026', confirmed: true, policy_version: INFO.policy_version });
  });

  it('blocks deletion until consequences load and allows a failed load to be retried', async () => {
    getInfo.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup(); renderSection();
    await user.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    await screen.findByText('No pudimos cargar las consecuencias');
    expect(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Reintentar consecuencias' }));
    await screen.findByText('Cerramos todas tus sesiones.');
    expect(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' })).toBeEnabled();
  });

  it('does not claim success on a timeout and clears the submitted password', async () => {
    deleteAccount.mockRejectedValueOnce({ isAxiosError: true, code: 'ECONNABORTED' });
    const { user } = await open();
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    expect(await screen.findByText(/No asumas que se completó/)).toBeVisible();
    expect(screen.getByLabelText(/Contraseña actual/)).toHaveValue('');
    expect(screen.getByText('No pudimos confirmar la eliminación').parentElement?.parentElement).toHaveFocus();
  });

  it('maps password errors to the field and does not send twice while pending', async () => {
    let reject!: (value: unknown) => void;
    deleteAccount.mockReturnValue(new Promise((_, onReject) => { reject = onReject; }));
    const { user } = await open();
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');
    await user.click(screen.getByRole('checkbox'));
    await user.dblClick(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancelar eliminación' })).toBeDisabled();
    reject({ isAxiosError: true, response: { status: 422, data: { detail: [{ loc: ['body', 'password'], type: 'value_error', msg: 'La contraseña no es correcta.' }] } } });
    await waitFor(() => expect(screen.getByLabelText(/Contraseña actual/)).toHaveFocus());
    expect(screen.getByLabelText(/Contraseña actual/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Contraseña actual/)).toHaveAccessibleDescription(/La contraseña no es correcta/);
    // The message is said once, next to its field.
    expect(screen.queryByText('No pudimos confirmar la eliminación')).not.toBeInTheDocument();
  });

  it('requires reviewing changed consequences and confirming again', async () => {
    deleteAccount.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { detail: 'Las consecuencias cambiaron.' } } });
    const { user } = await open();
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');
    await user.click(screen.getByRole('checkbox'));
    getInfo.mockResolvedValue({ policy_version: '2', consequences: ['Consecuencias nuevas.'] });
    await user.click(screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' }));
    await screen.findByText('Consecuencias nuevas.');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByLabelText(/Contraseña actual/)).toHaveValue('');
  });

  it('offers to export first: closes the step, discards the password and does not delete', async () => {
    const onExportFirst = vi.fn();
    const user = userEvent.setup();
    renderSection(onExportFirst);
    await user.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    await screen.findByText('Cerramos todas tus sesiones.');
    await user.type(screen.getByLabelText(/Contraseña actual/), 'Synthetic#2026');

    await user.click(screen.getByRole('button', { name: 'Exportar mis datos primero' }));

    expect(onExportFirst).toHaveBeenCalledTimes(1);
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/Contraseña actual/)).not.toBeInTheDocument();
    // The focus is left to the export step, not returned to «Eliminar mi cuenta».
    expect(screen.getByRole('button', { name: 'Eliminar mi cuenta' })).not.toHaveFocus();
  });

  it('places Cancel before the destructive button', async () => {
    await open();
    const cancel = screen.getByRole('button', { name: 'Cancelar eliminación' });
    const destroy = screen.getByRole('button', { name: 'Eliminar definitivamente mi cuenta' });
    expect(cancel.compareDocumentPosition(destroy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
