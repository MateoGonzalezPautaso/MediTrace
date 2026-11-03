import axios from 'axios';

export const NETWORK_ERROR_MESSAGE =
  'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.';

export const TIMEOUT_ERROR_MESSAGE =
  'El servidor tardó demasiado en responder. Intentá de nuevo en unos instantes.';

export const GENERIC_ERROR_MESSAGE =
  'No pudimos completar la operación. Intentá de nuevo en unos instantes.';

/** Machine readable code the API sends with a 403 when health data writes need consent. */
export const CONSENT_REQUIRED_CODE = 'consent_required';

/**
 * One problem of a 422. Every 422 of the API has this shape, both schema errors
 * and business rules (see backend/app/api/errors.py): `loc` points at the field,
 * e.g. `['body', 'times']` or `['body', 'consent', 'granted']`.
 */
export interface ApiValidationIssue {
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface ApiErrorBody {
  /**
   * A list of issues on a 422. Any other status (401, 403, 404, 409, 429…) sends
   * one Spanish sentence; a string is also accepted on a 422, for compatibility.
   */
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
  stock_quantity: 'Cantidad disponible',
  medication_id: 'Medicamento',
  quantity: 'Cantidad por toma',
  frequency_hours: 'Frecuencia',
  start_date: 'Fecha de inicio',
  end_date: 'Fecha de finalización',
  times: 'Horarios',
  low_stock_threshold: 'Aviso de stock bajo',
};

// Fields that are lists: an issue about one item is labelled with its position,
// e.g. `['body', 'times', 1]` becomes "Horario 2".
const ITEM_LABELS: Record<string, string> = {
  times: 'Horario',
};

// First segment of `loc`: where the value came from, not a field of the form.
const REQUEST_LOCATIONS = new Set(['body', 'query', 'path', 'header', 'cookie']);

const FALLBACK_ISSUE_MESSAGE = 'Revisá los datos ingresados.';

export function isValidationIssueList(
  detail: string | ApiValidationIssue[] | undefined,
): detail is ApiValidationIssue[] {
  return Array.isArray(detail);
}

function isValidationIssue(value: unknown): value is ApiValidationIssue {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<Record<keyof ApiValidationIssue, unknown>>;
  return Array.isArray(candidate.loc) && typeof candidate.msg === 'string';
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

/** The issues of a 422, or an empty list for any other error (including a string `detail`). */
export function extractValidationIssues(error: unknown): ApiValidationIssue[] {
  const detail = getErrorBody(error)?.detail;
  return isValidationIssueList(detail) ? detail.filter(isValidationIssue) : [];
}

/** Location inside the request, without `body`/`query`: `['consent', 'granted']`, `['times', 2]`. */
export function issuePath(issue: ApiValidationIssue): (string | number)[] {
  const [location, ...path] = issue.loc;
  return typeof location === 'string' && REQUEST_LOCATIONS.has(location) ? path : issue.loc;
}

/** Top level field of the request the issue belongs to: `times` for `['body', 'times', 2]`. */
export function issueRootField(issue: ApiValidationIssue): string | undefined {
  const [field] = issuePath(issue);
  return typeof field === 'string' ? field : undefined;
}

/** Position of the list item the issue points at: `2` for `['body', 'times', 2]`. */
export function issueItemIndex(issue: ApiValidationIssue): number | undefined {
  const last = issue.loc[issue.loc.length - 1];
  return typeof last === 'number' ? last : undefined;
}

/**
 * Last named segment of the location, which names the field:
 * `policy_version` for `['body', 'consent', 'policy_version']`, `times` for `['body', 'times', 2]`.
 */
export function issueField(issue: ApiValidationIssue): string {
  const named = issue.loc.filter((segment): segment is string => typeof segment === 'string');
  return named[named.length - 1] ?? '';
}

/** Any issue about the consent object, including its nested `granted` and `policy_version`. */
export function isConsentIssue(issue: ApiValidationIssue): boolean {
  return issue.loc.includes('consent');
}

/** The backend already translates validation messages to Spanish (see backend/app/api/errors.py). */
export function issueMessage(issue: ApiValidationIssue): string {
  return issue.msg.trim() === '' ? FALLBACK_ISSUE_MESSAGE : issue.msg;
}

/**
 * The message of the first issue of each form field. `fieldFor` names the form
 * field that shows an issue, or returns undefined when the form has none for it:
 * those issues only appear in the form-level alert (`extractErrorMessage`).
 */
export function fieldErrorsFromIssues<Field extends string>(
  issues: ApiValidationIssue[],
  fieldFor: (issue: ApiValidationIssue) => Field | undefined,
): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  for (const issue of issues) {
    const field = fieldFor(issue);
    if (field !== undefined) {
      errors[field] ??= issueMessage(issue);
    }
  }
  return errors;
}

function issueLabel(issue: ApiValidationIssue): string | undefined {
  const field = issueField(issue);
  const index = issueItemIndex(issue);
  const itemLabel = ITEM_LABELS[field];
  if (index !== undefined && itemLabel !== undefined) {
    return `${itemLabel} ${index + 1}`;
  }
  return FIELD_LABELS[field];
}

function describeIssue(issue: ApiValidationIssue): string {
  const message = issueMessage(issue);
  const label = issueLabel(issue);
  if (label === undefined) {
    return message;
  }
  return `${label}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
}

/** Every message once, each one labelled with its field, for the form-level alert. */
export function describeIssues(issues: ApiValidationIssue[]): string {
  return [...new Set(issues.map(describeIssue))].join(' ');
}

export function extractErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return GENERIC_ERROR_MESSAGE;
  }

  if (!error.response) {
    return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' ? TIMEOUT_ERROR_MESSAGE : NETWORK_ERROR_MESSAGE;
  }

  const detail = getErrorBody(error)?.detail;

  if (typeof detail === 'string' && detail.trim() !== '') {
    return detail;
  }

  const issues = extractValidationIssues(error);
  if (issues.length > 0) {
    return describeIssues(issues);
  }

  return GENERIC_ERROR_MESSAGE;
}

/** True when a write was rejected because the account has no current consent. */
export function isConsentRequiredError(error: unknown): boolean {
  return getErrorStatus(error) === 403 && getErrorBody(error)?.code === CONSENT_REQUIRED_CODE;
}
