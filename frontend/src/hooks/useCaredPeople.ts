import { useCallback, useEffect, useState } from 'react';

import * as caregiverService from '../services/caregiverService';
import { extractErrorMessage } from '../services/errors';
import type { CaredPerson } from '../types/caregiver';
import { useRefreshOnFocus } from './useRefreshOnFocus';

export interface UseCaredPeopleResult {
  people: CaredPerson[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  accept: (id: number, code: string) => Promise<CaredPerson>;
  decline: (id: number) => Promise<void>;
}

/** «Personas que cuido» (HU21): invitations waiting for an answer and the people already cared for. */
export function useCaredPeople(): UseCaredPeopleResult {
  const [people, setPeople] = useState<CaredPerson[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    caregiverService
      .listCaredPeople()
      .then((items) => {
        if (!cancelled) setPeople(items);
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
  }, [reloadKey]);

  const reload = useCallback(() => {
    setPeople([]);
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  useRefreshOnFocus(reload);

  const accept = useCallback(async (id: number, code: string) => {
    const accepted = await caregiverService.acceptInvitation(id, code);
    setPeople((current) => current.map((item) => (item.id === id ? accepted : item)));
    return accepted;
  }, []);

  const decline = useCallback(async (id: number) => {
    await caregiverService.declineInvitation(id);
    setPeople((current) => current.filter((item) => item.id !== id));
  }, []);

  return { people, isLoading, loadError, reload, accept, decline };
}
