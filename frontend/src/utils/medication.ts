import { formatQuantity } from './treatment';

/**
 * Compares and edits stock without turning the decimal string into a float.
 * "20.000" and "20" are the same stock, and both are shown as "20".
 */
export function normalizeStockValue(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;

  const [integerPart, decimalPart = ''] = trimmed.split('.');
  const integer = integerPart.replace(/^0+(?=\d)/, '');
  const decimals = decimalPart.replace(/0+$/, '');
  return decimals === '' ? integer : `${integer}.${decimals}`;
}

/** Value for the stock input: no trailing zeros and empty when uninformed. */
export function stockInputValue(value: string | null): string {
  return normalizeStockValue(value) ?? '';
}

/** Human-readable stock for the catalog, always with text (never colour alone). */
export function describeStock(value: string | null): string {
  const normalized = normalizeStockValue(value);
  if (normalized === null) return 'Sin informar';
  if (normalized === '0') return '0 unidades (no queda ninguna)';
  return `${formatQuantity(normalized)} ${normalized === '1' ? 'unidad' : 'unidades'}`;
}

/** True when both values mean the same quantity, regardless of trailing zeros. */
export function isSameStock(first: string | null, second: string | null): boolean {
  return normalizeStockValue(first) === normalizeStockValue(second);
}

/** Human-readable threshold, always with text (HU20). */
export function describeThreshold(value: number | null): string {
  if (value === null) return 'Sin aviso configurado';
  return `Avisarme con ${value} ${value === 1 ? 'toma' : 'tomas'} o menos`;
}

/** How many doses the stock covers, as a phrase. */
export function describeDoses(count: number): string {
  if (count === 0) return 'no te alcanza para ninguna toma';
  return `te alcanza para ${count} ${count === 1 ? 'toma' : 'tomas'}`;
}