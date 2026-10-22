import { render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it } from 'vitest';

import { DoseHistorySummary } from '../src/features/doses/DoseHistorySummary';

describe('History summary chart', () => {
  it('exposes exact counts and the total without relying on bar colors or the visual axis', async () => {
    const { container } = render(<main><h1>Historial de prueba</h1><DoseHistorySummary summary={{
      total: 242, counts: { taken: 180, skipped: 20, postponed: 2, not_registered: 40 },
    }} /></main>);
    const summary = screen.getByRole('region', { name: 'Resumen del período' });
    expect(within(summary).getByText('242')).toBeInTheDocument();
    expect(within(summary).getAllByRole('term').map(item => item.textContent)).toEqual(['Realizadas', 'Omitidas', 'Pospuestas', 'No registradas']);
    expect(within(summary).getAllByRole('definition').map(item => item.textContent)).toEqual(['180', '20', '2', '40']);
    expect(within(summary).getByText('Cantidad de tomas por estado')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('formats large counts exactly and updates a period with a single saved dose', () => {
    const { rerender } = render(<DoseHistorySummary summary={{
      total: 10001, counts: { taken: 10000, skipped: 0, postponed: 1, not_registered: 0 },
    }} />);
    expect(screen.getByText('10.001')).toBeInTheDocument();
    expect(screen.getAllByRole('definition').map(item => item.textContent)).toEqual(['10.000', '0', '1', '0']);
    rerender(<DoseHistorySummary summary={{ total: 1, counts: { taken: 0, skipped: 0, postponed: 0, not_registered: 1 } }} />);
    expect(screen.getByText('toma guardada')).toBeInTheDocument();
    expect(screen.getAllByRole('definition').map(item => item.textContent)).toEqual(['0', '0', '0', '1']);
  });
});
