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
  const promise = new Promise<T>((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
  return { promise, resolve, reject };
}

beforeEach(() => { getHistory.mockReset(); });

describe('useDoseHistory continuous timeline', () => {
  it('waits for a confirmed period when none was supplied initially', async () => {
    getHistory.mockResolvedValue(historyPage(PERIOD));
    const { result } = renderHook(() => useDoseHistory(null));
    expect(result.current.history).toBeNull();
    expect(result.current.isLoading).toBe(false);
    act(() => { result.current.reload(); result.current.loadMore(); result.current.retryLoadMore(); });
    expect(getHistory).not.toHaveBeenCalled();
    act(() => result.current.selectPeriod(PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenCalledExactlyOnceWith({ ...PERIOD, limit: 10, offset: 0 });
  });

  it('returns the complete response including consent metadata without reloading on rerender', async () => {
    const pending = deferred<DoseHistory>();
    getHistory.mockReturnValue(pending.promise);
    const { result, rerender } = renderHook(() => useDoseHistory({ ...PERIOD }));
    expect(result.current.isLoading).toBe(true);
    const page = historyPage(PERIOD, { generation_limited_by_consent: true });
    await act(async () => pending.resolve(page));
    expect(result.current.history).toEqual(page);
    expect(result.current.loadError).toBeNull();
    expect(result.current.validationIssues).toEqual([]);
    rerender();
    expect(getHistory).toHaveBeenCalledOnce();
  });

  it('appends a page once, preserves visible rows during loading and keeps global summary counts', async () => {
    const pending = deferred<DoseHistory>();
    const first = historyPage(PERIOD, { has_more: true });
    getHistory.mockResolvedValueOnce(first).mockReturnValueOnce(pending.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    const advance = result.current.loadMore;
    act(() => { advance(); advance(); });
    expect(result.current.history).toEqual(first);
    expect(result.current.isLoadingMore).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 10, offset: 10 });
    const second = historyPage(PERIOD, { offset: 10, summary: { total: 242, counts: { taken: 242, skipped: 0, postponed: 0, not_registered: 0 } } });
    await act(async () => pending.resolve(second));
    expect(result.current.history?.doses.map((dose) => dose.id)).toEqual([1, 11]);
    expect(result.current.history?.summary.total).toBe(242);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(false);
    act(() => result.current.loadMore());
    expect(getHistory).toHaveBeenCalledTimes(2);
  });

  it('deduplicates overlapping pages and refreshes repeated dose data', async () => {
    const first = historyPage(PERIOD, { has_more: true });
    const repeated = { ...first.doses[0], status: 'skipped' as const, status_label: 'Omitida' };
    const second = historyPage(PERIOD, { offset: 10, doses: [repeated, { ...first.doses[0], id: 12 }] });
    getHistory.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.isLoadingMore).toBe(false));
    expect(result.current.history?.doses.map((dose) => dose.id)).toEqual([1, 12]);
    expect(result.current.history?.doses[0].status).toBe('skipped');
  });

  it('preserves loaded rows after a later request fails and retries exactly that offset', async () => {
    const first = historyPage(PERIOD, { has_more: true });
    const retry = deferred<DoseHistory>();
    getHistory.mockResolvedValueOnce(first).mockRejectedValueOnce(new AxiosError('Synthetic failure', 'ERR_NETWORK')).mockReturnValueOnce(retry.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.loadMoreError).toBe(NETWORK_ERROR_MESSAGE));
    expect(result.current.history).toEqual(first);
    expect(result.current.loadError).toBeNull();
    act(() => result.current.loadMore());
    expect(getHistory).toHaveBeenCalledTimes(2);
    act(() => result.current.retryLoadMore());
    expect(result.current.history).toEqual(first);
    expect(result.current.isLoadingMore).toBe(true);
    expect(result.current.loadMoreError).toBeNull();
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 10, offset: 10 });
    await act(async () => retry.resolve(historyPage(PERIOD, { offset: 10 })));
    expect(result.current.history?.doses).toHaveLength(2);
  });

  it('preserves the timeline if a later page becomes empty', async () => {
    const first = historyPage(PERIOD, { has_more: true });
    getHistory.mockResolvedValueOnce(first).mockResolvedValueOnce(historyPage(PERIOD, { offset: 10, doses: [] }));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.isLoadingMore).toBe(false));
    expect(result.current.history?.doses).toEqual(first.doses);
    expect(result.current.hasMore).toBe(false);
  });

  it('discards the accumulated timeline and resets the offset on confirmation or reload', async () => {
    getHistory.mockImplementation(async query => historyPage(query, { offset: query.offset, has_more: true }));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.history?.doses).toHaveLength(2));
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    expect(result.current.history).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.history?.doses).toHaveLength(1);
    expect(getHistory).toHaveBeenLastCalledWith({ ...OTHER_PERIOD, limit: 10, offset: 0 });
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.history?.doses).toHaveLength(2));
    act(() => result.current.reload());
    expect(result.current.history).toBeNull();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenLastCalledWith({ ...OTHER_PERIOD, limit: 10, offset: 0 });
    expect(result.current.history?.doses).toHaveLength(1);
  });

  it('distinguishes an initial failure from a successful empty period and retries it', async () => {
    getHistory.mockRejectedValueOnce(new AxiosError('Synthetic failure', 'ERR_NETWORK')).mockResolvedValueOnce(historyPage(PERIOD, { doses: [] }));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.loadError).toBe(NETWORK_ERROR_MESSAGE));
    expect(result.current.loadMoreError).toBeNull();
    expect(result.current.history).toBeNull();
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.history?.doses).toEqual([]);
    expect(result.current.loadError).toBeNull();
    expect(getHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 10, offset: 0 });
  });

  it('exposes date validation issues only for an initial failure and clears them on confirmation', async () => {
    const issues = [{ type: 'value_error', loc: ['query', 'end_date'], msg: 'Revisá el fin del período.' }];
    const error = new AxiosError('Synthetic rejection');
    error.response = { config: { headers: new AxiosHeaders() }, data: { detail: issues }, status: 422, statusText: 'Unprocessable Content', headers: {} };
    getHistory.mockRejectedValueOnce(error).mockResolvedValueOnce(historyPage(OTHER_PERIOD));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.validationIssues).toEqual(issues);
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    expect(result.current.validationIssues).toEqual([]);
    await waitFor(() => expect(result.current.loadError).toBeNull());
  });

  it.each(['success', 'failure'])('ignores a late load-more %s after a different period is confirmed', async outcome => {
    const old = deferred<DoseHistory>();
    getHistory.mockResolvedValueOnce(historyPage(PERIOD, { has_more: true })).mockReturnValueOnce(old.promise).mockResolvedValueOnce(historyPage(OTHER_PERIOD));
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const latest = result.current.history;
    await act(async () => {
      if (outcome === 'success') old.resolve(historyPage(PERIOD, { offset: 10 }));
      else old.reject(new Error('Synthetic late failure'));
    });
    expect(result.current.history).toBe(latest);
    expect(result.current.loadMoreError).toBeNull();
  });

  it('does not reuse an older response when returning to the same period', async () => {
    const first = deferred<DoseHistory>();
    const last = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(first.promise).mockResolvedValueOnce(historyPage(OTHER_PERIOD)).mockReturnValueOnce(last.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    act(() => result.current.selectPeriod(OTHER_PERIOD));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.selectPeriod(PERIOD));
    await act(async () => first.resolve(historyPage(PERIOD)));
    expect(result.current.history).toBeNull();
    await act(async () => last.resolve(historyPage(PERIOD, { doses: [] })));
    expect(result.current.history?.doses).toEqual([]);
  });

  it('keeps loading until the latest reload finishes', async () => {
    const old = deferred<DoseHistory>();
    const latest = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD));
    act(() => result.current.reload());
    await act(async () => old.resolve(historyPage(PERIOD)));
    expect(result.current.isLoading).toBe(true);
    await act(async () => latest.resolve(historyPage(PERIOD)));
    expect(result.current.isLoading).toBe(false);
  });

  it('ignores the request cleaned up by StrictMode', async () => {
    const first = deferred<DoseHistory>();
    const second = deferred<DoseHistory>();
    getHistory.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useDoseHistory(PERIOD), { wrapper: StrictMode });
    await act(async () => first.resolve(historyPage(PERIOD)));
    expect(result.current.isLoading).toBe(true);
    await act(async () => second.resolve(historyPage(PERIOD)));
    expect(result.current.history?.start_date).toBe(PERIOD.start_date);
  });
});
