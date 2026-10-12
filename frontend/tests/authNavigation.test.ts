import { describe, expect, it } from 'vitest';

import { DEFAULT_AUTHENTICATED_PATH, getLoginDestination } from '../src/utils/authNavigation';

describe('Login destination', () => {
  it.each([
    '/agenda', '/agenda?fecha=2026-10-12#contenido-principal', '/medicamentos', '/tratamientos', '/tratamientos/nuevo', '/tratamientos/7',
    '/tratamientos/7/horarios', '/privacidad', '/tratamientos/7?vista=detalle#contenido-principal',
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
  ])('falls back instead of using an invalid or external destination: %j', (state) => {
    expect(getLoginDestination(state)).toBe(DEFAULT_AUTHENTICATED_PATH);
  });
});
