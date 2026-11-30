/**
 * Formats a numeric or raw string value with Indonesian thousand separators (e.g. 6000 -> "6.000").
 * Returns empty string for empty or non-digit input.
 */
export function formatRupiahInput(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return '';
  const numeric = Number.parseInt(digits, 10);
  if (!Number.isFinite(numeric)) return '';
  return numeric.toLocaleString('id-ID');
}

/**
 * Parses a formatted Indonesian currency input string (e.g. "6.000") back to an integer (6000).
 * Returns 0 for empty or invalid input.
 */
export function parseRupiahInput(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  }
  const digits = value.replace(/\D/g, '');
  if (!digits) return 0;
  const numeric = Number.parseInt(digits, 10);
  return Number.isFinite(numeric) ? numeric : 0;
}
