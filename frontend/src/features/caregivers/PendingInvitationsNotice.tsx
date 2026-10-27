import { Mail } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useCaredPeople } from '../../hooks/useCaredPeople';

/**
 * Tells the person, on the agenda they land on after signing in, that someone
 * invited them to be their caregiver (HU21). It only leads to «Personas que
 * cuido»: accepting is always an explicit action there. Nothing is shown while
 * loading or when the request fails, since the agenda does not depend on it.
 */
export function PendingInvitationsNotice() {
  const { people } = useCaredPeople();
  const pending = people.filter((person) => person.status === 'pending');
  const [first] = pending;

  if (first === undefined) return null;

  return (
    <section className="caregiver-pending-notice" aria-labelledby="invitaciones-cuidado-titulo">
      <Mail size={22} aria-hidden="true" className="shrink-0" />
      <div className="min-w-0">
        <h2 id="invitaciones-cuidado-titulo" className="font-semibold">
          {pending.length === 1 ? 'Tenés una invitación para ser cuidador' : `Tenés ${pending.length} invitaciones para ser cuidador`}
        </h2>
        <p className="mt-1 text-sm">
          {pending.length === 1
            ? `${first.full_name} te invitó a ser su cuidador.`
            : `${first.full_name} y ${pending.length - 1 === 1 ? 'otra persona' : `otras ${pending.length - 1} personas`} te invitaron a ser su cuidador.`}
        </p>
        <Link to="/personas-que-cuido" className="caregiver-pending-link">
          {pending.length === 1 ? 'Ver la invitación' : 'Ver las invitaciones'}
        </Link>
      </div>
    </section>
  );
}
