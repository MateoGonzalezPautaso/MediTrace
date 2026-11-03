import type { DoseHistory, DoseHistoryPeriod } from '../../src/types/dose';

export function historyPage(
  period: DoseHistoryPeriod,
  overrides: Partial<DoseHistory> = {},
): DoseHistory {
  const offset = overrides.offset ?? 0;
  return {
    ...period,
    today: '2026-10-22',
    last_selectable_date: '2026-10-21',
    summary: { total: 1, counts: { taken: 1, skipped: 0, postponed: 0, not_registered: 0 } },
    timezone: 'America/Argentina/Buenos_Aires',
    available_until: '2027-01-19',
    generation_limited_by_consent: false,
    doses: [{
      id: offset + 1,
      treatment_id: 1,
      scheduled_at: `${period.start_date}T11:00:00Z`,
      local_time: '08:00',
      status: 'taken',
      status_label: 'Realizada',
      registered_at: '2026-10-21T14:05:00Z',
      skip_reason: null,
      skip_reason_label: null,
      skip_note: null,
      medication: {
        id: 1,
        name: 'Medicamento sintético Alfa',
        presentation: 'Comprimidos ficticios de prueba',
        stock_quantity: null,
        stock_updated_at: null, low_stock_threshold: null,
        created_at: '2026-10-01T00:00:00Z',
      },
      quantity: '1',
      remind_at: null,
    }],
    limit: 10,
    offset,
    has_more: false,
    ...overrides,
  };
}
