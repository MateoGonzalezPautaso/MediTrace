import { describe, expect, it } from 'vitest';

import { validateTreatmentForm } from '../src/hooks/useTreatmentForm';

const VALID = { medication_id: '1', quantity: '0.5', frequency_hours: '8',
  start_date: '2026-10-07', end_date: '2026-10-21', is_continuous: false };

describe('validateTreatmentForm', () => {
  it.each([
    { quantity: '0' }, { quantity: '-1' }, { quantity: 'NaN' },
    { quantity: '0.0001' }, { quantity: '1000000000' },
    { frequency_hours: '1.5' }, { frequency_hours: '0' },
    { frequency_hours: '2147483648' }, { medication_id: '' },
    { start_date: '' }, { start_date: '2026-02-30' }, { start_date: '0000-01-01' },
    { end_date: '' }, { end_date: '2026-10-06' },
    // FE-6: the same limits as the backend.
    { frequency_hours: '721' }, { start_date: '1999-12-31' }, { end_date: '2101-01-01' },
  ])('rejects invalid input %o', (changes) => {
    expect(Object.keys(validateTreatmentForm({ ...VALID, ...changes })).length).toBeGreaterThan(0);
  });

  it('names the supported years when a date is out of them', () => {
    expect(validateTreatmentForm({ ...VALID, start_date: '1999-12-31' }).start_date).toBe('Ingresá una fecha entre el año 2000 y el 2100.');
    expect(validateTreatmentForm({ ...VALID, end_date: '2101-01-01' }).end_date).toBe('Ingresá una fecha entre el año 2000 y el 2100.');
  });

  it('accepts the limits themselves: 720 hours, 2000-01-01 and 2100-12-31', () => {
    expect(validateTreatmentForm({ ...VALID, frequency_hours: '720', start_date: '2000-01-01', end_date: '2100-12-31' })).toEqual({});
  });

  it('accepts fractional quantities and a treatment lasting one day', () => {
    expect(validateTreatmentForm({ ...VALID, end_date: VALID.start_date })).toEqual({});
  });

  it('does not require an end date for a continuous treatment', () => {
    expect(validateTreatmentForm({ ...VALID, is_continuous: true, end_date: '' })).toEqual({});
  });
});
