import { ArrowDown, Users } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useCaregivers } from '../../hooks/useCaregivers';
import type { Caregiver, CaregiverInvitation, CaregiverPermissions } from '../../types/caregiver';
import { CaregiverInviteForm } from './CaregiverInviteForm';
import { CaregiverItem } from './CaregiverItem';
import { InvitationLink } from './InvitationLink';
import { sharedSummary } from './permissions';

interface Notice {
  title: string;
  detail?: string;
  tone?: 'success' | 'info';
  /** The link of an invitation just sent, to pass it on by hand. */
  link?: string;
}

function invitationNotice(invitation: CaregiverInvitation): Notice {
  return invitation.email_sent
    ? {
        title: `Le enviamos la invitación a ${invitation.email}.`,
        detail: 'Si no le llega, pasale este enlace. Es personal: con él se acepta la invitación.',
        tone: 'success',
        link: invitation.invitation_link,
      }
    : {
        title: `Guardamos la invitación a ${invitation.email}.`,
        detail: 'No pudimos enviarle el correo. Pasale este enlace por un medio de confianza: con él entra con ese correo (o crea su cuenta) y acepta la invitación.',
        link: invitation.invitation_link,
      };
}

/** «Mis cuidadores» (HU21, HU22): invite a trusted person, follow each invitation and choose what each one sees. */
export function CaregiversPage() {
  const { caregivers, isLoading, loadError, reload, invite, cancel, revoke, updatePermissions } = useCaregivers();
  const [notice, setNotice] = useState<Notice | null>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const formSectionRef = useRef<HTMLElement>(null);

  function focusInviteForm() {
    formSectionRef.current?.querySelector<HTMLInputElement>('input[name="email"]')?.focus();
  }

  async function handleInvite(email: string, permissions: CaregiverPermissions): Promise<void> {
    setNotice(null);
    setNotice(invitationNotice(await invite(email, permissions)));
  }

  async function handleReinvite(caregiver: Caregiver): Promise<void> {
    setNotice(null);
    // The same categories as before: the person can change them afterwards.
    setNotice(invitationNotice(await invite(caregiver.email, caregiver.permissions)));
    listHeadingRef.current?.focus();
  }

  async function handleUpdatePermissions(caregiver: Caregiver, permissions: CaregiverPermissions): Promise<void> {
    setNotice(null);
    const updated = await updatePermissions(caregiver.id, permissions);
    const name = updated.full_name ?? updated.email;
    const shared = sharedSummary(updated.permissions);
    setNotice({
      title: shared === null
        ? `Listo: ${name} no ve ninguna información tuya.`
        : `Listo: ${name} puede ver ${shared.toLowerCase()}.`,
      detail: updated.status === 'accepted'
        ? 'El cambio se aplica desde la próxima vez que consulte tu información.'
        : 'Es lo que va a ver si acepta la invitación.',
      tone: 'success',
    });
  }

  async function handleCancel(caregiver: Caregiver): Promise<void> {
    setNotice(null);
    await cancel(caregiver.id);
    setNotice({
      title: caregiver.status === 'pending'
        ? `Cancelaste la invitación a ${caregiver.email}.`
        : `Quitaste a ${caregiver.email} de la lista.`,
    });
    // The item no longer exists, so the focus goes to the list heading.
    listHeadingRef.current?.focus();
  }

  async function handleRevoke(caregiver: Caregiver): Promise<void> {
    setNotice(null);
    const updated = await revoke(caregiver.id);
    setNotice({
      title: `Revocaste el acceso de ${updated.full_name ?? updated.email}.`,
      detail: 'Ya no puede consultar tu información ni recibir nuevas alertas sobre tus tomas. Para compartir de nuevo, tenés que volver a invitar a esa persona y esperar que acepte.',
      tone: 'success',
    });
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content caregiver-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Mis cuidadores</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Invitá a una persona de confianza para que te acompañe en el seguimiento de tu tratamiento.
            Necesita una cuenta de MediTrace con el correo que ingreses, y solo queda vinculada cuando acepta.
            Vos elegís qué información ve cada cuidador y lo podés cambiar cuando quieras.
          </p>
          <a href="#caregiver-invite" className="caregiver-form-link" onClick={(event) => { event.preventDefault(); focusInviteForm(); }}>
            Ir al formulario<ArrowDown className="size-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div aria-live="polite" className="caregiver-notice">
        {notice !== null ? (
          <Alert tone={notice.tone ?? (notice.detail === undefined ? 'success' : 'info')} title={notice.title}>
            {notice.detail !== undefined ? <p>{notice.detail}</p> : null}
            {notice.link !== undefined ? <InvitationLink link={notice.link} /> : null}
          </Alert>
        ) : null}
      </div>

      <div className="caregiver-columns">
        <section aria-labelledby="cuidadores-titulo" className="min-w-0">
          <div className="caregiver-section-heading">
            <h2 id="cuidadores-titulo" ref={listHeadingRef} tabIndex={-1} className="text-xl font-semibold">
              Personas que invitaste
            </h2>
            {!isLoading && loadError === null ? (
              <span className="caregiver-count">
                <span aria-hidden="true">{caregivers.length}</span>
                <span className="sr-only">{caregivers.length} {caregivers.length === 1 ? 'persona invitada' : 'personas invitadas'}</span>
              </span>
            ) : null}
          </div>

          {isLoading ? (
            <div className="caregiver-state" role="status">
              <p className="font-medium">Cargando tus cuidadores…</p>
              <p className="mt-2 text-sm text-muted">Podés usar el formulario mientras cargan.</p>
            </div>
          ) : loadError !== null ? (
            <div className="caregiver-state flex flex-col items-start gap-4" role="alert">
              <Alert tone="error" title="No pudimos cargar tus cuidadores"><p>{loadError}</p></Alert>
              <Button appearance="brand" variant="secondary" onClick={() => { listHeadingRef.current?.focus(); reload(); }}>
                Reintentar
              </Button>
            </div>
          ) : caregivers.length === 0 ? (
            <div className="caregiver-state">
              <span className="caregiver-empty-icon"><Users size={24} aria-hidden="true" /></span>
              <h3 className="mt-4 text-lg font-semibold">Todavía no invitaste a nadie</h3>
              <p className="mt-2 text-muted">Cuando invites a alguien, vas a ver acá si aceptó la invitación.</p>
            </div>
          ) : (
            <ul className="caregiver-list" role="list">
              {caregivers.map((caregiver) => (
                <CaregiverItem
                  key={caregiver.id}
                  caregiver={caregiver}
                  onCancel={handleCancel}
                  onRevoke={handleRevoke}
                  onReinvite={handleReinvite}
                  onUpdatePermissions={handleUpdatePermissions}
                />
              ))}
            </ul>
          )}
        </section>

        <section id="caregiver-invite" ref={formSectionRef} aria-labelledby="invitar-titulo" className="caregiver-create">
          <div className="caregiver-section-heading">
            <h2 id="invitar-titulo" className="text-xl font-semibold">Invitar a un cuidador</h2>
          </div>
          <p className="mb-6 text-sm text-muted">
            La invitación dice tu nombre y tu correo, para que sepa quién la invita. Hasta que acepte no se comparte nada.
          </p>
          <CaregiverInviteForm onInvite={handleInvite} />
        </section>
      </div>
      <footer className="agenda-footer">
        <p>Vos decidís a quién invitás. MediTrace no comparte tu información sin tu autorización.</p>
      </footer>
    </main>
  );
}
