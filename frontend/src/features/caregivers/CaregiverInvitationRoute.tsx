import { useEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext';
import { EMAIL_PATTERN } from '../../utils/credentials';
import { AuthLayout } from '../auth/AuthLayout';
import { invitationCodeFrom, rememberInvitationCode } from './invitationCodes';

const CARED_PEOPLE_PATH = '/personas-que-cuido';

/** The invited email of the link `/invitacion-cuidador#correo=…`, or null if it is not one. */
function invitedEmailFrom(hash: string): string | null {
  const email = new URLSearchParams(hash.replace(/^#/, '')).get('correo')?.trim().toLowerCase() ?? '';
  return EMAIL_PATTERN.test(email) ? email : null;
}

/** What the login and the registration get to prefill the email and say why (HU21). */
export interface InvitationLoginState {
  returnTo: string;
  invitedEmail: string;
}

/**
 * The link of the invitation email (HU21). The invitation can only be accepted by the
 * account with the invited email, so the browser may be signed in with another one: the
 * person who invited, on their own computer. That session is closed and the login opens
 * with the invited email, coming back to «Personas que cuido» afterwards.
 */
export function CaregiverInvitationRoute() {
  const { status, user, logout } = useAuth();
  const { hash } = useLocation();
  const invitedEmail = invitedEmailFrom(hash);
  // Kept before any redirect: the login and the registration drop the hash.
  const invitation = invitationCodeFrom(hash);
  if (invitation !== null && invitedEmail !== null) rememberInvitationCode(invitation.id, invitation.code);
  const otherAccount = status === 'authenticated' && invitedEmail !== null && user !== null
    && user.email.toLowerCase() !== invitedEmail;
  const signingOut = useRef(false);

  useEffect(() => {
    if (!otherAccount || signingOut.current) return;
    signingOut.current = true;
    void logout();
  }, [otherAccount, logout]);

  if (invitedEmail === null || (status === 'authenticated' && !otherAccount)) {
    return <Navigate to={CARED_PEOPLE_PATH} replace />;
  }
  if (status === 'unauthenticated') {
    const state: InvitationLoginState = { returnTo: CARED_PEOPLE_PATH, invitedEmail };
    return <Navigate to="/login" replace state={state} />;
  }
  return (
    <AuthLayout>
      <h1 className="text-3xl font-semibold tracking-tight">Invitación para ser cuidador</h1>
      <p role="status" className="mt-6 text-muted">
        {otherAccount
          ? `Esta invitación es para ${invitedEmail}. Cerrando la sesión de ${user?.email ?? 'la otra cuenta'}…`
          : 'Verificando tu sesión…'}
      </p>
    </AuthLayout>
  );
}
