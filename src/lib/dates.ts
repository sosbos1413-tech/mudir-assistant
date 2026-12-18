// أدوات التاريخ. التاريخ وحده يُخزَّن YYYY-MM-DD بالتوقيت المحلي،
// والتاريخ مع الوقت يُخزَّن ISO كاملًا.

import { toArabicDigits } from './digits';
import { arCount } from './text';

export type ISODate = string;

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** التاريخ المحلي (لا toISOString لأنه بتوقيت غرينتش). */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** منتصف نهار اليوم المحلي، تفاديًا لمشكلات المناطق الزمنية. */
export function fromISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function isValidISODate(s: string | null | undefined): s is ISODate {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = fromISODate(s);
  return toISODate(d) === s;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** عدد الأيام من a إلى b. */
export function diffDays(a: ISODate, b: ISODate): number {
  const ms = fromISODate(b).getTime() - fromISODate(a).getTime();
  return Math.round(ms / 86400000);
}

/** بداية الأسبوع: الأحد. */
export function startOfWeek(iso: ISODate): ISODate {
  const d = fromISODate(iso);
  return addDays(iso, -d.getDay());
}

export function endOfWeek(iso: ISODate): ISODate {
  return addDays(startOfWeek(iso), 6);
}

/** يدمج تاريخًا ووقتًا محليين في ISO كامل. */
export function combineDateTime(date: ISODate, time: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0).toISOString();
}

/** نهاية اليوم المحلي، للمهام التي لها تاريخ بلا وقت. */
export function endOfDayISO(date: ISODate): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 0).toISOString();
}

export function splitDateTime(iso: string): { date: ISODate; time: string } {
  const d = new Date(iso);
  return { date: toISODate(d), time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
}

export function relativeDayLabel(iso: ISODate, today: ISODate = todayISO()): string | null {
  const n = diffDays(today, iso);
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غدًا';
  if (n === 2) return 'بعد غد';
  if (n === -1) return 'أمس';
  return null;
}

const weekdayFmt = new Intl.DateTimeFormat('ar-SA', { weekday: 'long' });
export function weekdayName(iso: ISODate): string {
  return weekdayFmt.format(fromISODate(iso));
}

const timeFmt = new Intl.DateTimeFormat('ar-SA-u-nu-arab', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
/** ٩:٣٠ ص */
export function formatTime(isoDateTime: string): string {
  return timeFmt.format(new Date(isoDateTime));
}

/** وقت HH:MM إلى ٩:٣٠ ص */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return timeFmt.format(new Date(2000, 0, 1, h, m));
}

export function greeting(now: Date = new Date()): string {
  return now.getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
}

/** مدة بالدقائق إلى نص: نصف ساعة، ساعة، ساعتان، ٣ ساعات، ٤٥ دقيقة */
export function formatDuration(min: number): string {
  if (min === 30) return 'نصف ساعة';
  if (min === 60) return 'ساعة';
  if (min === 120) return 'ساعتان';
  if (min % 60 === 0) {
    const h = min / 60;
    return `${toArabicDigits(h)} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  }
  if (min > 60) {
    const h = Math.floor(min / 60);
    if (min % 60 === 30) return `${formatDuration(h * 60)} ونصف`;
    return `${formatDuration(h * 60)} و${toArabicDigits(min % 60)} دقيقة`;
  }
  return `${toArabicDigits(min)} دقيقة`;
}

/** مدة التذكير قبل الموعد. */
export function formatLead(min: number | null | undefined): string {
  if (!min) return 'بلا تذكير';
  if (min === 1440) return 'قبلها بيوم';
  if (min === 2880) return 'قبلها بيومين';
  const d = formatDuration(min);
  // «بـ» قبل الرقم وحده: «قبلها بـ١٥ دقيقة»، و«قبلها بساعة»
  return /^[٠-٩]/.test(d) ? `قبلها بـ${d}` : `قبلها ب${d}`;
}

/** المدة بين وقتين بالكلمات: دقيقة، ٥ دقائق، ساعتين، ٣ أيام. */
function spanText(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return arCount(min, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
  const h = Math.round(min / 60);
  if (h < 24) return arCount(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  const d = Math.round(h / 24);
  return arCount(d, 'يوم', 'يومين', 'أيام', 'يومًا');
}

/** «الآن»، «بعد ٢٠ دقيقة»، «قبل ساعتين». */
export function relTime(target: string | number, now: number = Date.now()): string {
  const t = typeof target === 'number' ? target : new Date(target).getTime();
  const diff = t - now;
  if (Math.abs(diff) < 60000) return 'الآن';
  return (diff > 0 ? 'بعد ' : 'قبل ') + spanText(Math.abs(diff));
}

/** ٩:٣٠ ص – ١١:٠٠ ص */
export function formatTimeRange(startISO: string, durationMin: number): string {
  const end = new Date(new Date(startISO).getTime() + durationMin * 60000).toISOString();
  return `${formatTime(startISO)} – ${formatTime(end)}`;
}
