const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000 * MEGABYTE;

/** Browsers only give an estimate, so small numbers would look more exact than they are. */
export function formatSize(bytes: number, locale?: string): string {
  if (bytes < MEGABYTE) return 'Less than 1 MB';
  const [amount, unit] =
    bytes < GIGABYTE ? [bytes / MEGABYTE, 'megabyte'] : [bytes / GIGABYTE, 'gigabyte'];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: amount < 10 ? 1 : 0,
  }).format(amount);
}
