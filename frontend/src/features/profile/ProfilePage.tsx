import { ChevronRight, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { InitialsAvatar } from '../../components/ui/InitialsAvatar';
import { useAuth } from '../../context/AuthContext';
import { formatDay } from '../../utils/date';
import { browserTimeZone, isSameTimeZone, timeZoneName } from '../../utils/timeZone';
import { AccountSecurityCard } from './AccountSecurityCard';
import { AvatarColorPicker } from './AvatarColorPicker';
import { NameEditor } from './NameEditor';

/** «Hora estándar de Argentina (America/Argentina/Buenos_Aires)», or the IANA name alone. */
function describeZone(zone: string): string {
  const name = timeZoneName(zone);
  return name === null ? zone : `${name} (${zone})`;
}

/**
 * The account (`GET /auth/me`): the name and the color of the initials can be
 * changed here (`PATCH /auth/me`); the email and the time zone cannot yet. No
 * photo is stored. Also the password and the open sessions.
 */
export function ProfilePage() {
  const { user } = useAuth();
  const fullName = user?.full_name.trim() ?? '';
  const email = user?.email ?? '';
  const accountZone = user?.timezone;
  const deviceZone = browserTimeZone();
  const zoneDiffers = accountZone !== undefined && deviceZone !== undefined && !isSameTimeZone(accountZone, deviceZone);

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content profile-page">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Mi perfil</h1>
      <p className="mt-2 max-w-2xl text-muted">Tus datos, cómo te ves en MediTrace y la seguridad de tu cuenta.</p>

      <section className="profile-identity" aria-labelledby="perfil-nombre">
        <InitialsAvatar fullName={fullName} email={email} size="lg" color={user?.avatar_color} />
        <div className="min-w-0">
          <h2 id="perfil-nombre" className="text-2xl font-semibold">{fullName || 'Tu cuenta'}</h2>
          {email !== '' ? <p className="mt-1 text-muted">{email}</p> : null}
        </div>
      </section>

      <section className="privacy-card profile-card" aria-labelledby="perfil-datos">
        <h2 id="perfil-datos" className="privacy-card-title">Datos de la cuenta</h2>
        <dl className="profile-facts">
          <div className="profile-fact-wide"><dt>Nombre</dt><dd>{user !== null ? <NameEditor user={user} /> : 'Sin datos'}</dd></div>
          <div><dt>Correo electrónico</dt><dd>{email || 'Sin datos'}</dd></div>
          <div><dt>Zona horaria</dt><dd>{accountZone !== undefined ? describeZone(accountZone) : 'Sin datos'}</dd></div>
          <div><dt>Cuenta creada</dt><dd>{user?.created_at ? formatDay(user.created_at) : 'Sin datos'}</dd></div>
        </dl>
        {zoneDiffers ? (
          <Alert tone="info" title="Este dispositivo está en otra zona horaria" className="mt-4">
            <p>
              Usa {describeZone(deviceZone)}. Los horarios de las tomas y los recordatorios siguen la zona de tu cuenta,
              así que pueden no coincidir con la hora de este dispositivo.
            </p>
          </Alert>
        ) : null}
        <p className="mt-4 text-sm text-muted">El correo y la zona horaria por ahora no se pueden cambiar desde MediTrace. Los horarios de las tomas se calculan en tu zona horaria.</p>
      </section>

      {user !== null ? (
        <section className="privacy-card profile-card" aria-labelledby="perfil-apariencia">
          <h2 id="perfil-apariencia" className="privacy-card-title">Cómo te ves</h2>
          <AvatarColorPicker user={user} />
        </section>
      ) : null}

      <AccountSecurityCard />

      <section className="privacy-card profile-card" aria-labelledby="perfil-relacionado">
        <h2 id="perfil-relacionado" className="privacy-card-title">También en tu cuenta</h2>
        <Link to="/privacidad" className="profile-link">
          <LockKeyhole size={20} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Privacidad y consentimiento</span>
            <span className="block text-sm text-muted">Consentimiento, recordatorios, actividad de la cuenta y tus datos.</span>
          </span>
          <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
        </Link>
      </section>
    </main>
  );
}
