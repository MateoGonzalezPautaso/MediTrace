import { useCallback, useContext, useEffect, useState } from 'react';

import { CaredPeopleContext } from '../context/CaredPeopleContext';

import * as caregiverService from '../services/caregiverService';
import { extractErrorMessage } from '../services/errors';
import type { CaredPerson } from '../types/caregiver';
import { useRefreshOnFocus } from './useRefreshOnFocus';

export interface UseCaredPeopleResult {
  people: CaredPerson[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  /** Asks again keeping the current list on screen until the answer arrives. */
  revalidate: () => void;
  accept: (id: number, code: string) => Promise<CaredPerson>;
  decline: (id: number) => Promise<void>;
}

function ignoreRefresh() {}

/**
 * «Personas que cuido» (HU21): invitations waiting for an answer and the people
 * already cared for. With `enabled` false it neither fetches nor reloads.
 */
export function useCaredPeopleState(enabled = true): UseCaredPeopleResult {
  const [people, setPeople] = useState<CaredPerson[]>([]);
  const [isLoading, setIsLoading] = useState(enabled);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    caregiverService
      .listCaredPeople()
      .then((items) => {
        if (!cancelled) {
          setPeople(items);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, reloadKey]);

  const reload = useCallback(() => {
    setPeople([]);
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const revalidate = useCallback(() => setReloadKey((current) => current + 1), []);

  useRefreshOnFocus(enabled ? reload : ignoreRefresh);

  const accept = useCallback(async (id: number, code: string) => {
    const accepted = await caregiverService.acceptInvitation(id, code);
    setPeople((current) => current.map((item) => (item.id === id ? accepted : item)));
    return accepted;
  }, []);

  const decline = useCallback(async (id: number) => {
    await caregiverService.declineInvitation(id);
    setPeople((current) => current.filter((item) => item.id !== id));
  }, []);

  return { people, isLoading, loadError, reload, revalidate, accept, decline };
}

/**
 * The shared list of the private area (the notices in the top bar, the agenda
 * notice and the page agree, and accepting updates all of them), or this
 * component's own request outside it.
 */
export function useCaredPeople(): UseCaredPeopleResult {
  const shared = useContext(CaredPeopleContext);
  const own = useCaredPeopleState(shared === null);
  return shared ?? own;
}
