import { describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import {
  fetchConsentHistory,
  fetchConsentState,
  fetchPrivacyNotice,
  grantConsent,
  revokeConsent,
} from '../src/services/consentService';

const USER_ID = '3f1b0c2e-0000-4000-8000-000000000001';

const PRIVACY_NOTICE = {
  data: {
    policy_version: '1.0',
    effective_from: '2026-10-01',
    summary: 'MediTrace trata datos personales y datos de salud.',
    data_categories: [
      {
        category: 'Datos de salud',
        purpose: 'Los medicamentos y horarios que registrás.',
        required: true,
      },
    ],
  },
};

const CONSENT_STATE = {
  data: {
    granted: true,
    policy_version: '1.0',
    granted_at: '2026-10-06T10:00:00.000000Z',
    revoked_at: null,
    revoked_reason: null,
    is_current_version: true,
    user_id: USER_ID,
  },
};

const CONSENT_HISTORY = {
  data: {
    user_id: USER_ID,
    current_version: '1.0',
    records: [
      {
        id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        event: 'granted',
        policy_version: '1.0',
        reason: null,
        revoked_record_id: null,
        created_at: '2026-10-06T10:00:00.000000Z',
      },
    ],
  },
};

const REVOCATION = {
  data: {
    message: 'Revocamos el consentimiento que habías otorgado.',
    revoked_at: '2026-10-06T11:00:00.000000Z',
    policy_version: '1.0',
    consequences: ['MediTrace deja de usar tus datos.'],
    available_options: [
      {
        code: 'contact_privacy_team',
        label: 'Escribir al equipo de privacidad',
        description: 'Escribí a meditrace.recordatorios@gmail.com.',
        available: true,
      },
    ],
  },
};

describe('fetchPrivacyNotice', () => {
  it('reads the public notice', async () => {
    const spy = vi.spyOn(api, 'get').mockResolvedValue(PRIVACY_NOTICE as never);

    const notice = await fetchPrivacyNotice();

    expect(spy).toHaveBeenCalledWith('/consent/notice');
    expect(notice.policy_version).toBe('1.0');
    expect(notice.data_categories).toHaveLength(1);
    spy.mockRestore();
  });
});

describe('fetchConsentState', () => {
  it('reads the authenticated consent state', async () => {
    const spy = vi.spyOn(api, 'get').mockResolvedValue(CONSENT_STATE as never);

    const state = await fetchConsentState();

    expect(spy).toHaveBeenCalledWith('/consent/me');
    expect(state.granted).toBe(true);
    spy.mockRestore();
  });
});

describe('fetchConsentHistory', () => {
  it('reads the consent ledger', async () => {
    const spy = vi.spyOn(api, 'get').mockResolvedValue(CONSENT_HISTORY as never);

    const history = await fetchConsentHistory();

    expect(spy).toHaveBeenCalledWith('/consent/history');
    expect(history.records).toHaveLength(1);
    expect(history.records[0]?.event).toBe('granted');
    spy.mockRestore();
  });
});

describe('grantConsent', () => {
  it('accepts the current conditions explicitly', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(CONSENT_STATE as never);

    const state = await grantConsent({ granted: true, policy_version: '1.0' });

    expect(spy).toHaveBeenCalledWith('/consent/grant', {
      granted: true,
      policy_version: '1.0',
    });
    expect(state.granted).toBe(true);
    spy.mockRestore();
  });
});

describe('revokeConsent', () => {
  it('posts the withdrawal without a body when there is no reason', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(REVOCATION as never);

    const result = await revokeConsent();

    expect(spy).toHaveBeenCalledWith('/consent/revoke', {});
    expect(result.consequences).toHaveLength(1);
    spy.mockRestore();
  });

  it('sends the reason when the user wrote one', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(REVOCATION as never);

    await revokeConsent({ reason: 'Ya no quiero autorizarlo' });

    expect(spy).toHaveBeenCalledWith('/consent/revoke', {
      reason: 'Ya no quiero autorizarlo',
    });
    spy.mockRestore();
  });
});