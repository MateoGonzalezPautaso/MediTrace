import { Clock, Eye, RotateCcw, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { Caregiver, CaregiverPermissions } from '../../types/caregiver';
import { formatDay } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { CaregiverPermissionsFields } from './CaregiverPermissionsFields';
import { samePermissions, sharedSummary } from './permissions';

export interface CaregiverItemProps {
  caregiver: Caregiver;
  onCancel: (caregiver: Caregiver) => Promise<void>;
  onRevoke: (caregiver: Caregiver) => Promise<void>;
  onReinvite: (caregiver: Caregiver) => Promise<void>;
  onUpdatePermissions: (caregiver: Caregiver, permissions: CaregiverPermissions) => Promise<void>;
}

function permissionsText(caregiver: Caregiver): string | null {
  const shared = sharedSummary(caregiver.permissions);
  if (caregiver.status === 'accepted') {
    return shared === null ? 'Por ahora no ve ninguna información tuya.' : `Puede ver: ${shared}.`;
  }
  if (caregiver.status === 'pending') {
    return shared === null
      ? 'Si acepta, no va a ver nada hasta que elijas qué compartir.'
      : `Si acepta, va a poder ver: ${shared}.`;
  }
  return null;
}

const STATUS = {
  pending: { icon: Clock, label: 'Invitación pendiente' },
  accepted: { icon: UserCheck, label: 'Es tu cuidador' },
  declined: { icon: UserX, label: 'No aceptó la invitación' },
  revoked: { icon: UserX, label: 'Acceso revocado' },
} as const;

export function CaregiverItem({ caregiver, onCancel, onRevoke, onReinvite, onUpdatePermissions }: CaregiverItemProps) {
  const [confirmation, setConfirmation] = useState<'cancel' | 'revoke' | null>(null);
  const isConfirming = confirmation !== null;
  const [draft, setDraft] = useState<CaregiverPermissions | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const itemRef = useRef<HTMLLIElement>(null);
  const wasConfirming = useRef(false);
  const wasEditing = useRef(false);
  const actionErrorRef = useFocusOnFailure(failureCount);
  const isEditing = draft !== null;
  const permissionsLine = permissionsText(caregiver);

  const { icon: StatusIcon, label: statusLabel } = STATUS[caregiver.status];
  const title = caregiver.full_name ?? caregiver.email;

  useEffect(() => {
    if (isConfirming) {
      // Start on the safe option.
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="keep"]')?.focus();
    } else if (wasConfirming.current && failureCount === 0) {
      const action = caregiver.status === 'revoked' ? 'reinvite' : caregiver.status === 'accepted' ? 'revoke' : 'cancel';
      itemRef.current?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus();
    }
    wasConfirming.current = isConfirming;
  }, [isConfirming, failureCount, caregiver.status]);

  useEffect(() => {
    if (isEditing) {
      itemRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
    } else if (wasEditing.current) {
      // Saved or closed: back to the button that opened it.
      itemRef.current?.querySelector<HTMLButtonElement>('[data-action="permissions"]')?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  async function savePermissions(next: CaregiverPermissions) {
    if (samePermissions(next, caregiver.permissions)) {
      setDraft(null);
      return;
    }
    setIsWorking(true);
    setActionError(null);
    setRequiresConsent(false);
    try {
      await onUpdatePermissions(caregiver, next);
      setDraft(null);
    } catch (error) {
      // The choice stays open, so nothing the person marked is lost.
      setActionError(extractErrorMessage(error));
      setRequiresConsent(isConsentRequiredError(error));
      setFailureCount((current) => current + 1);
    } finally {
      setIsWorking(false);
    }
  }

  const permissionsButton = (
    <Button
      appearance="brand"
      data-action="permissions"
      variant="secondary"
      aria-label={`Elegir qué puede ver ${title}`}
      onClick={() => {
        setActionError(null);
        setFailureCount(0);
        setDraft(caregiver.permissions);
      }}
    >
      <Eye className="size-4 shrink-0" aria-hidden="true" />
      Elegir qué puede ver
    </Button>
  );

  async function run(action: () => Promise<void>) {
    setIsWorking(true);
    setActionError(null);
    setRequiresConsent(false);
    try {
      await action();
      setConfirmation(null);
    } catch (error) {
      setActionError(extractErrorMessage(error));
      setRequiresConsent(isConsentRequiredError(error));
      setConfirmation(null);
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
                : caregiver.status === 'revoked'
                  ? `Revocaste el acceso el ${formatDay(caregiver.revoked_at ?? caregiver.responded_at ?? caregiver.invited_at)}. Ya no puede consultar tu información ni recibir nuevas alertas sobre tus tomas.`
                  : `Respondió el ${formatDay(caregiver.responded_at ?? caregiver.invited_at)}. Podés volver a invitar a esa persona.`}
          </p>
          {permissionsLine !== null ? <p className="mt-2 text-sm">{permissionsLine}</p> : null}
        </div>
      </div>

      <div aria-live="assertive" className="caregiver-item-feedback">
        {actionError !== null ? (
          <Alert tone="error" title={actionError} focusRef={actionErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      {isEditing ? (
        <form
          noValidate
          aria-label={`Qué puede ver ${title}`}
          className="caregiver-permissions-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void savePermissions(draft);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !isWorking) {
              event.preventDefault();
              setDraft(null);
            }
          }}
        >
          <CaregiverPermissionsFields
            idPrefix={`cuidador-${caregiver.id}-permiso`}
            legend={caregiver.status === 'accepted' ? 'Qué puede ver' : 'Qué va a poder ver si acepta'}
            hint="Lo que no marques deja de compartirse. El cambio se aplica desde su próxima consulta."
            value={draft}
            onChange={setDraft}
            disabled={isWorking}
          />
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" type="submit" disabled={isWorking}>
              {isWorking ? 'Guardando…' : 'Guardar'}
            </Button>
            <Button appearance="brand" variant="secondary" disabled={isWorking} onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : isConfirming ? (
        <div
          role="group"
          aria-label={confirmation === 'revoke' ? `Confirmar la revocación del acceso de ${title}` : `Confirmar la cancelación de la invitación a ${caregiver.email}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !isWorking) {
              event.preventDefault();
              setConfirmation(null);
            }
          }}
          className="caregiver-confirmation"
        >
          <p className="font-semibold">{confirmation === 'revoke' ? `¿Querés revocar el acceso de ${title}?` : `¿Querés cancelar la invitación a ${caregiver.email}?`}</p>
          <p className="text-sm">{confirmation === 'revoke'
            ? 'Dejará de consultar tu información y de recibir nuevas alertas sobre tus tomas. Para compartir de nuevo, vas a tener que invitar a esa persona y esperar que acepte.'
            : 'Va a dejar de verla. Si cambiás de idea, podés invitarla de nuevo.'}</p>
          <div className="flex flex-wrap gap-3">
            <Button appearance="brand" data-action="keep" variant="secondary" disabled={isWorking} onClick={() => setConfirmation(null)}>
              {confirmation === 'revoke' ? 'No, mantener el acceso' : 'No, mantenerla'}
            </Button>
            <Button appearance="brand" className="bg-danger hover:bg-danger" disabled={isWorking} onClick={() => void run(() => confirmation === 'revoke' ? onRevoke(caregiver) : onCancel(caregiver))}>
              {confirmation === 'revoke' ? (isWorking ? 'Revocando…' : 'Sí, revocar acceso') : (isWorking ? 'Cancelando…' : 'Sí, cancelar')}
            </Button>
          </div>
        </div>
      ) : caregiver.status === 'pending' ? (
        <div className="caregiver-item-actions">
          {permissionsButton}
          <Button
            appearance="brand"
            data-action="cancel"
            variant="secondary"
            aria-label={`Cancelar la invitación a ${caregiver.email}`}
            onClick={() => {
              setActionError(null);
              setFailureCount(0);
              setConfirmation('cancel');
            }}
          >
            <X className="size-4 shrink-0" aria-hidden="true" />
            Cancelar invitación
          </Button>
        </div>
      ) : caregiver.status === 'accepted' ? (
        <div className="caregiver-item-actions">
          {permissionsButton}
          <Button appearance="brand" data-action="revoke" variant="secondary" disabled={isWorking}
            aria-label={`Revocar el acceso de ${title}`}
            onClick={() => { setActionError(null); setFailureCount(0); setConfirmation('revoke'); }}>
            <UserX className="size-4 shrink-0" aria-hidden="true" />Revocar acceso
          </Button>
        </div>
      ) : caregiver.status === 'declined' || caregiver.status === 'revoked' ? (
        <div className="caregiver-item-actions">
          <Button
            appearance="brand"
            data-action="reinvite"
            variant="secondary"
            disabled={isWorking}
            aria-label={`Volver a invitar a ${caregiver.email}`}
            onClick={() => void run(() => onReinvite(caregiver))}
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
            {isWorking ? 'Enviando…' : 'Volver a invitar'}
          </Button>
          {caregiver.status === 'declined' ? <Button
            appearance="brand"
            variant="secondary"
            disabled={isWorking}
            aria-label={`Quitar de la lista a ${caregiver.email}`}
            onClick={() => void run(() => onCancel(caregiver))}
          >
            <Trash2 className="size-4 shrink-0" aria-hidden="true" />
            Quitar de la lista
          </Button> : null}
        </div>
      ) : null}
    </li>
  );
}
