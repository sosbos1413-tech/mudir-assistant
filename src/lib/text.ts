import { formatNumber, toArabicDigits } from './digits';

/** العدد مع المعدود: محاولة واحدة، محاولتان، ٣ محاولات، ١١ محاولة. */
export function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const mod = n % 100;
  return `${toArabicDigits(n)} ${mod >= 3 && mod <= 10 ? few : many}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} كيلوبايت`;
  return `${formatNumber(bytes / (1024 * 1024), 1)} ميغابايت`;
}

export function formatPhone(phone: string): string {
  return toArabicDigits(phone);
}
