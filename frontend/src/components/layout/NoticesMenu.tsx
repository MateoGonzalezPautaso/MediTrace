import { Bell, Mail, Package } from 'lucide-react';
import { useContext, useId } from 'react';
import { Link } from 'react-router-dom';

import { StockAlertsContext } from '../../context/StockAlertsContext';
import { useCaredPeople } from '../../hooks/useCaredPeople';
import { useDisclosure } from '../../hooks/useDisclosure';

function stockText(count: number): string {
  return count === 1 ? '1 aviso de stock bajo' : `${count} avisos de stock bajo`;
}

function invitationsText(count: number): string {
  return count === 1 ? '1 invitación para ser cuidador' : `${count} invitaciones para ser cuidador`;
}

/**
 * What is waiting for the person, in one place: low-stock alerts (HU20) and
 * invitations to be a caregiver (HU21). It only leads to each page; nothing is
 * accepted or dismissed here. Load errors count as nothing pending: the pages
 * themselves explain them.
 */
export function NoticesMenu() {
  const stockCount = useContext(StockAlertsContext)?.alerts.length ?? 0;
  const { people } = useCaredPeople();
  const invitationCount = people.filter((person) => person.status === 'pending').length;
  const total = stockCount + invitationCount;
  const { isOpen, toggle, rootProps, triggerRef, handlePanelClick } = useDisclosure();
  const panelId = useId();
  const titleId = useId();

  return (
    <div className="shell-popover-root" {...rootProps}>
      <button ref={triggerRef} type="button" className="shell-icon-button" aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined} onClick={toggle}>
        <Bell size={20} aria-hidden="true" />
        <span className="sr-only">{total === 0 ? 'Avisos, ninguno pendiente' : `Avisos, ${total === 1 ? '1 pendiente' : `${total} pendientes`}`}</span>
        {total > 0 ? <span className="shell-notices-count" aria-hidden="true">{total}</span> : null}
      </button>
      {isOpen ? (
        <div id={panelId} className="shell-popover" role="group" aria-labelledby={titleId} onClick={handlePanelClick}>
          <p id={titleId} className="shell-popover-title">Avisos</p>
          {total === 0 ? <p className="shell-popover-empty">No tenés avisos pendientes.</p> : (
            <ul className="shell-popover-list">
              {stockCount > 0 ? (
                <li><Link to="/stock" className="shell-popover-link"><Package size={18} aria-hidden="true" /> {stockText(stockCount)}</Link></li>
              ) : null}
              {invitationCount > 0 ? (
                <li><Link to="/personas-que-cuido" className="shell-popover-link"><Mail size={18} aria-hidden="true" /> {invitationsText(invitationCount)}</Link></li>
              ) : null}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
