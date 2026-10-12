import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import { registerUser } from '../src/services/authService';
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  extractErrorMessage,
  extractValidationIssues,
  isConsentRequiredError,
} from '../src/services/errors';

const VALIDATED_RESPONSE = {
  data: {
    user: {
      id: '3f1b0c2e-0000-4000-8000-000000000001',
      email: 'ana.perez@example.com',
      full_name: 'Ana Pérez',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    token: { access_token: 'token', token_type: 'bearer', expires_in: 86400 },
  },
};

function buildAxiosError(status: number | undefined, data: unknown): unknown {
  if (status === undefined) {
    return new axios.AxiosError('Network Error', 'ERR_NETWORK');
  }
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data,
    status,
    statusText: '',
    headers: {},
    config: { headers: {} },
  } as never);
}

describe('registerUser', () => {
  it('posts the payload to the register endpoint', async () => {
    const payload = {
      email: 'ana.perez@example.com',
      full_name: 'Ana Pérez',
      password: 'Synthetic#2026',
      consent: { granted: true, policy_version: '1.0' },
    };
    const spy = vi.spyOn(api, 'post').mockResolvedValue(VALIDATED_RESPONSE as never);

    await registerUser(payload);

    expect(spy).toHaveBeenCalledWith('/auth/register', payload);
    spy.mockRestore();
  });

  it('returns the created user and its access token', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(VALIDATED_RESPONSE as never);

    const response = await registerUser({
      email: 'ana.perez@example.com',
      full_name: 'Ana Pérez',
      password: 'Synthetic#2026',
      consent: { granted: true, policy_version: '1.0' },
    });

    expect(response.user.email).toBe('ana.perez@example.com');
    expect(response.token.access_token).toBe('token');
    spy.mockRestore();
  });
});

describe('extractValidationIssues', () => {
  it('returns the field level issues sent by the API', () => {
    const error = buildAxiosError(422, {
      detail: [{ loc: ['body', 'email'], msg: 'value is not a valid email address', type: 'value_error' }],
    });

    const issues = extractValidationIssues(error);

    expect(issues).toHaveLength(1);
    expect(issues[0].loc[issues[0].loc.length - 1]).toBe('email');
  });

  it('returns an empty list when the error is not a validation error', () => {
    expect(extractValidationIssues(buildAxiosError(409, { detail: 'Ya existe una cuenta.' }))).toEqual([]);
  });
});

describe('extractErrorMessage', () => {
  it('keeps the Spanish detail returned by the API for a conflict', () => {
    const error = buildAxiosError(409, {
      detail: 'Ya existe una cuenta registrada con ese correo electrónico.',
    });

    expect(extractErrorMessage(error)).toBe(
      'Ya existe una cuenta registrada con ese correo electrónico.',
    );
  });

  it('uses the Spanish message written by the backend, naming the field', () => {
    // Shape and wording produced by backend/app/api/errors.py.
    const error = buildAxiosError(422, {
      detail: [
        { loc: ['body', 'email'], msg: 'El correo electrónico no tiene un formato válido.', type: 'value_error' },
        { loc: ['body', 'password'], msg: 'Debe tener como máximo 72 caracteres.', type: 'string_too_long' },
      ],
    });

    expect(extractErrorMessage(error)).toBe(
      'Correo electrónico: el correo electrónico no tiene un formato válido. Contraseña: debe tener como máximo 72 caracteres.',
    );
  });

  it('labels nested consent issues and repeats each message once', () => {
    const issue = { loc: ['body', 'consent', 'policy_version'], msg: 'Este campo es obligatorio.', type: 'missing' };
    const error = buildAxiosError(422, { detail: [issue, issue] });

    expect(extractErrorMessage(error)).toBe('Condiciones de privacidad: este campo es obligatorio.');
  });

  it('keeps the message of fields it does not know without a label', () => {
    const error = buildAxiosError(422, {
      detail: [{ loc: ['query', 'limit'], msg: 'Este campo debe ser un número entero.', type: 'int_parsing' }],
    });

    expect(extractErrorMessage(error)).toBe('Este campo debe ser un número entero.');
  });

  it('shows the rate limit message sent by the API', () => {
    const error = buildAxiosError(429, {
      detail: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.',
    });

    expect(extractErrorMessage(error)).toBe('Demasiados intentos. Esperá unos minutos y volvé a intentar.');
  });

  it('reports a connectivity problem when there is no response', () => {
    expect(extractErrorMessage(buildAxiosError(undefined, undefined))).toBe(
      NETWORK_ERROR_MESSAGE,
    );
  });

  it('falls back to a generic message for an unexpected payload', () => {
    expect(extractErrorMessage(buildAxiosError(500, {}))).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('falls back to a generic message for a non axios error', () => {
    expect(extractErrorMessage(new Error('boom'))).toBe(GENERIC_ERROR_MESSAGE);
  });
});
describe('isConsentRequiredError', () => {
  const CONSENT_REQUIRED_BODY = {
    detail: 'Para cargar o modificar datos de salud necesitás aceptar las condiciones de privacidad vigentes.',
    code: 'consent_required',
  };

  it('recognizes the 403 sent when the consent is missing', () => {
    expect(isConsentRequiredError(buildAxiosError(403, CONSENT_REQUIRED_BODY))).toBe(true);
    expect(extractErrorMessage(buildAxiosError(403, CONSENT_REQUIRED_BODY))).toBe(CONSENT_REQUIRED_BODY.detail);
  });

  it('ignores other forbidden answers and other status codes', () => {
    expect(isConsentRequiredError(buildAxiosError(403, { detail: 'La cuenta está deshabilitada.' }))).toBe(false);
    expect(isConsentRequiredError(buildAxiosError(409, CONSENT_REQUIRED_BODY))).toBe(false);
    expect(isConsentRequiredError(new Error('boom'))).toBe(false);
  });
});
