import { describe, expect, it } from 'vitest';

import {
  LOGIN_VALIDATION_SUMMARY_MESSAGE,
  validateLoginForm,
} from '../src/hooks/useLoginForm';
import { PASSWORD_TOO_LONG_MESSAGE } from '../src/utils/credentials';

const VALID = { email: 'ana.perez@example.com', password: 'Synthetic#2026' };

describe('validateLoginForm', () => {
  it('accepts a complete and well formed payload', () => {
    expect(validateLoginForm(VALID)).toEqual({});
  });

  it('accepts an email surrounded by spaces', () => {
    expect(validateLoginForm({ ...VALID, email: '  ana.perez@example.com  ' })).toEqual({});
  });

  it('requires the email', () => {
    const errors = validateLoginForm({ ...VALID, email: '' });

    expect(errors.email).toBe('Ingresá tu correo electrónico.');
  });

  it('treats a blank email as missing', () => {
    expect(validateLoginForm({ ...VALID, email: '   ' }).email).toBeDefined();
  });

  it('rejects an email without a valid format', () => {
    const errors = validateLoginForm({ ...VALID, email: 'no-es-mail' });

    expect(errors.email).toBe('El correo electrónico no tiene un formato válido.');
  });

  it.each([
    ['sin arroba', 'ana.perez.example.com'],
    ['sin dominio', 'ana.perez@'],
    ['sin TLD', 'ana.perez@example'],
    ['con espacios', 'ana perez@example.com'],
  ])('rejects an email %s', (_case, email) => {
    expect(validateLoginForm({ ...VALID, email }).email).toBe(
      'El correo electrónico no tiene un formato válido.',
    );
  });

  it('requires the password', () => {
    expect(validateLoginForm({ ...VALID, password: '' }).password).toBe(
      'Ingresá tu contraseña.',
    );
  });

  /**
   * El login no impone el mínimo de 8 caracteres que sí exige el registro: si
   * el backend acepta la contraseña, el formulario no debe bloquear el acceso.
   */
  it('accepts a short password so the backend stays the source of truth', () => {
    expect(validateLoginForm({ ...VALID, password: '1234567' })).toEqual({});
  });

  it('accepts any password length as long as it is not empty', () => {
    expect(validateLoginForm({ ...VALID, password: 'a' }).password).toBeUndefined();
  });

  it('reports both fields when the form is completely empty', () => {
    const errors = validateLoginForm({ email: '', password: '' });

    expect(Object.keys(errors).sort()).toEqual(['email', 'password']);
  });

  it('exposes a summary message for the accessible alert', () => {
    expect(LOGIN_VALIDATION_SUMMARY_MESSAGE).toBe(
      'Revisá los campos marcados para poder continuar.',
    );
  });

  it('never suggests what part of the credentials was wrong', () => {
    const messages = Object.values(validateLoginForm({ email: '', password: '' }));

    for (const message of messages) {
      expect(message?.toLowerCase()).not.toContain('contraseña incorrecta');
      expect(message?.toLowerCase()).not.toContain('no existe');
    }
  });

  it('rejects a password the backend could never accept (over 72 bytes)', () => {
    expect(validateLoginForm({ ...VALID, password: 'á'.repeat(37) })).toEqual({
      password: PASSWORD_TOO_LONG_MESSAGE,
    });
    expect(validateLoginForm({ ...VALID, password: 'á'.repeat(36) })).toEqual({});
  });
});
