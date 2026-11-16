import { CalendarDays, ClipboardList, HeartHandshake, History, LockKeyhole, Package, Pill, Share2, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Section of a private route: it marks the current link in the navigation. */
export type WorkspaceSection =
  | 'agenda' | 'treatments' | 'history' | 'medications' | 'stock'
  | 'caregivers' | 'cared-people' | 'summary' | 'privacy' | 'profile';

export interface ShellNavItem {
  section: WorkspaceSection;
  to: string;
  label: string;
  /** Shorter visible text for the bottom bar on small screens; the accessible name keeps `label`. */
  shortLabel?: string;
  icon: LucideIcon;
  /** Shown in the bottom bar on small screens; the rest goes into «Más». */
  primary: boolean;
}

export interface ShellNavGroup {
  id: string;
  label: string;
  items: ShellNavItem[];
}

export const NAV_GROUPS: ShellNavGroup[] = [
  {
    id: 'follow-up',
    // Following the treatment: what to take (Agenda), what was indicated (Tratamientos), what was registered (Historial).
    label: 'Seguimiento',
    items: [
      { section: 'agenda', to: '/agenda', label: 'Agenda', icon: CalendarDays, primary: true },
      { section: 'treatments', to: '/tratamientos', label: 'Tratamientos', icon: ClipboardList, primary: true },
      { section: 'history', to: '/historial', label: 'Historial', icon: History, primary: true },
    ],
  },
  {
    id: 'kit',
    label: 'Botiquín',
    items: [
      { section: 'medications', to: '/medicamentos', label: 'Medicamentos', icon: Pill, primary: false },
      { section: 'stock', to: '/stock', label: 'Stock y reposición', shortLabel: 'Stock', icon: Package, primary: true },
    ],
  },
  {
    id: 'people',
    label: 'Con otras personas',
    items: [
      { section: 'caregivers', to: '/cuidadores', label: 'Mis cuidadores', icon: Users, primary: false },
      { section: 'cared-people', to: '/personas-que-cuido', label: 'Personas que cuido', icon: HeartHandshake, primary: false },
      { section: 'summary', to: '/resumenes', label: 'Compartir resumen', icon: Share2, primary: false },
    ],
  },
];

export const PRIVACY_ITEM: ShellNavItem = {
  section: 'privacy', to: '/privacidad', label: 'Privacidad y consentimiento', icon: LockKeyhole, primary: false,
};

export const CLINICAL_NOTICE = 'MediTrace organiza lo que vos cargás. No toma decisiones clínicas.';

/** Sections reached through «Más» on small screens, so the button can show where the person is. */
export const MORE_SECTIONS: ReadonlySet<WorkspaceSection> = new Set([
  ...NAV_GROUPS.flatMap((group) => group.items).filter((item) => !item.primary).map((item) => item.section),
  PRIVACY_ITEM.section,
]);
