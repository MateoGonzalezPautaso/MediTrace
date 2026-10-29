import { describe, expect, it } from 'vitest';

import { formatTimestamp } from '../src/utils/date';

describe('formatTimestamp (A11Y-6)', () => {
  it('writes the hour in the 24-hour format and without seconds', () => {
    const text = formatTimestamp('2026-10-21T15:07:02Z');
    expect(text).not.toMatch(/[ap]\.\s?m\./);
    expect(text).toMatch(/\b\d{2}:\d{2}$/);
    expect(text).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(text).toContain('2026');
  });

  it('leaves a value that is not a date as it came', () => {
    expect(formatTimestamp('no es una fecha')).toBe('no es una fecha');
  });
});
