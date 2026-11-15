import { StrictMode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SummarySharePanel } from '../src/features/summary/SummarySharePanel';
import { SharedSummaryPage } from '../src/features/summary/SharedSummaryPage';
import { SummaryShareAccesses } from '../src/features/summary/SummaryShareAccesses';
import { useSummaryShareAccesses } from '../src/hooks/useSummaryShareAccesses';
import * as service from '../src/services/summaryShareService';
import type { SharedSummary, SummaryShareLink, SummaryShareLinkAccesses } from '../src/types/summaryShare';

vi.mock('../src/services/summaryShareService', () => ({
  createSummaryShare: vi.fn(), emailSummaryShare: vi.fn(), openSharedSummary: vi.fn(), listSummaryShares: vi.fn(),
  revokeSummaryShare: vi.fn(),
}));

const TOKEN = 'a'.repeat(43);
const LINK: SummaryShareLink = {
  id: '33333333-3333-4333-8333-333333333333', url: `http://localhost/resumen-compartido#${TOKEN}`,
  created_at: '2026-11-13T15:00:00Z', expires_at: '2026-11-14T15:00:00Z', email_available: true,
};
const SHARED: SharedSummary = {
  version: 2, generated_at: '2026-11-13T14:00:00Z', today: '2026-11-13',
  timezone: 'America/Argentina/Buenos_Aires', personal_data: { full_name: 'Persona Sintética HU27' },
  current_medications: null, active_treatments: null, recent_treatments: null, dose_history: null,
  truncated_sections: [], expires_at: LINK.expires_at, accessed_at: LINK.created_at,
};

function failure(detail: string) {
  return { isAxiosError: true, response: { status: 502, data: { detail } } };
}

beforeEach(() => {
  vi.mocked(service.createSummaryShare).mockReset().mockResolvedValue(LINK);
  vi.mocked(service.emailSummaryShare).mockReset().mockResolvedValue(undefined);
  vi.mocked(service.openSharedSummary).mockReset().mockResolvedValue(SHARED);
  vi.mocked(service.listSummaryShares).mockReset().mockResolvedValue([]);
  vi.mocked(service.revokeSummaryShare).mockReset().mockResolvedValue({ id: LINKS[0].id, revoked_at: '2026-11-15T13:20:00Z' });
});

const READER = 'Persona Lectora Sintética';

function publicPage(strict = false) {
  const page = <MemoryRouter initialEntries={[`/resumen-compartido#${TOKEN}`]}><SharedSummaryPage /></MemoryRouter>;
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

async function identify(user: ReturnType<typeof userEvent.setup>, name = READER) {
  await user.type(screen.getByLabelText(/Tu nombre/), name);
  await user.click(screen.getByRole('button', { name: 'Ver resumen' }));
}

function owner() {
  return render(<MemoryRouter><SummarySharePanel summaryId="synthetic-summary" /></MemoryRouter>);
}

async function startSharing(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Crear enlace para compartir' }));
}

async function createLink(user: ReturnType<typeof userEvent.setup>) {
  await startSharing(user);
  await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
  return screen.findByRole('textbox', { name: 'Enlace para compartir' });
}

describe('HU27: sharing a generated version', () => {
  it('replaces each step with the next one, creates a 24 h link, copies it and emails it on request', async () => {
    const user = userEvent.setup();
    const { container } = owner();
    await startSharing(user);
    expect(screen.queryByRole('button', { name: 'Crear enlace para compartir' })).not.toBeInTheDocument();
    const day = screen.getByRole('radio', { name: '24 horas' });
    expect(day).toBeChecked();
    expect(day).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(service.createSummaryShare).toHaveBeenCalledWith('synthetic-summary', 24);
    const url = await screen.findByRole('textbox', { name: 'Enlace para compartir' });
    expect(url).toHaveValue(LINK.url);
    expect(url).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Enlace listo' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '24 horas' })).not.toBeInTheDocument();
    expect(service.emailSummaryShare).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(await navigator.clipboard.readText()).toBe(LINK.url);
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/O enviarlo por email/), 'synthetic@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace por email' }));
    expect(service.emailSummaryShare).toHaveBeenCalledWith(LINK, 'synthetic@example.com');
    expect(await screen.findByText('Correo enviado.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/O enviarlo por email/), '.otro');
    expect(screen.queryByText('Correo enviado.')).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('offers quick durations and validates a custom one before creating', async () => {
    const user = userEvent.setup(); owner();
    await startSharing(user);
    await user.click(screen.getByRole('radio', { name: /72 horas/ }));
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(service.createSummaryShare).toHaveBeenLastCalledWith('synthetic-summary', 72);
    await screen.findByRole('heading', { name: 'Enlace listo' });
    await user.click(screen.getByRole('button', { name: 'Crear otro enlace' }));
    expect(screen.getByRole('radio', { name: '24 horas' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Otra' }));
    const hours = screen.getByLabelText(/Duración del enlace/);
    expect(hours).toHaveFocus();
    await user.clear(hours); await user.type(hours, '73');
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(hours).toHaveFocus();
    expect(hours).toHaveAttribute('aria-invalid', 'true');
    expect(service.createSummaryShare).toHaveBeenCalledTimes(1);
    await user.clear(hours); await user.type(hours, '5');
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(service.createSummaryShare).toHaveBeenLastCalledWith('synthetic-summary', 5);
  });

  it('preserves the link on email failure and allows retry without another creation', async () => {
    const user = userEvent.setup(); owner();
    vi.mocked(service.emailSummaryShare).mockRejectedValueOnce(failure('Falla sintética de correo'));
    const url = await createLink(user);
    await user.type(screen.getByLabelText(/O enviarlo por email/), 'synthetic@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace por email' }));
    await screen.findByText(/Falla sintética de correo/);
    expect(url).toHaveValue(LINK.url);
    await user.click(screen.getByRole('button', { name: 'Enviar enlace por email' }));
    await screen.findByText('Correo enviado.');
    expect(service.createSummaryShare).toHaveBeenCalledTimes(1);
    expect(service.emailSummaryShare).toHaveBeenCalledTimes(2);
  });

  it('explains unavailable SMTP and returns focus to the start with Escape or «Listo»', async () => {
    vi.mocked(service.createSummaryShare).mockResolvedValue({ ...LINK, email_available: false });
    const user = userEvent.setup(); owner();
    await createLink(user);
    expect(screen.getByText(/El envío por email no está configurado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar enlace por email' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear enlace para compartir' })).toHaveFocus());
    await createLink(user);
    await user.click(screen.getByRole('button', { name: 'Listo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear enlace para compartir' })).toHaveFocus());
    await startSharing(user);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear enlace para compartir' })).toHaveFocus());
    expect(service.createSummaryShare).toHaveBeenCalledTimes(2);
  });

  it('focuses a recipient validation error from the server and retains the URL', async () => {
    vi.mocked(service.emailSummaryShare).mockRejectedValueOnce({ isAxiosError: true,
      response: { status: 422, data: { detail: [{ loc: ['body', 'recipient'], msg: 'Revisá este email.', type: 'value_error' }] } } });
    const user = userEvent.setup(); owner();
    const url = await createLink(user);
    const recipient = screen.getByLabelText(/O enviarlo por email/);
    await user.type(recipient, 'synthetic@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace por email' }));
    await waitFor(() => expect(recipient).toHaveFocus());
    expect(recipient).toHaveAttribute('aria-invalid', 'true');
    expect(url).toHaveValue(LINK.url);
  });

  it('offers consent recovery after a rejected creation', async () => {
    vi.mocked(service.createSummaryShare).mockRejectedValueOnce({ isAxiosError: true,
      response: { status: 403, data: { detail: 'Revisá las condiciones.', code: 'consent_required' } } });
    const user = userEvent.setup(); owner();
    await startSharing(user);
    await user.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(await screen.findByRole('link', { name: /Privacidad y consentimiento/ })).toHaveAttribute('href', '/privacidad');
    expect(screen.getByRole('button', { name: 'Crear enlace' })).toBeInTheDocument();
  });
});

describe('HU27 and HU29: public read-only view', () => {
  it('asks for a name first, then reads once without a session and shows only included content', async () => {
    const user = userEvent.setup();
    const { container } = publicPage(true);
    expect(screen.getByRole('heading', { name: 'Antes de ver el resumen' })).toBeInTheDocument();
    expect(screen.getByText(/va a ver tu nombre junto a la fecha y la hora/)).toBeInTheDocument();
    expect(service.openSharedSummary).not.toHaveBeenCalled();
    expect((await axe(container)).violations).toEqual([]);
    await identify(user, `  Persona   Lectora\tSintética `);
    expect(await screen.findByText('Persona Sintética HU27')).toBeInTheDocument();
    expect(service.openSharedSummary).toHaveBeenCalledTimes(1);
    expect(service.openSharedSummary).toHaveBeenCalledWith(TOKEN, READER);
    expect(screen.getByText(`Esta consulta quedó registrada a nombre de «${READER}».`)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Tu nombre/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar|Guardar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Medicamentos actuales' })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('does not open the summary without a name and focuses the field', async () => {
    const user = userEvent.setup(); publicPage();
    await user.click(screen.getByRole('button', { name: 'Ver resumen' }));
    const field = screen.getByLabelText(/Tu nombre/);
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Escribí tu nombre para ver el resumen.')).toBeInTheDocument();
    await user.type(field, ' ');
    await user.click(screen.getByRole('button', { name: 'Ver resumen' }));
    expect(service.openSharedSummary).not.toHaveBeenCalled();
    await user.type(field, 'Ana');
    expect(screen.queryByText('Escribí tu nombre para ver el resumen.')).not.toBeInTheDocument();
  });

  it('asks again for the name when the server rejects it', async () => {
    vi.mocked(service.openSharedSummary).mockRejectedValueOnce({ isAxiosError: true,
      response: { status: 422, data: { detail: [{ loc: ['body', 'viewer_name'], msg: 'El nombre tiene caracteres que no se pueden usar.', type: 'value_error' }] } } });
    const user = userEvent.setup(); publicPage();
    await identify(user);
    const field = await screen.findByLabelText(/Tu nombre/);
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.getByText('El nombre tiene caracteres que no se pueden usar.')).toBeInTheDocument();
    await user.clear(field);
    await identify(user, 'Ana Ruiz');
    expect(await screen.findByText('Persona Sintética HU27')).toBeInTheDocument();
    expect(service.openSharedSummary).toHaveBeenLastCalledWith(TOKEN, 'Ana Ruiz');
  });

  it('does not ask a name nor request missing or malformed tokens', async () => {
    render(<MemoryRouter initialEntries={['/resumen-compartido']}><SharedSummaryPage /></MemoryRouter>);
    expect(screen.getByText(/Este enlace no está disponible o ya venció/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Tu nombre/)).not.toBeInTheDocument();
    expect(service.openSharedSummary).not.toHaveBeenCalled();
  });

  it('shows an accessible error and retries a failed read with the same name', async () => {
    vi.mocked(service.openSharedSummary).mockRejectedValueOnce(failure('Falla sintética de red'));
    const user = userEvent.setup(); publicPage();
    await identify(user);
    await screen.findByText(/Falla sintética de red/);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Persona Sintética HU27')).toBeInTheDocument();
    expect(service.openSharedSummary).toHaveBeenNthCalledWith(2, TOKEN, READER);
  });

  it('removes displayed health content at expiration', async () => {
    vi.mocked(service.openSharedSummary).mockResolvedValue({ ...SHARED, expires_at: '2026-11-13T15:00:01Z' });
    const user = userEvent.setup(); publicPage();
    await identify(user);
    await screen.findByText('Persona Sintética HU27');
    // A short real deadline exercises the actual timer without faking axe or async rendering.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1050)); });
    await waitFor(() => expect(screen.queryByText('Persona Sintética HU27')).not.toBeInTheDocument());
    expect(screen.getByText(/Este enlace no está disponible o ya venció/)).toBeInTheDocument();
  });
});

const LINKS: SummaryShareLinkAccesses[] = [
  { id: '44444444-4444-4444-8444-444444444444', created_at: '2026-11-13T12:00:00Z', expires_at: '2026-11-16T12:00:00Z',
    revoked_at: null, status: 'active', status_label: 'Vigente', access_count: 2, accesses: [
      { accessed_at: '2026-11-14T11:30:00Z', viewer_name: 'Dra. Ana Ruiz Sintética' },
      { accessed_at: '2026-11-13T13:45:00Z', viewer_name: null },
    ] },
  { id: '55555555-5555-4555-8555-555555555555', created_at: '2026-11-05T14:02:00Z', expires_at: '2026-11-06T14:02:00Z',
    revoked_at: null, status: 'expired', status_label: 'Vencido', access_count: 0, accesses: [] },
];

function Accesses({ id = 'synthetic-summary' }: { id?: string }) {
  return <SummaryShareAccesses accesses={useSummaryShareAccesses(id)} />;
}

describe('HU29: accesses to the shared links of a version', () => {
  it('shows each link with a status label, its latest access and the full list on demand', async () => {
    vi.mocked(service.listSummaryShares).mockResolvedValue(LINKS);
    const user = userEvent.setup();
    const { container } = render(<Accesses />);
    expect(await screen.findByText('2 enlaces, 2 accesos en total.')).toBeInTheDocument();
    expect(service.listSummaryShares).toHaveBeenCalledWith('synthetic-summary');
    const first = screen.getByRole('heading', { name: 'Enlace 2' }).closest('li') as HTMLElement;
    expect(within(first).getByText('Vigente')).toBeInTheDocument();
    expect(within(first).getByText('Último acceso')).toBeInTheDocument();
    const latest = within(first).getByText('Último acceso').closest('p') as HTMLElement;
    expect(latest).toHaveTextContent('Dra. Ana Ruiz Sintética');
    expect(within(latest).getByText((_, node) => node?.tagName === 'TIME')).toHaveAttribute('dateTime', '2026-11-14T11:30:00Z');
    await user.click(within(first).getByText('Ver los 2 accesos'));
    const accesses = within(first).getByRole('list', { name: /Accesos al enlace 2/ });
    const items = within(accesses).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Dra. Ana Ruiz Sintética');
    expect(items[1]).toHaveTextContent('Sin nombre registrado');
    const second = screen.getByRole('heading', { name: 'Enlace 1' }).closest('li') as HTMLElement;
    expect(within(second).getByText('Vencido')).toBeInTheDocument();
    expect(within(second).getByText(/Venció el/)).toBeInTheDocument();
    expect(within(second).getByText('Nadie abrió este enlace antes de que venciera.')).toBeInTheDocument();
    expect(within(second).queryByText(/Ver los/)).not.toBeInTheDocument();
    expect(screen.getByText(/Este registro no se puede modificar ni borrar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Borrar|Eliminar|Editar/ })).not.toBeInTheDocument();
    expect(container.textContent).not.toContain(TOKEN);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('explains when the version has no links yet', async () => {
    render(<Accesses />);
    expect(await screen.findByText('Todavía no creaste enlaces para esta versión.')).toBeInTheDocument();
  });

  it('shows a focused error and refreshes on demand', async () => {
    vi.mocked(service.listSummaryShares).mockRejectedValueOnce(failure('Falla sintética de accesos')).mockResolvedValue(LINKS);
    const user = userEvent.setup(); render(<Accesses />);
    expect(await screen.findByText(/Falla sintética de accesos/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(await screen.findByText('2 enlaces, 2 accesos en total.')).toBeInTheDocument();
    expect(screen.queryByText(/Falla sintética de accesos/)).not.toBeInTheDocument();
  });

  it('notifies the version page after creating a link, so its accesses refresh', async () => {
    const onLinkCreated = vi.fn();
    const user = userEvent.setup();
    render(<MemoryRouter><SummarySharePanel summaryId="synthetic-summary" onLinkCreated={onLinkCreated} /></MemoryRouter>);
    await createLink(user);
    expect(onLinkCreated).toHaveBeenCalledTimes(1);
  });
});

describe('HU28: revoking a shared link', () => {
  function linkItem(number: number): HTMLElement {
    return screen.getByRole('heading', { name: `Enlace ${number}` }).closest('li') as HTMLElement;
  }

  it('revokes an active link after confirming, keeps its accesses and moves the focus to it', async () => {
    vi.mocked(service.listSummaryShares).mockResolvedValue(LINKS);
    const user = userEvent.setup();
    const { container } = render(<Accesses />);
    await screen.findByText('2 enlaces, 2 accesos en total.');
    expect(within(linkItem(1)).queryByRole('button', { name: /Revocar/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revocar enlace 2' }));
    const confirmation = screen.getByRole('group', { name: 'Confirmar la revocación del enlace 2' });
    expect(within(confirmation).getByRole('button', { name: 'No, mantenerlo' })).toHaveFocus();
    expect(confirmation).toHaveTextContent('Los accesos que ya hubo siguen en este registro.');
    expect((await axe(container)).violations).toEqual([]);
    await user.click(within(confirmation).getByRole('button', { name: 'Sí, revocar enlace' }));

    expect(service.revokeSummaryShare).toHaveBeenCalledWith(LINKS[0].id);
    const revoked = linkItem(2);
    await waitFor(() => expect(within(revoked).getByText('Revocado')).toBeInTheDocument());
    expect(within(revoked).getByText(/Revocado el/)).toBeInTheDocument();
    expect(within(revoked).queryByText(/Vence el/)).not.toBeInTheDocument();
    expect(within(revoked).queryByRole('button', { name: /Revocar/ })).not.toBeInTheDocument();
    expect(within(revoked).getByText('Último acceso').closest('p')).toHaveTextContent('Dra. Ana Ruiz Sintética');
    expect(screen.getByRole('heading', { name: 'Enlace 2' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Revocaste el enlace 2: ya no da acceso al resumen.');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('closes the confirmation with Escape or «No, mantenerlo» and returns the focus to the button', async () => {
    vi.mocked(service.listSummaryShares).mockResolvedValue(LINKS);
    const user = userEvent.setup();
    render(<Accesses />);
    const revoke = await screen.findByRole('button', { name: 'Revocar enlace 2' });

    await user.click(revoke);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: /Confirmar la revocación/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revocar enlace 2' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Revocar enlace 2' }));
    await user.click(screen.getByRole('button', { name: 'No, mantenerlo' }));
    expect(screen.getByRole('button', { name: 'Revocar enlace 2' })).toHaveFocus();
    expect(service.revokeSummaryShare).not.toHaveBeenCalled();
  });

  it('shows a focused error when the revocation fails and keeps the link active', async () => {
    vi.mocked(service.listSummaryShares).mockResolvedValue(LINKS);
    vi.mocked(service.revokeSummaryShare).mockRejectedValueOnce({ isAxiosError: true,
      response: { status: 409, data: { detail: 'El enlace ya venció: ya no da acceso al resumen.' } } });
    const user = userEvent.setup();
    render(<Accesses />);

    await user.click(await screen.findByRole('button', { name: 'Revocar enlace 2' }));
    await user.click(screen.getByRole('button', { name: 'Sí, revocar enlace' }));

    const item = linkItem(2);
    expect(await within(item).findByText('El enlace ya venció: ya no da acceso al resumen.')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveTextContent('No pudimos revocar el enlace'));
    expect(within(item).getByText('Vigente')).toBeInTheDocument();
    expect(within(item).getByRole('button', { name: 'Revocar enlace 2' })).toBeInTheDocument();
  });

  it('shows a link revoked before with its date, without actions', async () => {
    vi.mocked(service.listSummaryShares).mockResolvedValue([
      { ...LINKS[0], access_count: 0, accesses: [], revoked_at: '2026-11-14T09:00:00Z', status: 'revoked', status_label: 'Revocado' },
    ]);
    render(<Accesses />);

    const item = (await screen.findByRole('heading', { name: 'Enlace 1' })).closest('li') as HTMLElement;
    expect(within(item).getByText('Revocado')).toBeInTheDocument();
    expect(within(item).getByText((_, node) => node?.tagName === 'TIME' && node.getAttribute('dateTime') === '2026-11-14T09:00:00Z')).toBeInTheDocument();
    expect(within(item).getByText('Nadie abrió este enlace antes de que lo revocaras.')).toBeInTheDocument();
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
  });
});
