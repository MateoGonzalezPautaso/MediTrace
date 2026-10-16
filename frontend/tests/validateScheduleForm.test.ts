import { describe, expect, it } from 'vitest';

import {
  canFillFromFirst,
  hasEvenSpacing,
  hasScheduleErrors,
  spacingTolerance,
  timesFromFirst,
  validateScheduleForm,
} from '../src/hooks/useScheduleForm';

describe('validateScheduleForm', () => {
  it.each([[''], ['8:00'], ['24:00'], ['08:60'], ['08:00:30'], ['no es un horario']])(
    'rejects the invalid time %o',
    (value) => {
      const errors = validateScheduleForm([value], 1, 24);
      expect(errors.times[0]).toBe('Ingresá un horario válido en formato 24 horas, por ejemplo 08:00 o 20:30.');
    },
  );

  it('marks only the repeated time', () => {
    const errors = validateScheduleForm(['08:00', '20:00', '08:00'], 3, 8);
    expect(errors.times).toEqual([undefined, undefined, expect.stringMatching(/ya está cargado/)]);
  });

  it.each([
    { times: ['08:00', '20:00'], required: 3, frequency: 8, message: 'indicá 3 horarios por día' },
    { times: ['08:00', '20:00'], required: 1, frequency: 24, message: 'indicá 1 horario por día' },
    { times: [], required: 1, frequency: 5, message: 'Indicá al menos un horario.' },
  ])('rejects $times for a treatment every $frequency hours', ({ times, required, frequency, message }) => {
    const errors = validateScheduleForm(times, required, frequency);
    expect(errors.form).toContain(message);
  });

  it('accepts the amount the frequency asks for', () => {
    expect(hasScheduleErrors(validateScheduleForm(['06:00', '14:00', '22:00'], 3, 8))).toBe(false);
  });

  it.each([5, 36, 48])('asks only for the first time when every %i hours does not repeat daily', (frequency) => {
    expect(validateScheduleForm(['07:00', '12:00'], 1, frequency).form).toBe(
      `El tratamiento es cada ${frequency} horas: indicá un solo horario, el de la primera toma. Las siguientes se calculan desde la fecha de inicio.`,
    );
    expect(hasScheduleErrors(validateScheduleForm(['07:00'], 1, frequency))).toBe(false);
  });

  describe('spacing between times', () => {
    it.each([
      [1, 15], [2, 30], [3, 45], [4, 60], [6, 60], [8, 60], [12, 60],
    ])('allows up to the tolerance for every %i hours (%i minutes)', (frequency, tolerance) => {
      expect(spacingTolerance(frequency)).toBe(tolerance);
    });

    it('accepts evenly spread times, including the gap over midnight', () => {
      expect(hasScheduleErrors(validateScheduleForm(['22:00', '06:00', '14:00'], 3, 8))).toBe(false);
      expect(hasScheduleErrors(validateScheduleForm(['20:00', '08:00'], 2, 12))).toBe(false);
    });

    it('accepts times inside the tolerance', () => {
      // Gaps of 13 and 11 hours: one hour off, the most allowed every 12 hours.
      expect(hasEvenSpacing(['08:00', '21:00'], 12)).toBe(true);
      // Gaps of 8:45, 7:30 and 7:45: every one within an hour of 8 hours.
      expect(hasEvenSpacing(['06:00', '14:45', '22:15'], 8)).toBe(true);
      // A gap of 9:30 is 90 minutes off.
      expect(hasEvenSpacing(['06:00', '15:30', '22:00'], 8)).toBe(false);
      // Every 3 hours the tolerance is 45 minutes: a 3:50 gap is too much.
      expect(hasEvenSpacing(['00:00', '03:00', '06:00', '09:00', '12:00', '15:50', '18:00', '21:00'], 3)).toBe(false);
    });

    it('rejects times that are not evenly spread', () => {
      const errors = validateScheduleForm(['08:00', '12:00', '20:00'], 3, 8);
      expect(errors.form).toBe(
        'Los horarios tienen que estar separados cada 8 horas (con hasta 60 minutos de diferencia).',
      );
      expect(errors.times).toEqual([undefined, undefined, undefined]);
      expect(hasScheduleErrors(errors)).toBe(true);
    });

    it('checks the gap that crosses midnight', () => {
      // 01:00 → 13:00 is 12 hours, but 13:00 → 01:00 next day is also 12: valid.
      expect(hasEvenSpacing(['01:00', '13:00'], 12)).toBe(true);
      // 07:00 → 21:30 is 14:30 and the gap over midnight is 9:30.
      expect(validateScheduleForm(['07:00', '21:30'], 2, 12).form).toBe(
        'Los horarios tienen que estar separados cada 12 horas (con hasta 60 minutos de diferencia).',
      );
    });

    it('uses the smaller tolerance of short frequencies', () => {
      const everyTwoHours = ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00',
        '12:00', '14:00', '16:00', '18:00', '20:00', '22:40'];
      expect(validateScheduleForm(everyTwoHours, 12, 2).form).toBe(
        'Los horarios tienen que estar separados cada 2 horas (con hasta 30 minutos de diferencia).',
      );
      everyTwoHours[11] = '22:20';
      expect(hasScheduleErrors(validateScheduleForm(everyTwoHours, 12, 2))).toBe(false);
    });

    it('does not apply when the frequency does not divide the day or is daily', () => {
      expect(hasEvenSpacing(['07:00', '08:00'], 5)).toBe(true);
      expect(hasEvenSpacing(['07:00'], 24)).toBe(true);
      expect(hasEvenSpacing(['07:00'], 36)).toBe(true);
    });

    it('reports invalid or repeated times before the spacing', () => {
      const errors = validateScheduleForm(['08:00', '08:00'], 2, 12);
      expect(errors.form).toBeUndefined();
      expect(errors.times[1]).toMatch(/ya está cargado/);
    });
  });
});

describe('timesFromFirst', () => {
  it.each([
    ['08:00', 8, 3, ['08:00', '16:00', '00:00']],
    ['21:15', 6, 4, ['21:15', '03:15', '09:15', '15:15']],
    ['00:00', 12, 2, ['00:00', '12:00']],
    ['23:30', 1, 3, ['23:30', '00:30', '01:30']],
  ])('from %s every %i hours', (first, frequencyHours, count, expected) => {
    expect(timesFromFirst(first, frequencyHours, count)).toEqual(expected);
  });

  it('always gives evenly spread times', () => {
    for (const frequencyHours of [1, 2, 3, 4, 6, 8, 12]) {
      const times = timesFromFirst('07:45', frequencyHours, 24 / frequencyHours) ?? [];
      expect(validateScheduleForm(times, 24 / frequencyHours, frequencyHours).form).toBeUndefined();
    }
  });

  it.each(['', '8:00', '25:00'])('needs a valid first time (%o)', (first) => {
    expect(timesFromFirst(first, 8, 3)).toBeNull();
  });

  it.each([[8, true], [12, true], [1, true], [24, false], [48, false], [5, false], [36, false]])(
    'is offered every %i hours: %s',
    (frequencyHours, expected) => {
      expect(canFillFromFirst(frequencyHours)).toBe(expected);
    },
  );
});

