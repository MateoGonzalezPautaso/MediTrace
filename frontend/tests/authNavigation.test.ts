import { describe, expect, it } from 'vitest';

import { getLoginDestination } from '../src/utils/authNavigation';

describe('Login destination', () => {
  it.each([
    '/agenda', '/historial', '/HISTORIAL/', '/historial#contenido-principal', '/agenda?fecha=2026-10-12#contenido-principal', '/medicamentos', '/tratamientos', '/tratamientos/nuevo', '/tratamientos/7',
    '/tratamientos/7/horarios', '/tratamientos/7/editar', '/privacidad', '/cuidadores', '/personas-que-cuido', '/personas-que-cuido/5', '/tratamientos/7?vista=detalle#contenido-principal',
  ])('preserves an existing private destination: %s', (returnTo) => {
    expect(getLoginDestination({ returnTo })).toBe(returnTo);
  });

  it.each([
    undefined, null, false, [], {}, { returnTo: 7 },
    { returnTo: '/' }, { returnTo: '/login' }, { returnTo: '/registro' },
    { returnTo: '/unknown-route' }, { returnTo: 'tratamientos' },
    { returnTo: 'https://example.invalid/tratamientos' },
    { returnTo: '//example.invalid/tratamientos' },
    { returnTo: '/\\example.invalid/tratamientos' },
    { returnTo: 'javascript:alert(1)' },
    { returnTo: '/tratamientos/../../login' },
    { returnTo: '/tratamientos/nuevo/editar' }, { returnTo: '/tratamientos/7/editar/otra' },
    { returnTo: '/personas-que-cuido/5/otra' },
  ])('falls back instead of using an invalid or external destination: %j', (state) => {
    expect(getLoginDestination(state)).toBe('/agenda');
  });
});
