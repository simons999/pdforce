/**
 * Format a number with Swedish-style space thousands separator.
 */
export function formatSEK(value: number | null | undefined): string {
  if (value == null) return '—';
  const negative = value < 0;
  const abs = Math.abs(Math.round(value));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return negative ? `-${formatted}` : formatted;
}

/**
 * Abbreviate large numbers: 12 500 000 → "12.5M"
 */
export function abbreviateNumber(value: number | null | undefined): string {
  if (value == null) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(value / 1_000).toFixed(0)}K`;
  return `${sign}${Math.round(value)}`;
}

/**
 * Format a ratio as percentage string.
 */
export function formatPct(value: number | null | undefined): string {
  if (value == null) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * Parse a space-separated or raw number input.
 */
export function parseSEKInput(input: string): number | null {
  const cleaned = input.replace(/\s/g, '').replace(',', '.');
  if (cleaned === '' || cleaned === '-') return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : num;
}
