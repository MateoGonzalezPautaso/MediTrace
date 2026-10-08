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
  ])('rejects invalid input %o', (changes) => {
    expect(Object.keys(validateTreatmentForm({ ...VALID, ...changes })).length).toBeGreaterThan(0);
  });

  it('accepts fractional quantities and a treatment lasting one day', () => {
    expect(validateTreatmentForm({ ...VALID, end_date: VALID.start_date })).toEqual({});
  });

  it('does not require an end date for a continuous treatment', () => {
    expect(validateTreatmentForm({ ...VALID, is_continuous: true, end_date: '' })).toEqual({});
  });
});
