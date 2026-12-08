/** Paid plan IDs have remained stable across the change from multiplier labels. */
export function planDisplayName(id?: string | null, name?: string | null): string {
  if (id === 'pro' || id === 'max') return 'Max';
  if (id === 'ultra') return 'Ultra';
  return name || '';
}
