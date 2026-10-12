import { useState } from 'react';

export type AgendaView = 'day' | 'week';
export const AGENDA_VIEW_STORAGE_KEY = 'meditrace.agenda.view';

function initialView(): AgendaView {
  try {
    const saved = window.localStorage.getItem(AGENDA_VIEW_STORAGE_KEY);
    if (saved === 'day' || saved === 'week') return saved;
  } catch {
    // The view remains usable when browser storage is unavailable.
  }
  return window.matchMedia?.('(min-width: 64rem)').matches ? 'week' : 'day';
}

export function useAgendaView() {
  const [view, setView] = useState<AgendaView>(initialView);

  function changeView(nextView: AgendaView) {
    setView(nextView);
    try {
      window.localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, nextView);
    } catch {
      // Keep the user's choice in memory for this visit.
    }
  }

  return { view, changeView };
}
