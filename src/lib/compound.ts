// الأرقام المركبة (التواريخ وأرقام المعاملات) تُعرض بترتيب القراءة العربية:
// الجزء الأول في أقصى اليمين. تُوضع علامة RLM قبل كل فاصل، فيصير الفاصل
// محايدًا بين جزأين، ويرتّب المتصفح الأجزاء من اليمين إلى اليسار دون انقلاب.

import { toArabicDigits } from './digits';
import { HIJRI_MONTHS, GREG_MONTHS, toGreg, toHijri } from './hijri';
import { weekdayName, type ISODate } from './dates';

export const RLM = '\u200F';
const SEP_RE = /([/\\-])/;

export interface CompoundParts {
  segs: string[];
  seps: string[];
}

/** يقسم «308/455/48» إلى أجزاء وفواصل. */
export function splitCompound(text: string): CompoundParts {
  const pieces = text.trim().split(SEP_RE);
  const segs: string[] = [];
  const seps: string[] = [];
  pieces.forEach((p, i) => (i % 2 === 0 ? segs.push(p.trim()) : seps.push(p)));
  return { segs, seps };
}

/** النص الجاهز للعرض داخل <bdi dir="rtl">، بأرقام هندية وعلامات RLM. */
export function compoundText(text: string, suffix = ''): string {
  const { segs, seps } = splitCompound(text);
  let out = '';
  segs.forEach((s, i) => {
    out += toArabicDigits(s);
    if (i < seps.length) out += RLM + seps[i];
  });
  return out + suffix;
}

/** أجزاء التاريخ الرقمي: يوم، شهر، سنة. */
export function hijriSegs(iso: ISODate): string[] {
  const h = toHijri(iso);
  return [String(h.d), String(h.m), String(h.y)];
}

export function gregSegs(iso: ISODate): string[] {
  const g = toGreg(iso);
  return [String(g.d), String(g.m), String(g.y)];
}

/** ٢٦/٦/١٤٤٨هـ مكتوبًا بترتيب منطقي (يُعرض اليوم في اليمين). */
export function hijriNumeric(iso: ISODate): string {
  return compoundText(hijriSegs(iso).join('/'), 'هـ');
}

export function gregNumeric(iso: ISODate): string {
  return compoundText(gregSegs(iso).join('/'), 'م');
}

/** ٨ رجب ١٤٤٨هـ */
export function hijriLong(iso: ISODate): string {
  const h = toHijri(iso);
  return `${toArabicDigits(h.d)} ${HIJRI_MONTHS[h.m - 1]} ${toArabicDigits(h.y)}هـ`;
}

/** ١٧ ديسمبر ٢٠٢٦م */
export function gregLong(iso: ISODate): string {
  const g = toGreg(iso);
  return `${toArabicDigits(g.d)} ${GREG_MONTHS[g.m - 1]} ${toArabicDigits(g.y)}م`;
}

/** الخميس ٨ رجب ١٤٤٨هـ */
export function hijriFull(iso: ISODate): string {
  return `${weekdayName(iso)} ${hijriLong(iso)}`;
}
