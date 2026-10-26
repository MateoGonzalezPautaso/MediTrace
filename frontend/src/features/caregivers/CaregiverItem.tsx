import { Clock, RotateCcw, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { Caregiver } from '../../types/caregiver';
import { formatDay } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

export interface CaregiverItemProps {
  caregiver: Caregiver;
  onCancel: (caregiver: Caregiver) => Promise<void>;
  onReinvite: (caregiver: Caregiver) => Promise<void>;
}

const STATUS = {
  pending: { icon: Clock, label: 'Invitación pendiente' },
  accepted: { icon: UserCheck, label: 'Es tu cuidador' },
  declined: { icon: UserX, label: 'No aceptó la invitación' },
} as const;

export function CaregiverItem({ caregiver, onCancel, onReinvite }: CaregiverItemProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const itemRef = useRef<HTMLLIElement>(null);
  const wasConfirming = useRef(false);
  const actionErrorRef = useFocusOnFailure(failureCount);

  const { icon: StatusIcon, label: statusLabel } = STATUS[caregiver.status];
  const title = caregiver.full_name ?? caregiver.email;

  useEffect(() => {
    if (isConfirming) {
      // Start on the safe option.
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="keep"]')?.focus();
    } else if (wasConfirming.current && failureCount === 0) {
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.focus();
    }
    wasConfirming.current = isConfirming;
  }, [isConfirming, failureCount]);

  async function run(action: () => Promise<void>) {
    setIsWorking(true);
    setActionError(null);
    setRequiresConsent(false);
    try {
      await action();
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setRequiresConsent(isConsentRequiredError(error));
      setIsConfirming(false);
      setFailureCount((current) => current + 1);
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <li ref={itemRef} className="caregiver-item" data-status={caregiver.status}>
      <div className="flex items-start gap-3">
        <span className="caregiver-item-icon"><StatusIcon className="size-5 shrink-0" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold break-words">{title}</h3>
          {caregiver.full_name !== null ? <p className="mt-1 text-muted break-words">{caregiver.email}</p> : null}
          <p className="caregiver-status">{statusLabel}</p>
          <p className="mt-1 text-sm text-muted">
            {caregiver.status === 'pending'
              ? `Le enviaste la invitación el ${formatDay(caregiver.invited_at)}. Tiene que aceptarla desde su cuenta.`
              : caregiver.status === 'accepted'
                ? `Aceptó el ${formatDay(caregiver.responded_at ?? caregiver.invited_at)}.`
                : `Respondió el ${formatDay(caregiver.responded_at ?? caregiver.invited_at)}. Podés volver a invitar a esa persona.`}
          </p>
          {caregiver.status === 'accepted' ? (
            <p className="mt-2 text-sm">
              Por ahora no ve tu información: elegir qué puede ver llega en una próxima versión de MediTrace.
            </p>
          ) : null}
        </div>
      </div>

      <div aria-live="assertive" className="caregiver-item-feedback">
        {actionError !== null ? (
          <Alert tone="error" title={actionError} focusRef={actionErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      {isConfirming ? (
        <div
          role="group"
          aria-label={`Confirmar la cancelación de la invitación a ${caregiver.email}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !isWorking) {
              event.preventDefault();
              setIsConfirming(false);
            }
          }}
          className="caregiver-confirmation"
        >
          <p className="font-semibold">¿Querés cancelar la invitación a {caregiver.email}?</p>
          <p className="text-sm">Va a dejar de verla. Si cambiás de idea, podés invitarla de nuevo.</p>
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" data-action="keep" variant="secondary" disabled={isWorking} onClick={() => setIsConfirming(false)}>
              No, mantenerla
            </Button>
            <Button appearance="brand" className="bg-danger hover:bg-danger" disabled={isWorking} onClick={() => void run(() => onCancel(caregiver))}>
              {isWorking ? 'Cancelando…' : 'Sí, cancelar'}
            </Button>
          </div>
        </div>
      ) : caregiver.status === 'pending' ? (
        <div className="caregiver-item-actions">
          <Button
            appearance="brand"
            data-action="cancel"
            variant="secondary"
            aria-label={`Cancelar la invitación a ${caregiver.email}`}
            onClick={() => {
              setActionError(null);
              setFailureCount(0);
              setIsConfirming(true);
            }}
          >
            <X className="size-4 shrink-0" aria-hidden="true" />
            Cancelar invitación
          </Button>
        </div>
      ) : caregiver.status === 'declined' ? (
        <div className="caregiver-item-actions">
          <Button
            appearance="brand"
            variant="secondary"
            disabled={isWorking}
            aria-label={`Volver a invitar a ${caregiver.email}`}
            onClick={() => void run(() => onReinvite(caregiver))}
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
            {isWorking ? 'Enviando…' : 'Volver a invitar'}
          </Button>
          <Button
            appearance="brand"
            variant="secondary"
            disabled={isWorking}
            aria-label={`Quitar de la lista a ${caregiver.email}`}
            onClick={() => void run(() => onCancel(caregiver))}
          >
            <Trash2 className="size-4 shrink-0" aria-hidden="true" />
            Quitar de la lista
          </Button>
        </div>
      ) : null}
    </li>
  );
}
