import { describe, expect, it } from 'vitest';

import {
  MIN_FULL_NAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  VALIDATION_SUMMARY_MESSAGE,
  validateRegisterForm,
} from '../src/hooks/useRegisterForm';
import type { RegisterFormValues } from '../src/hooks/useRegisterForm';

const VALID_VALUES: RegisterFormValues = {
  email: 'ana.perez@example.com',
  fullName: 'Ana Pérez',
  password: 'Synthetic#2026',
};

function buildValues(overrides: Partial<RegisterFormValues> = {}): RegisterFormValues {
  return { ...VALID_VALUES, ...overrides };
}

describe('validateRegisterForm', () => {
  it('accepts a complete and valid payload', () => {
    expect(validateRegisterForm(VALID_VALUES)).toEqual({});
  });

  it('rejects every mandatory field when the form is empty', () => {
    const errors = validateRegisterForm({ email: '', fullName: '', password: '' });

    expect(errors.email).toBeDefined();
    expect(errors.fullName).toBeDefined();
    expect(errors.password).toBeDefined();
  });

  it.each([
    ['missing at-sign', 'ana.perez.example.com'],
    ['missing domain', 'ana.perez@'],
    ['missing tld', 'ana.perez@example'],
    ['with spaces', 'ana perez@example.com'],
    ['empty after trim', '   '],
  ])('rejects an invalid email: %s', (_case, email) => {
    expect(validateRegisterForm(buildValues({ email })).email).toBeDefined();
  });

  it('accepts an email that only needs surrounding whitespace removed', () => {
    expect(validateRegisterForm(buildValues({ email: '  ana.perez@example.com  ' })).email)
      .toBeUndefined();
  });

  it('rejects a blank full name', () => {
    expect(validateRegisterForm(buildValues({ fullName: '   ' })).fullName).toBeDefined();
  });

  it(`rejects a full name shorter than ${MIN_FULL_NAME_LENGTH} characters`, () => {
    expect(validateRegisterForm(buildValues({ fullName: 'A' })).fullName).toBeDefined();
  });

  it('rejects a blank password', () => {
    expect(validateRegisterForm(buildValues({ password: '' })).password).toBeDefined();
  });

  it(`rejects a password shorter than ${MIN_PASSWORD_LENGTH} characters`, () => {
    expect(validateRegisterForm(buildValues({ password: '1234567' })).password).toBeDefined();
  });

  it('exposes a summary message for assistive technology', () => {
    expect(VALIDATION_SUMMARY_MESSAGE).toBe(
      'Revisá los campos marcados para poder continuar.',
    );
  });
});