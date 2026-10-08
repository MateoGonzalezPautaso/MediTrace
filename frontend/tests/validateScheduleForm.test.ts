import { describe, expect, it } from 'vitest';

import { hasScheduleErrors, validateScheduleForm } from '../src/hooks/useScheduleForm';

describe('validateScheduleForm', () => {
  it.each([[''], ['8:00'], ['24:00'], ['08:60'], ['08:00:30'], ['no es un horario']])(
    'rejects the invalid time %o',
    (value) => {
      const errors = validateScheduleForm([value], 1, 24);
      expect(errors.times[0]).toBe('Ingresá un horario válido, por ejemplo 08:00.');
    },
  );

  it('marks only the repeated time', () => {
    const errors = validateScheduleForm(['08:00', '20:00', '08:00'], 3, 8);
    expect(errors.times).toEqual([undefined, undefined, expect.stringMatching(/ya está cargado/)]);
  });

  it.each([
    { times: ['08:00', '20:00'], required: 3, frequency: 8, message: 'indicá 3 horarios por día' },
    { times: ['08:00', '20:00'], required: 1, frequency: 24, message: 'indicá 1 horario por día' },
    { times: [], required: null, frequency: 5, message: 'Indicá al menos un horario.' },
  ])('rejects $times for a treatment every $frequency hours', ({ times, required, frequency, message }) => {
    const errors = validateScheduleForm(times, required, frequency);
    expect(errors.form).toContain(message);
  });

  it('accepts the amount the frequency asks for', () => {
    expect(hasScheduleErrors(validateScheduleForm(['06:00', '14:00', '22:00'], 3, 8))).toBe(false);
  });

  it('does not check the amount when the interval does not repeat every day', () => {
    expect(hasScheduleErrors(validateScheduleForm(['07:00', '12:00'], null, 5))).toBe(false);
  });
});
