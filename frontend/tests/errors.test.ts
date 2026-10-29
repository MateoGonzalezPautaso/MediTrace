import axios from 'axios';
import { describe, expect, it } from 'vitest';

import {
  describeIssues,
  extractErrorMessage,
  extractValidationIssues,
  fieldErrorsFromIssues,
  issueField,
  issueItemIndex,
  issuePath,
  issueRootField,
  NETWORK_ERROR_MESSAGE,
  TIMEOUT_ERROR_MESSAGE,
} from '../src/services/errors';
import { api, REQUEST_TIMEOUT_MS } from '../src/services/api';
import type { ApiValidationIssue } from '../src/services/errors';
import { scheduleErrorsFromIssues } from '../src/hooks/useScheduleForm';

function httpError(status: number, data: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

const CONSENT_ISSUE: ApiValidationIssue = {
  type: 'value_error',
  loc: ['body', 'consent', 'granted'],
  msg: 'Necesita aceptar las condiciones de privacidad para crear una cuenta.',
};
const TIMES_ISSUE: ApiValidationIssue = {
  type: 'value_error',
  loc: ['body', 'times'],
  msg: 'El tratamiento es cada 8 horas: indicá 3 horarios por día.',
};
const TIME_ITEM_ISSUE: ApiValidationIssue = {
  type: 'time_parsing',
  loc: ['body', 'times', 1],
  msg: 'Ingresá un horario válido, por ejemplo 08:00.',
};

describe('422 issues', () => {
  it('reads the location of an issue without the request part', () => {
    expect(issuePath(CONSENT_ISSUE)).toEqual(['consent', 'granted']);
    expect(issueRootField(CONSENT_ISSUE)).toBe('consent');
    expect(issueField(CONSENT_ISSUE)).toBe('granted');
    expect(issueItemIndex(CONSENT_ISSUE)).toBeUndefined();

    expect(issueRootField(TIME_ITEM_ISSUE)).toBe('times');
    expect(issueField(TIME_ITEM_ISSUE)).toBe('times');
    expect(issueItemIndex(TIME_ITEM_ISSUE)).toBe(1);
  });

  it('keeps the first message of each field the form can show', () => {
    const errors = fieldErrorsFromIssues(
      [TIMES_ISSUE, { ...TIMES_ISSUE, msg: 'Otro mensaje.' }, CONSENT_ISSUE],
      (issue) => (issueRootField(issue) === 'times' ? 'times' : undefined),
    );

    expect(errors).toEqual({ times: TIMES_ISSUE.msg });
  });

  it('labels each message with its field, and list items with their position', () => {
    expect(describeIssues([TIMES_ISSUE, TIME_ITEM_ISSUE])).toBe(
      'Horarios: el tratamiento es cada 8 horas: indicá 3 horarios por día. '
      + 'Horario 2: ingresá un horario válido, por ejemplo 08:00.',
    );
  });

  it('reads the list shape of every 422, including business rules', () => {
    const error = httpError(422, { detail: [CONSENT_ISSUE] });

    expect(extractValidationIssues(error)).toEqual([CONSENT_ISSUE]);
    expect(extractErrorMessage(error)).toBe(
      'Condiciones de privacidad: necesita aceptar las condiciones de privacidad para crear una cuenta.',
    );
  });

  it('still accepts a 422 whose detail is a string', () => {
    const error = httpError(422, { detail: 'Mensaje sintético en texto.' });

    expect(extractValidationIssues(error)).toEqual([]);
    expect(extractErrorMessage(error)).toBe('Mensaje sintético en texto.');
  });

  it('ignores malformed entries of the list', () => {
    const error = httpError(422, { detail: [CONSENT_ISSUE, { loc: 'body' }, 'texto'] });

    expect(extractValidationIssues(error)).toEqual([CONSENT_ISSUE]);
  });
});

describe('scheduleErrorsFromIssues', () => {
  it('sends a problem with the whole schedule to the group of times', () => {
    const placed = scheduleErrorsFromIssues([TIMES_ISSUE], ['08:00', '20:00'], ['20:00', '08:00']);

    expect(placed.group).toBe(TIMES_ISSUE.msg);
    expect(placed.times).toEqual([undefined, undefined]);
  });

  it('translates the position of a sorted request back to the field', () => {
    const placed = scheduleErrorsFromIssues([TIME_ITEM_ISSUE], ['08:00', '20:00'], ['20:00', '08:00']);

    // Position 1 of the request is 20:00, which is the first field on screen.
    expect(placed.times).toEqual([TIME_ITEM_ISSUE.msg, undefined]);
    expect(placed.group).toBeUndefined();
    expect(placed.form).toBe('Horario 1: ingresá un horario válido, por ejemplo 08:00.');
  });

  it('leaves the form message empty when there are no issues', () => {
    expect(scheduleErrorsFromIssues([], ['08:00'], ['08:00']).form).toBeUndefined();
  });
});

describe('Requests that take too long (FE-9)', () => {
  it('says the server took too long, not that there is no connection', () => {
    const timeout = new axios.AxiosError('timeout of 20000ms exceeded', 'ECONNABORTED');
    expect(extractErrorMessage(timeout)).toBe(TIMEOUT_ERROR_MESSAGE);
    expect(extractErrorMessage(new axios.AxiosError('Network Error', 'ERR_NETWORK'))).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('gives every request of the API client a limit', () => {
    expect(api.defaults.timeout).toBe(REQUEST_TIMEOUT_MS);
    expect(REQUEST_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
