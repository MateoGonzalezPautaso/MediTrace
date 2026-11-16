/** Resultado de un evento de la actividad de la cuenta (`GET /auth/me/activity`). */
export type AccountActivityOutcome = 'success' | 'failure';

/** Un evento de la actividad de la cuenta propia, del registro de auditoría. */
export interface AccountActivityEvent {
  id: string;
  action: string;
  /** Texto en español para mostrar, armado por el backend. */
  action_label: string;
  outcome: AccountActivityOutcome;
  /** Código del motivo de una falla, por ejemplo `invalid_credentials`. */
  reason: string | null;
  resource_type: string | null;
  resource_id: string | null;
  created_at: string;
}

export interface AccountActivityQuery {
  limit: number;
  offset: number;
}
