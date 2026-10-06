import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  extractErrorMessage,
  extractValidationIssues,
  registerUser,
} from '../src/services/authService';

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

  it('translates validation issues into Spanish messages', () => {
    const error = buildAxiosError(422, {
      detail: [
        { loc: ['body', 'email'], msg: 'value is not a valid email address', type: 'value_error' },
        { loc: ['body', 'password'], msg: 'String should have at least 8 characters', type: 'string_too_short' },
      ],
    });

    const message = extractErrorMessage(error);

    expect(message).toBe('Ingresá un correo electrónico válido. Ingresá una contraseña.');
    expect(message).not.toContain('value is not a valid email address');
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