import type { ReactNode } from 'react';

interface PrivacyGroupProps {
  id: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
}

/**
 * One topic of Configuración y privacidad: its title and description, then its
 * cards. On wide screens the title sits beside the cards (see `.privacy-group`).
 */
export function PrivacyGroup({ id, title, description, children }: PrivacyGroupProps) {
  return (
    <section className="privacy-group" aria-labelledby={id}>
      <div>
        <h2 id={id} className="privacy-group-title">{title}</h2>
        <p className="privacy-group-description">{description}</p>
      </div>
      <div className="privacy-group-body">{children}</div>
    </section>
  );
}
