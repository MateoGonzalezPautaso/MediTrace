import { Ellipsis, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { cn } from '../../utils/cn';
import { CLINICAL_NOTICE, MORE_SECTIONS, NAV_GROUPS, PRIVACY_ITEM } from './shellSections';
import type { ShellNavGroup, WorkspaceSection } from './shellSections';
import { ShellNavLink } from './ShellNavLink';

const MORE_GROUPS: ShellNavGroup[] = [
  ...NAV_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.primary) }))
    .filter((group) => group.items.length > 0),
  { id: 'account', label: 'Cuenta', items: [PRIVACY_ITEM] },
];

/**
 * Small screens only (the button is hidden on wide ones): the sections that do
 * not fit in the bottom bar, as a sheet. A modal dialog keeps the focus inside;
 * Escape, the close button or a tap outside close it and the focus goes back to
 * «Más». Following a link closes it and the layout moves the focus to the page.
 */
export function MoreSectionsDialog({ activeSection }: { activeSection: WorkspaceSection }) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isMoreActive = MORE_SECTIONS.has(activeSection);

  useEffect(() => {
    if (!isOpen) return undefined;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [isOpen]);

  function closeAndReturn() {
    // Close first: while the modal is open the rest of the page is inert and «Más» cannot take the focus.
    dialogRef.current?.close();
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <button ref={triggerRef} type="button" className={cn('shell-nav-link shell-nav-more', isMoreActive && 'is-active')}
        aria-haspopup="dialog" aria-expanded={isOpen} onClick={() => setIsOpen(true)}>
        <span className="shell-nav-icon"><Ellipsis size={20} aria-hidden="true" /></span>
        <span className="shell-nav-label">Más</span>
        {isMoreActive ? <span className="sr-only">, incluye la sección actual</span> : null}
      </button>
      {isOpen ? (
        <dialog ref={dialogRef} className="shell-more-dialog" aria-labelledby={titleId}
          onCancel={(event) => { event.preventDefault(); closeAndReturn(); }}
          // A click on the dialog element itself is a click on the backdrop around the sheet.
          onClick={(event) => { if (event.target === event.currentTarget) closeAndReturn(); }}>
          <div className="shell-more-sheet">
            <div className="shell-more-heading">
              <h2 id={titleId} className="text-lg font-semibold">Más secciones</h2>
              <button type="button" className="shell-icon-button" onClick={closeAndReturn}>
                <X size={20} aria-hidden="true" />
                <span className="sr-only">Cerrar</span>
              </button>
            </div>
            {MORE_GROUPS.map((group) => {
              const headingId = `${titleId}-${group.id}`;
              return (
                <div key={group.id} className="shell-more-group">
                  {group.label !== null ? <p id={headingId} className="shell-nav-heading">{group.label}</p> : null}
                  <ul aria-labelledby={group.label !== null ? headingId : undefined}>
                    {group.items.map((item) => (
                      <li key={item.section}>
                        <ShellNavLink item={item} isActive={activeSection === item.section} onClick={() => setIsOpen(false)} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <p className="shell-more-notice">{CLINICAL_NOTICE}</p>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
