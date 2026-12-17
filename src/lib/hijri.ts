// التقويم الهجري بحساب أم القرى عبر Intl، والميلادي بأسماء الأشهر المستعملة في المملكة.

import { addDays, fromISODate, isValidISODate, pad2, type ISODate } from './dates';

export interface YMD {
  y: number;
  m: number;
  d: number;
}

export const HIJRI_MONTHS = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

export const GREG_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function toHijri(iso: ISODate): YMD {
  const parts = hijriFmt.formatToParts(fromISODate(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

export function toGreg(iso: ISODate): YMD {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

// نقطة مرجعية معروفة: ١٧ ديسمبر ٢٠٢٦م = ٨ رجب ١٤٤٨هـ
const ANCHOR_ISO = '2026-12-17';
const ANCHOR: YMD = { y: 1448, m: 7, d: 8 };
const MEAN_MONTH = 29.530588853;

/** يحوّل تاريخًا هجريًا إلى ميلادي، أو null إن لم يوجد (مثل ٣٠ في شهر من ٢٩ يومًا). */
export function hijriToISO(y: number, m: number, d: number): ISODate | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1300 || y > 1600 || m < 1 || m > 12 || d < 1 || d > 30) return null;
  const months = (y - ANCHOR.y) * 12 + (m - ANCHOR.m);
  const estimate = Math.round(months * MEAN_MONTH + (d - ANCHOR.d));
  for (let i = 0; i <= 6; i++) {
    for (const delta of i === 0 ? [0] : [i, -i]) {
      const iso = addDays(ANCHOR_ISO, estimate + delta);
      const h = toHijri(iso);
      if (h.y === y && h.m === m && h.d === d) return iso;
    }
  }
  return null;
}

export function gregToISO(y: number, m: number, d: number): ISODate | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1900 || y > 2200) return null;
  const iso = `${y}-${pad2(m)}-${pad2(d)}`;
  return isValidISODate(iso) ? iso : null;
}

/** عدد أيام الشهر الهجري (٢٩ أو ٣٠). */
export function hijriMonthLength(y: number, m: number): number {
  return hijriToISO(y, m, 30) ? 30 : 29;
}
