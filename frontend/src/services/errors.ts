import axios from 'axios';

export const NETWORK_ERROR_MESSAGE =
  'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.';

export const GENERIC_ERROR_MESSAGE =
  'No pudimos completar la operación. Intentá de nuevo en unos instantes.';

/** Machine readable code the API sends with a 403 when health data writes need consent. */
export const CONSENT_REQUIRED_CODE = 'consent_required';

export interface ApiValidationIssue {
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface ApiErrorBody {
  detail?: string | ApiValidationIssue[];
  code?: string;
}

// Labels used to give context to the backend message when it is shown away from
// its field (for example, in the summary alert of a form).
const FIELD_LABELS: Record<string, string> = {
  email: 'Correo electrónico',
  full_name: 'Nombre y apellido',
  password: 'Contraseña',
  consent: 'Condiciones de privacidad',
  granted: 'Condiciones de privacidad',
  policy_version: 'Condiciones de privacidad',
  name: 'Nombre del medicamento',
  presentation: 'Presentación',
  medication_id: 'Medicamento',
  quantity: 'Cantidad por toma',
  frequency_hours: 'Frecuencia',
  start_date: 'Fecha de inicio',
  end_date: 'Fecha de finalización',
  times: 'Horarios',
};

const FALLBACK_ISSUE_MESSAGE = 'Revisá los datos ingresados.';

export function isValidationIssueList(
  detail: string | ApiValidationIssue[] | undefined,
): detail is ApiValidationIssue[] {
  return Array.isArray(detail);
}

function getErrorBody(error: unknown): ApiErrorBody | undefined {
  if (!axios.isAxiosError(error)) {
    return undefined;
  }
  const data: unknown = error.response?.data;
  return typeof data === 'object' && data !== null ? (data as ApiErrorBody) : undefined;
}

export function getErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

export function extractValidationIssues(error: unknown): ApiValidationIssue[] {
  const detail = getErrorBody(error)?.detail;
  return isValidationIssueList(detail) ? detail : [];
}

/** Last segment of the location, which names the field (`['body', 'consent', 'policy_version']`). */
export function issueField(issue: ApiValidationIssue): string {
  return String(issue.loc[issue.loc.length - 1]);
}

/** Any issue about the consent object, including its nested `granted` and `policy_version`. */
export function isConsentIssue(issue: ApiValidationIssue): boolean {
  return issue.loc.includes('consent');
}

/** The backend already translates validation messages to Spanish (see backend/app/api/errors.py). */
export function issueMessage(issue: ApiValidationIssue): string {
  return issue.msg.trim() === '' ? FALLBACK_ISSUE_MESSAGE : issue.msg;
}

function describeIssue(issue: ApiValidationIssue): string {
  const message = issueMessage(issue);
  const label = FIELD_LABELS[issueField(issue)];
  if (label === undefined) {
    return message;
  }
  return `${label}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
}

export function extractErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return GENERIC_ERROR_MESSAGE;
  }

  if (!error.response) {
    return NETWORK_ERROR_MESSAGE;
  }

  const detail = getErrorBody(error)?.detail;

  if (typeof detail === 'string' && detail.trim() !== '') {
    return detail;
  }

  if (isValidationIssueList(detail) && detail.length > 0) {
    return [...new Set(detail.map(describeIssue))].join(' ');
  }

  return GENERIC_ERROR_MESSAGE;
}

/** True when a write was rejected because the account has no current consent. */
export function isConsentRequiredError(error: unknown): boolean {
  return getErrorStatus(error) === 403 && getErrorBody(error)?.code === CONSENT_REQUIRED_CODE;
}
