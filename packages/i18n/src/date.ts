const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats an ISO date as dd/mm/yyyy (D9). The string is reordered rather than
 * parsed through `Date`, which would shift the day for zones behind UTC.
 * Anything that is not an ISO date is returned unchanged.
 */
export function formatDate(iso: string): string {
  const match = ISO_DATE.exec(iso.trim());
  if (!match) return iso;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}
