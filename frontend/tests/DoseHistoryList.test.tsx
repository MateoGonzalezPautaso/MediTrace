import { render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it } from 'vitest';

import { DoseHistoryList } from '../src/features/doses/DoseHistoryList';
import type { Dose } from '../src/types/dose';
import { historyPage } from './fixtures/doseHistory';

const ZONE = 'America/Argentina/Buenos_Aires';
const base = historyPage({ start_date: '2026-10-15', end_date: '2026-10-21' }).doses[0];
function dose(id: number, scheduled_at: string, changes: Partial<Dose> = {}): Dose {
  return { ...base, id, scheduled_at, medication: { ...base.medication, name: `Medicamento sintético ${id}` }, ...changes };
}

describe('Dose history timeline', () => {
  it('shares a point for the same local date and time, including equivalent timestamp offsets', () => {
    render(<DoseHistoryList timeZone={ZONE} doses={[
      dose(1, '2026-10-21T23:00:00Z'),
      dose(2, '2026-10-21T20:00:00-03:00'),
      dose(3, '2026-10-21T22:00:00Z'),
    ]} />);
    const moments = screen.getByRole('list', { name: 'Horarios del miércoles, 21 de octubre de 2026' });
    expect(within(moments).getAllByRole('heading', { level: 4 })).toHaveLength(2);
    expect(screen.getByRole('heading', { name: '20:00 2 tomas programadas' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Tomas de las 20:00' })).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: '19:00 1 toma programada' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('keeps identical times on different local dates in separate day sections', () => {
    render(<DoseHistoryList timeZone={ZONE} doses={[
      dose(1, '2026-10-22T01:00:00Z'),
      dose(2, '2026-10-21T01:00:00Z'),
    ]} />);
    const newer = screen.getByRole('region', { name: 'miércoles, 21 de octubre de 2026' });
    const older = screen.getByRole('region', { name: 'martes, 20 de octubre de 2026' });
    expect(within(newer).getByRole('heading', { level: 4 })).toHaveTextContent('22:00');
    expect(within(older).getByRole('heading', { level: 4 })).toHaveTextContent('22:00');
    expect(within(newer).getByRole('article')).toHaveAccessibleName('Medicamento sintético 1');
    expect(within(older).getByRole('article')).toHaveAccessibleName('Medicamento sintético 2');
  });

  it('extends an existing point when more same-time doses arrive', () => {
    const first = dose(1, '2026-10-21T23:00:00Z');
    const second = dose(2, '2026-10-21T23:00:00Z');
    const { rerender } = render(<DoseHistoryList timeZone={ZONE} doses={[first]} />);
    rerender(<DoseHistoryList timeZone={ZONE} doses={[first, second]} />);
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('2 tomas programadas');
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('groups a manual intake with its scheduled minute while keeping its source explicit', () => {
    render(<DoseHistoryList timeZone={ZONE} doses={[
      dose(1, '2026-10-21T23:00:00Z'),
      dose(2, '2026-10-21T23:00:00Z', { scheduled_at: null, occurred_at: '2026-10-21T20:00:00-03:00' }),
    ]} />);
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('20:00 2 tomas');
    expect(screen.getByRole('heading', { level: 4 })).not.toHaveTextContent('programadas');
    expect(screen.getByRole('article', { name: 'Medicamento sintético 2' })).toHaveTextContent('Según necesidad · Sin horario programado');
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('groups by the account zone and scheduled minute across a daylight-saving fold', () => {
    render(<DoseHistoryList timeZone="Europe/Madrid" doses={[
      dose(1, '2026-10-25T01:30:00Z'),
      dose(2, '2026-10-25T00:30:00Z'),
    ]} />);
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('02:30');
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('keeps all four independent statuses, full details and chronological reading order accessible', async () => {
    const { container } = render(<main><h1>Historial de prueba</h1><h2>Detalle</h2><DoseHistoryList timeZone={ZONE} doses={[
      dose(1, '2026-10-21T23:00:00Z', { status: 'skipped', skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Motivo sintético '.repeat(12), registered_at: '2026-10-22T00:10:00Z' }),
      dose(2, '2026-10-21T23:00:00Z', { status: 'not_registered', registered_at: null }),
      dose(3, '2026-10-21T22:00:00Z', { status: 'postponed', remind_at: '2026-10-22T04:00:00Z' }),
      dose(4, '2026-10-21T21:00:00Z'),
    ]} /></main>);
    expect(screen.getAllByRole('heading', { level: 4 }).map(item => item.textContent)).toEqual(['20:00 2 tomas programadas', '19:00 1 toma programada', '18:00 1 toma programada']);
    for (const label of ['Omitida','No registrada','Pospuesta','Realizada']) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText('Motivo: Otro.')).toBeInTheDocument();
    expect(screen.getByText('21/10/2026, 21:10')).toBeInTheDocument();
    expect(screen.getByText('22/10/2026, 01:00')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });
});
