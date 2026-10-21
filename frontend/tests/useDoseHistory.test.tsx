import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDoseHistory } from '../src/hooks/useDoseHistory';
import { getDoseHistory } from '../src/services/doseService';
import { NETWORK_ERROR_MESSAGE } from '../src/services/errors';
import type { DoseHistory } from '../src/types/dose';
import { historyPage } from './fixtures/doseHistory';

vi.mock('../src/services/doseService', () => ({ getDoseHistory: vi.fn() }));

const getHistory = vi.mocked(getDoseHistory);
const PERIOD = { start_date: '2026-10-15', end_date: '2026-10-21' };
const OTHER_PERIOD = { start_date: '2026-10-01', end_date: '2026-10-07' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  getHistory.mockReset();
});

describe('useDoseHistory', () => {
  it('waits for a confirmed period when none was supplied initially', async () => {
    getHistory.mockResolvedValue(historyPage(PERIOD));
    const { result } = renderHook(() => useDoseHistory(null));

    expect(result.current.history).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBeNull();
    act(() => result.current.reload());
    expect(getHistory).not.toHaveBeenCalled();

    act(() => result.current.selectPeriod(PERIOD));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenCalledExactlyOnceWith({ ...PERIOD, limit: 50, offset: 0 });
    expect(result.current.period).toEqual(PERIOD);
  });

  it('returns the complete page, including consent and generation metadata, without reloading on rerender', async () => {
    const pending = deferred<DoseHistory>();
    getHistory.mockReturnValue(pending.promise);
    const { result, rerender } = renderHook(() => useDoseHistory({ ...PERIOD }));
    const page = historyPage(PERIOD, { generation_limited_by_consent: true });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.history).toBeNull();
    await act(async () => pending.resolve(page));

    expect(result.current.history).toEqual(page);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBeNull();
    expect(result.current.validationIssues).toEqual([]);
    rerender();
    expect(getHistory).toHaveBeenCalledOnce();
  });

  it('paginates without duplicating an advance and resets the page on every period confirmation', async () => {
    getHistory.mockImplementation(async (query) => historyPage(query, {
      offset: query.offset,
      has_more: query.offset === 0,
    }));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    const advance = result.current.nextPage;
    act(() => {
      advance();
      advance();
    });
    expect(result.current.page).toBe(2);
    expect(result.current.history).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 50, offset: 50 });
    expect(result.current.history?.offset).toBe(50);
    expect(result.current.hasPreviousPage).toBe(true);
    expect(result.current.hasNextPage).toBe(false);

    act(() => result.current.nextPage());
    expect(getHistory).toHaveBeenCalledTimes(2);
    act(() => result.current.previousPage());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.page).toBe(1);
    expect(result.current.hasPreviousPage).toBe(false);
    act(() => result.current.previousPage());
    expect(getHistory).toHaveBeenCalledTimes(3);

    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    expect(result.current.period).toEqual(OTHER_PERIOD);
    expect(result.current.offset).toBe(0);
    expect(result.current.history).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenLastCalledWith({ ...OTHER_PERIOD, limit: 50, offset: 0 });

    act(() => result.current.selectPeriod(PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 50, offset: 0 });
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPeriod(PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.offset).toBe(0);
  });

  it('distinguishes an empty successful page from a failed request and retries the same page', async () => {
    const retry = deferred<DoseHistory>();
    getHistory
      .mockResolvedValueOnce(historyPage(PERIOD, { has_more: true }))
      .mockRejectedValueOnce(new AxiosError('Synthetic network failure', 'ERR_NETWORK'))
      .mockReturnValueOnce(retry.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.loadError).toBe(NETWORK_ERROR_MESSAGE));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.history).toBeNull();
    expect(result.current.page).toBe(2);
    act(() => result.current.reload());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.loadError).toBeNull();
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 50, offset: 50 });

    const empty = historyPage(PERIOD, { offset: 50, doses: [] });
    await act(async () => retry.resolve(empty));
    expect(result.current.history).toEqual(empty);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBeNull();
  });

  it('exposes field locations from a 422 and clears them when another period is confirmed', async () => {
    const issues = [{ type: 'value_error', loc: ['query', 'end_date'], msg: 'Revisá el fin del período.' }];
    const error = new AxiosError('Synthetic query failure');
    error.response = {
      config: { headers: new AxiosHeaders() },
      data: { detail: issues },
      status: 422,
      statusText: 'Unprocessable Content',
      headers: {},
    };
    getHistory.mockRejectedValueOnce(error).mockResolvedValueOnce(historyPage(OTHER_PERIOD));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.validationIssues).toEqual(issues);
    expect(result.current.loadError).toBe('Fecha de finalización: revisá el fin del período.');

    act(() => result.current.selectPeriod(OTHER_PERIOD));
    expect(result.current.validationIssues).toEqual([]);
    expect(result.current.loadError).toBeNull();
    await waitFor(() => expect(result.current.history?.start_date).toBe(OTHER_PERIOD.start_date));
  });

  it.each(['success', 'failure'])('ignores a late %s from an older period', async (outcome) => {
    const old = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(old.promise).mockResolvedValueOnce(historyPage(OTHER_PERIOD));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const latest = result.current.history;

    await act(async () => {
      if (outcome === 'success') old.resolve(historyPage(PERIOD));
      else old.reject(new AxiosError('Synthetic late failure', 'ERR_NETWORK'));
    });
    expect(result.current.history).toBe(latest);
    expect(result.current.loadError).toBeNull();
  });

  it('does not reuse the first response when returning to the same period before it finishes', async () => {
    const first = deferred<DoseHistory>();
    const last = deferred<DoseHistory>();
    getHistory
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(historyPage(OTHER_PERIOD))
      .mockReturnValueOnce(last.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPeriod(PERIOD));

    await act(async () => first.resolve(historyPage(PERIOD)));
    expect(result.current.history).toBeNull();
    expect(result.current.isLoading).toBe(true);
    const latest = historyPage(PERIOD, { doses: [] });
    await act(async () => last.resolve(latest));
    expect(result.current.history).toEqual(latest);
  });

  it('can go back while a page is loading and ignores that page after it finishes', async () => {
    const secondPage = deferred<DoseHistory>();
    const firstPage = historyPage(PERIOD, { has_more: true });
    getHistory
      .mockResolvedValueOnce(firstPage)
      .mockReturnValueOnce(secondPage.promise)
      .mockResolvedValueOnce(firstPage);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    act(() => result.current.nextPage());
    act(() => result.current.previousPage());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => secondPage.resolve(historyPage(PERIOD, { offset: 50 })));

    expect(result.current.page).toBe(1);
    expect(result.current.history).toEqual(firstPage);
  });

  it('keeps loading until the latest retry finishes', async () => {
    const old = deferred<DoseHistory>();
    const retry = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(old.promise).mockReturnValueOnce(retry.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    act(() => result.current.reload());

    await act(async () => old.resolve(historyPage(PERIOD)));
    expect(result.current.history).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => retry.resolve(historyPage(PERIOD, { generation_limited_by_consent: true })));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.history?.generation_limited_by_consent).toBe(true);
  });

  it('ignores the request cleaned up by StrictMode', async () => {
    const first = deferred<DoseHistory>();
    const second = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD), { wrapper: StrictMode });

    await act(async () => first.resolve(historyPage(PERIOD)));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.history).toBeNull();
    await act(async () => second.resolve(historyPage(PERIOD)));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.history?.start_date).toBe(PERIOD.start_date);
  });
});
