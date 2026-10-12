import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';

import brandSheet from '../../assets/meditrace-brand.png';
import { cn } from '../../utils/cn';
import { LoginPrivacyNotice } from './LoginPrivacyNotice';

interface AuthLayoutProps {
  children: ReactNode;
  variant?: 'login' | 'register';
  privacyAction?: ReactNode;
}

export function AuthLayout({ children, variant = 'login', privacyAction }: AuthLayoutProps) {
  return (
    <main id="contenido-principal" tabIndex={-1} className={cn('auth-shell focus:outline-none', variant === 'register' && 'auth-shell-register')}>
      <div className="auth-brand">
        {/* Display the supplied dark-background logo directly from the brand sheet. */}
        <svg role="img" aria-label="MediTrace" viewBox="63 780 341 84" className="h-auto w-48 max-w-full mix-blend-lighten">
          <image href={brandSheet} width="1312" height="1199" />
        </svg>
      </div>

      <div className="auth-form">
        <div className={cn('mx-auto w-full', variant === 'register' ? 'max-w-[46.25rem]' : 'max-w-[39rem]')}>{children}</div>
      </div>

      {/* A section, not an aside: a complementary landmark cannot live inside main. */}
      <section aria-label="Acerca de MediTrace" className="auth-information">
        <div className="mx-auto max-w-[39rem] lg:max-w-none">
          <h2 className="max-w-[20rem] text-[2rem] leading-[1.2] font-semibold tracking-tight text-on-brand">
            Tu medicación,<br />un día a la vez.
          </h2>
          <p className="mt-6 text-base leading-relaxed">
            Un espacio para organizar tus tratamientos, anotar tus tomas y decidir qué compartís.
          </p>

          <div className="my-6 h-0.5 w-16 bg-accent" aria-hidden="true" />

          <div className="space-y-4 text-base leading-relaxed">
            <p>
              Solo transcribí la indicación de tu profesional. MediTrace no diagnostica,
              prescribe ni sugiere dosis.
            </p>
            <p>
              No modifica tratamientos automáticamente, no atribuye síntomas a medicamentos
              y no reemplaza consultas ni urgencias.
            </p>
          </div>

          <div className="mt-10">
            <LockKeyhole className="mb-3 size-6 text-accent" strokeWidth={1.5} aria-hidden="true" />
            <p className="mb-2 text-base leading-relaxed">
              Tu información de salud es sensible. Elegís qué categorías ve cada persona
              y podés retirar los permisos.
            </p>
            {privacyAction ?? <LoginPrivacyNotice />}
          </div>
        </div>
      </section>
    </main>
  );
}
