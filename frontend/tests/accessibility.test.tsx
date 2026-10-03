import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { App } from '../src/App';

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/registro']}>
      <App />
    </MemoryRouter>,
  );
}

async function audit(element: HTMLElement) {
  const results = await axe(element);
  const summary = results.violations.map(
    (violation) =>
      `[${violation.impact}] ${violation.id}: ${violation.help} -> ${violation.nodes
        .map((node) => node.target.join(' '))
        .join(', ')}`,
  );
  expect(summary, 'violaciones de accesibilidad detectadas').toEqual([]);
}

describe('accesibilidad WCAG 2.2 AA', () => {
  it('la pantalla de registro no tiene violaciones', async () => {
    const { container } = renderApp();

    await audit(container);
  });

  it('la pantalla con errores visibles no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();

    await audit(container);
  });

  it('la pantalla completa con layout, header y footer no tiene violaciones', async () => {
    renderApp();

    expect(
      await screen.findByRole('heading', { level: 1, name: /crear tu cuenta/i }),
    ).toBeInTheDocument();
    await audit(document.body);
  });
});