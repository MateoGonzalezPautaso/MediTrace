import { useCallback, useEffect, useRef, useState } from 'react';

import * as caregiverService from '../services/caregiverService';
import { extractErrorMessage } from '../services/errors';
import type { Caregiver, CaregiverInvitation, CaregiverPermissions } from '../types/caregiver';

export interface UseCaregiversResult {
  caregivers: Caregiver[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  invite: (email: string, permissions: CaregiverPermissions) => Promise<CaregiverInvitation>;
  cancel: (id: number) => Promise<void>;
  revoke: (id: number) => Promise<Caregiver>;
  /** HU22: what a caregiver can see. */
  updatePermissions: (id: number, permissions: CaregiverPermissions) => Promise<Caregiver>;
}

/** «Mis cuidadores» (HU21, HU22): the people the account invited, newest first, and what each one sees. */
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

  const invite = useCallback(async (email: string, permissions: CaregiverPermissions) => {
    const invitation = await caregiverService.inviteCaregiver(email, permissions);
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

  const updatePermissions = useCallback(async (id: number, permissions: CaregiverPermissions) => {
    const updated = await caregiverService.updatePermissions(id, permissions);
    pendingChanges.current?.set(id, updated);
    setCaregivers((current) => current.map((item) => (item.id === id ? updated : item)));
    return updated;
  }, []);

  const revoke = useCallback(async (id: number) => {
    const updated = await caregiverService.revokeCaregiver(id);
    pendingChanges.current?.set(id, updated);
    setCaregivers((current) => current.map((item) => (item.id === id ? updated : item)));
    return updated;
  }, []);

  return { caregivers, isLoading, loadError, reload, invite, cancel, revoke, updatePermissions };
}
