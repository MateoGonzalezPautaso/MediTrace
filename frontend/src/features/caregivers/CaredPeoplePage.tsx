import { ArrowRight, HeartHandshake, Mail, UserCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useCaredPeople } from '../../hooks/useCaredPeople';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { extractErrorMessage, isConsentRequiredError } from '../../services/errors';
import type { CaredPerson } from '../../types/caregiver';
import { formatDay } from '../../utils/date';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { forgetInvitationCode, invitationCodeFor } from './invitationCodes';
import { sharedSummary } from './permissions';

interface InvitationItemProps {
  person: CaredPerson;
  /** The code of the invitation link opened in this tab, or null. Accepting needs it. */
  code: string | null;
  onAccept: (person: CaredPerson, code: string) => Promise<void>;
  onDecline: (person: CaredPerson) => Promise<void>;
}

function InvitationItem({ person, code, onAccept, onDecline }: InvitationItemProps) {
  const [working, setWorking] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requiresConsent, setRequiresConsent] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const errorRef = useFocusOnFailure(failureCount);

  async function run(kind: 'accept' | 'decline', action: () => Promise<void>) {
    setWorking(kind);
    setError(null);
    setRequiresConsent(false);
    try {
      await action();
    } catch (failure) {
      setError(extractErrorMessage(failure));
      setRequiresConsent(isConsentRequiredError(failure));
      setFailureCount((current) => current + 1);
      setWorking(null);
    }
  }

  return (
    <li className="caregiver-item caregiver-invitation">
      <div className="flex items-start gap-3">
        <span className="caregiver-item-icon"><Mail className="size-5 shrink-0" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold break-words">{person.full_name} te invitó a ser su cuidador</h3>
          <p className="mt-1 text-muted break-words">{person.email}</p>
          <p className="mt-1 text-sm text-muted">Invitación del {formatDay(person.invited_at)}.</p>
          <p className="mt-3 text-sm">
            Si aceptás, pasás a ser cuidador de {person.full_name}. Esa persona decide qué información podés ver
            y lo puede cambiar cuando quiera.
          </p>
          <p className="mt-2 text-sm font-medium">
            {sharedSummary(person.permissions) === null
              ? 'Por ahora no te compartiría ninguna información.'
              : `Por ahora te compartiría: ${sharedSummary(person.permissions)}.`}
          </p>
          {code === null ? (
            <p className="mt-2 text-sm" id={`invitacion-${person.id}-enlace`}>
              Para aceptarla, abrí el enlace del correo de invitación o el que te pasó {person.full_name}.
            </p>
          ) : null}
        </div>
      </div>

      <div aria-live="assertive" className="caregiver-item-feedback">
        {error !== null ? (
          <Alert tone="error" title={error} focusRef={errorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      <div className="caregiver-item-actions">
        <Button
          appearance="brand"
          disabled={working !== null || code === null}
          aria-label={`Aceptar la invitación de ${person.full_name}`}
          aria-describedby={code === null ? `invitacion-${person.id}-enlace` : undefined}
          onClick={() => { if (code !== null) void run('accept', () => onAccept(person, code)); }}
        >
          {working === 'accept' ? 'Aceptando…' : 'Aceptar'}
        </Button>
        <Button
          appearance="brand"
          variant="secondary"
          disabled={working !== null}
          aria-label={`Rechazar la invitación de ${person.full_name}`}
          onClick={() => void run('decline', () => onDecline(person))}
        >
          {working === 'decline' ? 'Rechazando…' : 'Rechazar'}
        </Button>
      </div>
    </li>
  );
}

/** «Personas que cuido» (HU21, HU22): answer the invitations and see who you already care for. */
export function CaredPeoplePage() {
  const { people, isLoading, loadError, reload, revalidate, accept, decline } = useCaredPeople();
  // The list is shared by the private area: opening the page asks again (keeping what is shown)
  // unless the first answer is still on its way.
  const loadingOnArrival = useRef(isLoading);
  useEffect(() => {
    if (!loadingOnArrival.current) revalidate();
  }, [revalidate]);
  const [notice, setNotice] = useState<string | null>(null);
  const invitationsHeadingRef = useRef<HTMLHeadingElement>(null);
  const caredHeadingRef = useRef<HTMLHeadingElement>(null);

  const invitations = people.filter((person) => person.status === 'pending');
  const cared = people.filter((person) => person.status === 'accepted');

  async function handleAccept(person: CaredPerson, code: string): Promise<void> {
    setNotice(null);
    await accept(person.id, code);
    forgetInvitationCode(person.id);
    setNotice(`Aceptaste la invitación. Ahora sos cuidador de ${person.full_name}.`);
    caredHeadingRef.current?.focus();
  }

  async function handleDecline(person: CaredPerson): Promise<void> {
    setNotice(null);
    await decline(person.id);
    forgetInvitationCode(person.id);
    setNotice(`Rechazaste la invitación de ${person.full_name}.`);
    invitationsHeadingRef.current?.focus();
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content caregiver-page focus:outline-none">
      <div className="agenda-page-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Personas que cuido</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Acá ves las invitaciones para ser cuidador que llegaron a tu correo y las personas que ya acompañás.
          </p>
        </div>
      </div>

      <div aria-live="polite" className="caregiver-notice">
        {notice !== null ? <Alert tone="success" title={notice} /> : null}
      </div>

      {isLoading ? (
        <div className="caregiver-state mt-8" role="status">
          <p className="font-medium">Cargando las invitaciones y las personas que cuidás…</p>
        </div>
      ) : loadError !== null ? (
        <div className="caregiver-state mt-8 flex flex-col items-start gap-4" role="alert">
          <Alert tone="error" title="No pudimos cargar las personas que cuidás"><p>{loadError}</p></Alert>
          <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar</Button>
        </div>
      ) : (
        <div className="caregiver-columns">
          <section aria-labelledby="invitaciones-titulo" className="min-w-0">
            <div className="caregiver-section-heading">
              <h2 id="invitaciones-titulo" ref={invitationsHeadingRef} tabIndex={-1} className="text-xl font-semibold">
                Invitaciones pendientes
              </h2>
              <span className="caregiver-count">
                <span aria-hidden="true">{invitations.length}</span>
                <span className="sr-only">{invitations.length} {invitations.length === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}</span>
              </span>
            </div>
            {invitations.length === 0 ? (
              <div className="caregiver-state">
                <p className="font-medium">No tenés invitaciones pendientes.</p>
                <p className="mt-2 text-sm text-muted">
                  Cuando alguien te invite con el correo de tu cuenta, la vas a ver acá.
                </p>
              </div>
            ) : (
              <ul className="caregiver-list" role="list">
                {invitations.map((person) => (
                  <InvitationItem
                    key={person.id}
                    person={person}
                    code={invitationCodeFor(person.id)}
                    onAccept={handleAccept}
                    onDecline={handleDecline}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="cuidados-titulo" className="min-w-0">
            <div className="caregiver-section-heading">
              <h2 id="cuidados-titulo" ref={caredHeadingRef} tabIndex={-1} className="text-xl font-semibold">
                Personas que cuidás
              </h2>
              <span className="caregiver-count">
                <span aria-hidden="true">{cared.length}</span>
                <span className="sr-only">{cared.length} {cared.length === 1 ? 'persona que cuidás' : 'personas que cuidás'}</span>
              </span>
            </div>
            {cared.length === 0 ? (
              <div className="caregiver-state">
                <span className="caregiver-empty-icon"><HeartHandshake size={24} aria-hidden="true" /></span>
                <h3 className="mt-4 text-lg font-semibold">Todavía no cuidás a nadie</h3>
                <p className="mt-2 text-muted">Cuando aceptes una invitación, esa persona aparece acá.</p>
              </div>
            ) : (
              <ul className="caregiver-list" role="list">
                {cared.map((person) => (
                  <li key={person.id} className="caregiver-item">
                    <div className="flex items-start gap-3">
                      <span className="caregiver-item-icon"><UserCheck className="size-5 shrink-0" aria-hidden="true" /></span>
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold break-words">{person.full_name}</h3>
                        <p className="mt-1 text-muted break-words">{person.email}</p>
                        <p className="mt-1 text-sm text-muted">
                          Sos su cuidador desde el {formatDay(person.responded_at ?? person.invited_at)}.
                        </p>
                        <p className="mt-2 text-sm">
                          {sharedSummary(person.permissions) === null
                            ? 'Por ahora no te comparte ninguna información.'
                            : `Te comparte: ${sharedSummary(person.permissions)}.`}
                        </p>
                        <Link to={`/personas-que-cuido/${person.id}`} className="caregiver-pending-link mt-2">
                          Ver lo que comparte {person.full_name}
                          <ArrowRight className="ml-2 size-4 shrink-0" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
