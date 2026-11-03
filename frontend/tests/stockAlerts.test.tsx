import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { describe, expect, it, vi } from 'vitest';

import { StockAlerts } from '../src/features/medications/StockAlerts';
import type { StockAlert } from '../src/types/stockAlert';
import { describeDoses, describeThreshold } from '../src/utils/medication';
import { validateMedicationForm } from '../src/hooks/useMedicationForm';

function alert(overrides: Partial<StockAlert> = {}): StockAlert {
  return {
    id: 1,
    medication_id: 7,
    medication_name: 'Ibuprofeno Demo',
    presentation: 'Comprimidos 400 mg',
    remaining_doses: 3,
    threshold_doses: 5,
    created_at: '2026-11-03T12:00:00Z',
    ...overrides,
  };
}

function renderAlerts(alerts: StockAlert[], loadError: string | null = null) {
  const onRetry = vi.fn();
  const onView = vi.fn();
  const view = render(<StockAlerts alerts={alerts} loadError={loadError} onRetry={onRetry} onView={onView} />);
  return { ...view, onRetry, onView };
}

describe('StockAlerts', () => {
  it('renders nothing when there are no alerts', () => {
    const { container } = renderAlerts([]);

    expect(container).toBeEmptyDOMElement();
  });

  it('names the medication, the doses left and the threshold', () => {
    renderAlerts([alert()]);

    expect(screen.getByText('Se te está acabando Ibuprofeno Demo')).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Avisos de stock bajo' });
    expect(region).toHaveTextContent('Comprimidos 400 mg');
    expect(region).toHaveTextContent('te alcanza para 3 tomas');
    expect(region).toHaveTextContent('Tu umbral de aviso es de 5 tomas');
  });

  it('says it buys nothing and offers no purchase action', () => {
    renderAlerts([alert()]);

    expect(screen.getByText(/no compra nada ni cambia tu stock/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /comprar|pedir|ordenar/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('uses the singular and the zero wording', () => {
    renderAlerts([
      alert({ id: 1, medication_name: 'Uno', remaining_doses: 1, threshold_doses: 1 }),
      alert({ id: 2, medication_id: 8, medication_name: 'Cero', remaining_doses: 0 }),
    ]);

    expect(screen.getByRole('region')).toHaveTextContent('te alcanza para 1 toma.');
    expect(screen.getByRole('region')).toHaveTextContent('Tu umbral de aviso es de 1 toma.');
    expect(screen.getByRole('region')).toHaveTextContent('no te alcanza para ninguna toma');
  });

  it('shows one alert per medication', () => {
    renderAlerts([
      alert({ id: 1, medication_name: 'Primero' }),
      alert({ id: 2, medication_id: 8, medication_name: 'Segundo' }),
    ]);

    expect(screen.getByText('Se te está acabando Primero')).toBeInTheDocument();
    expect(screen.getByText('Se te está acabando Segundo')).toBeInTheDocument();
  });

  it('takes the person to the medication', async () => {
    const { onView } = renderAlerts([alert()]);

    await userEvent.click(screen.getByRole('button', { name: 'Ver Ibuprofeno Demo en mi lista' }));

    expect(onView).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('reports a load failure and lets the person retry', async () => {
    const { onRetry } = renderAlerts([], 'No hay conexión.');

    expect(screen.getByText('No pudimos revisar tus avisos de stock')).toBeInTheDocument();
    expect(screen.getByText('No hay conexión.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('has no axe violations', async () => {
    const { container } = renderAlerts([alert()]);

    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('threshold wording', () => {
  it('describes the threshold with text', () => {
    expect(describeThreshold(null)).toBe('Sin aviso configurado');
    expect(describeThreshold(1)).toBe('Avisarme con 1 toma o menos');
    expect(describeThreshold(5)).toBe('Avisarme con 5 tomas o menos');
  });

  it('describes the doses the stock covers', () => {
    expect(describeDoses(0)).toBe('no te alcanza para ninguna toma');
    expect(describeDoses(1)).toBe('te alcanza para 1 toma');
    expect(describeDoses(4)).toBe('te alcanza para 4 tomas');
  });
});

describe('validateMedicationForm: low-stock threshold', () => {
  const base = { name: 'Sintetizol', presentation: 'Comprimidos 500 mg', stock_quantity: '' };
  const MESSAGE = 'Ingresá un número entero de tomas entre 1 y 365.';

  it('is optional', () => {
    expect(validateMedicationForm({ ...base, low_stock_threshold: '' })).toEqual({});
    expect(validateMedicationForm({ ...base, low_stock_threshold: '  ' })).toEqual({});
  });

  it.each(['1', '5', '365'])('accepts %s', (value) => {
    expect(validateMedicationForm({ ...base, low_stock_threshold: value })).toEqual({});
  });

  it.each(['0', '366', '-1', '2.5', '1,5', 'abc', '1e2'])('rejects %s', (value) => {
    expect(validateMedicationForm({ ...base, low_stock_threshold: value })).toEqual({
      low_stock_threshold: MESSAGE,
    });
  });
});