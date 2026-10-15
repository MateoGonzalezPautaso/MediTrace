import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReadingPreferences } from '../src/features/privacy/ReadingPreferences';
import { applyReadingPreferences, readReadingPreferences, READING_STORAGE_KEY } from '../src/utils/readingPreferences';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.style.fontSize = '';
  delete document.documentElement.dataset.highContrast;
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.documentElement.style.fontSize = '';
  delete document.documentElement.dataset.highContrast;
});

describe('reading preferences', () => {
  it('applies only on save and restores the saved browser settings', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ReadingPreferences />);
    await user.selectOptions(screen.getByLabelText('Tamaño de texto'), '200');
    await user.click(screen.getByLabelText('Contraste reforzado'));
    expect(document.documentElement.style.fontSize).toBe('');
    expect(window.localStorage.getItem(READING_STORAGE_KEY)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Guardar preferencias' }));
    expect(document.documentElement.style.fontSize).toBe('200%');
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(screen.getByRole('status')).toHaveTextContent('guardadas en este navegador');
    unmount();
    document.documentElement.style.fontSize = '';
    delete document.documentElement.dataset.highContrast;
    const saved = readReadingPreferences();
    expect(saved).toEqual({ textSize: '200', highContrast: true });
    applyReadingPreferences(saved);
    render(<ReadingPreferences />);
    expect(screen.getByLabelText('Tamaño de texto')).toHaveValue('200');
    expect(screen.getByLabelText('Contraste reforzado')).toBeChecked();
  });

  it('allows returning to standard text and contrast', async () => {
    const user = userEvent.setup();
    applyReadingPreferences({ textSize: '150', highContrast: true });
    render(<ReadingPreferences />);
    await user.selectOptions(screen.getByLabelText('Tamaño de texto'), '100');
    await user.click(screen.getByLabelText('Contraste reforzado'));
    await user.click(screen.getByRole('button', { name: 'Guardar preferencias' }));
    expect(document.documentElement.style.fontSize).toBe('100%');
    expect(document.documentElement.dataset.highContrast).toBe('false');
  });

  it.each(['not-json', '{"textSize":"900","highContrast":true}', '{"textSize":"150","highContrast":"false"}'])('rejects invalid browser settings: %s', (value) => {
    window.localStorage.setItem(READING_STORAGE_KEY, value);
    expect(readReadingPreferences()).toEqual({ textSize: '100', highContrast: false });
  });

  it('applies settings when storage is blocked and reports their actual lifetime', async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const { unmount } = render(<ReadingPreferences />);
    await user.selectOptions(screen.getByLabelText('Tamaño de texto'), '150');
    await user.click(screen.getByRole('button', { name: 'Guardar preferencias' }));
    expect(document.documentElement.style.fontSize).toBe('150%');
    expect(screen.getByRole('status')).toHaveTextContent('para esta visita');
    expect(screen.getByRole('status')).not.toHaveTextContent('guardadas');
    unmount();
    render(<ReadingPreferences />);
    expect(screen.getByLabelText('Tamaño de texto')).toHaveValue('150');
  });
});
