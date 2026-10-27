import { useCallback, useEffect, useRef, useState } from 'react';

import * as caregiverService from '../services/caregiverService';
import { extractErrorMessage } from '../services/errors';
import type { Caregiver, CaregiverInvitation } from '../types/caregiver';

export interface UseCaregiversResult {
  caregivers: Caregiver[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  invite: (email: string) => Promise<CaregiverInvitation>;
  cancel: (id: number) => Promise<void>;
}

/** «Mis cuidadores» (HU21): the people the account invited, newest first. */
export function useCaregivers(): UseCaregiversResult {
  const [caregivers, setCaregivers] = useState<Caregiver[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Writes that an in-flight list response may not include yet (null: removed).
  const pendingChanges = useRef<Map<number, Caregiver | null> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const changes = new Map<number, Caregiver | null>();
    pendingChanges.current = changes;

    caregiverService
      .listCaregivers()
      .then((items) => {
        if (cancelled) return;
        const merged = new Map(items.map((item) => [item.id, item]));
        for (const [id, change] of changes) {
          if (change === null) merged.delete(id);
          else merged.set(id, change);
        }
        setCaregivers([...merged.values()].sort((a, b) => b.invited_at.localeCompare(a.invited_at)));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) {
          pendingChanges.current = null;
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (pendingChanges.current === changes) pendingChanges.current = null;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const invite = useCallback(async (email: string) => {
    const invitation = await caregiverService.inviteCaregiver(email);
    pendingChanges.current?.set(invitation.id, invitation);
    // Inviting again someone who declined reuses the same invitation: it moves to the top.
    setCaregivers((current) => [invitation, ...current.filter((item) => item.id !== invitation.id)]);
    return invitation;
  }, []);

  const cancel = useCallback(async (id: number) => {
    await caregiverService.cancelInvitation(id);
    pendingChanges.current?.set(id, null);
    setCaregivers((current) => current.filter((item) => item.id !== id));
  }, []);

  return { caregivers, isLoading, loadError, reload, invite, cancel };
}
