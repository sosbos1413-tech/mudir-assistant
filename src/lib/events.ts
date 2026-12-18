// منطق المواعيد: الترتيب، والتداخل، وأيام الأسبوع والشهر بالتقويمين الهجري والميلادي.

import { toArabicDigits } from './digits';
import { arCount } from './text';
import { addDays, splitDateTime, startOfWeek, type ISODate } from './dates';
import { GREG_MONTHS, HIJRI_MONTHS, gregToISO, hijriMonthLength, hijriToISO, toGreg, toHijri } from './hijri';
import type { EventRec, PrimaryCal } from './types';

export const startMs = (e: Pick<EventRec, 'startAt'>) => new Date(e.startAt).getTime();
export const endMs = (e: Pick<EventRec, 'startAt' | 'durationMin'>) => startMs(e) + e.durationMin * 60000;
export const eventDate = (e: Pick<EventRec, 'startAt'>): ISODate => splitDateTime(e.startAt).date;

export type EventState = 'upcoming' | 'now' | 'ended';

export function eventState(e: Pick<EventRec, 'startAt' | 'durationMin'>, now = Date.now()): EventState {
  if (now < startMs(e)) return 'upcoming';
  if (now < endMs(e)) return 'now';
  return 'ended';
}

export function compareEvents(a: EventRec, b: EventRec): number {
  return startMs(a) - startMs(b) || a.title.localeCompare(b.title, 'ar');
}

/** مواعيد يوم معيّن مرتبة بالوقت. */
export function eventsOn(events: EventRec[], date: ISODate): EventRec[] {
  return events.filter((e) => eventDate(e) === date).sort(compareEvents);
}

/** المواعيد مجمّعة حسب اليوم. */
export function byDate(events: EventRec[]): Map<ISODate, EventRec[]> {
  const m = new Map<ISODate, EventRec[]>();
  for (const e of [...events].sort(compareEvents)) {
    const d = eventDate(e);
    m.set(d, [...(m.get(d) ?? []), e]);
  }
  return m;
}

type Span = Pick<EventRec, 'startAt' | 'durationMin'>;

export function overlaps(a: Span, b: Span): boolean {
  return startMs(a) < endMs(b) && startMs(b) < endMs(a);
}

/** المواعيد التي تتداخل مع موعد (يُستثنى الموعد نفسه عند التعديل). */
export function conflictsWith(span: Span, events: EventRec[], exceptId?: string): EventRec[] {
  return events.filter((e) => e.id !== exceptId && overlaps(span, e)).sort(compareEvents);
}

// ——— الأسبوع والشهر ———

/** أيام الأسبوع من الأحد إلى السبت. */
export function weekDays(date: ISODate): ISODate[] {
  const s = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

export const WEEKDAY_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export interface MonthRef {
  cal: PrimaryCal;
  y: number;
  m: number;
}

export function monthOf(date: ISODate, cal: PrimaryCal): MonthRef {
  const p = cal === 'hijri' ? toHijri(date) : toGreg(date);
  return { cal, y: p.y, m: p.m };
}

export function shiftMonth(ref: MonthRef, n: number): MonthRef {
  const idx = ref.y * 12 + (ref.m - 1) + n;
  return { cal: ref.cal, y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

export function monthLength(ref: MonthRef): number {
  if (ref.cal === 'hijri') return hijriMonthLength(ref.y, ref.m);
  return new Date(ref.y, ref.m, 0).getDate();
}

/** تاريخ يوم معيّن من الشهر (يُقصّ إلى آخر الشهر). */
export function dayOfMonth(ref: MonthRef, day: number): ISODate {
  const d = Math.min(Math.max(1, day), monthLength(ref));
  const iso = ref.cal === 'hijri' ? hijriToISO(ref.y, ref.m, d) : gregToISO(ref.y, ref.m, d);
  if (!iso) throw new Error('تاريخ خارج النطاق');
  return iso;
}

export function dayNum(date: ISODate, cal: PrimaryCal): number {
  return cal === 'hijri' ? toHijri(date).d : toGreg(date).d;
}

/** أسابيع الشهر (من الأحد إلى السبت)، تشمل أيامًا من الشهرين المجاورين لإكمال الأسابيع. */
export function monthGrid(ref: MonthRef): ISODate[][] {
  const first = dayOfMonth(ref, 1);
  const last = dayOfMonth(ref, monthLength(ref));
  const weeks: ISODate[][] = [];
  for (let d = startOfWeek(first); d <= last; d = addDays(d, 7)) weeks.push(weekDays(d));
  return weeks;
}

/** «رجب ١٤٤٨هـ» أو «ديسمبر ٢٠٢٦م» */
export function monthTitle(ref: MonthRef): string {
  return ref.cal === 'hijri'
    ? `${HIJRI_MONTHS[ref.m - 1]} ${toArabicDigits(ref.y)}هـ`
    : `${GREG_MONTHS[ref.m - 1]} ${toArabicDigits(ref.y)}م`;
}

/** الشهر المقابل في التقويم الآخر: «ديسمبر ٢٠٢٦م – يناير ٢٠٢٧م» */
export function otherCalSpan(ref: MonthRef): string {
  const other: PrimaryCal = ref.cal === 'hijri' ? 'greg' : 'hijri';
  const a = monthOf(dayOfMonth(ref, 1), other);
  const b = monthOf(dayOfMonth(ref, monthLength(ref)), other);
  if (a.y === b.y && a.m === b.m) return monthTitle(a);
  return `${monthTitle(a)} – ${monthTitle(b)}`;
}

/** نطاق أيام بالكلمات حتى لا تنقلب الأرقام: «من ٤ إلى ١٠ رجب ١٤٤٨هـ» */
export function rangeTitle(from: ISODate, to: ISODate, cal: PrimaryCal): string {
  const a = cal === 'hijri' ? toHijri(from) : toGreg(from);
  const b = cal === 'hijri' ? toHijri(to) : toGreg(to);
  const names = cal === 'hijri' ? HIJRI_MONTHS : GREG_MONTHS;
  const suf = cal === 'hijri' ? 'هـ' : 'م';
  const n = (x: number) => toArabicDigits(x);
  if (a.y === b.y && a.m === b.m) return `من ${n(a.d)} إلى ${n(b.d)} ${names[b.m - 1]} ${n(b.y)}${suf}`;
  if (a.y === b.y) return `من ${n(a.d)} ${names[a.m - 1]} إلى ${n(b.d)} ${names[b.m - 1]} ${n(b.y)}${suf}`;
  return `من ${n(a.d)} ${names[a.m - 1]} ${n(a.y)}${suf} إلى ${n(b.d)} ${names[b.m - 1]} ${n(b.y)}${suf}`;
}

// ——— التنقل بين الفترات ———

export type CalView = 'day' | 'week' | 'month';

/** ينقل التاريخ المختار يومًا أو أسبوعًا أو شهرًا (في التقويم المعروض). */
export function shiftPeriod(view: CalView, date: ISODate, n: number, cal: PrimaryCal): ISODate {
  if (view === 'day') return addDays(date, n);
  if (view === 'week') return addDays(date, 7 * n);
  const ref = shiftMonth(monthOf(date, cal), n);
  return dayOfMonth(ref, dayNum(date, cal));
}

// ——— الحضور ———

/** يقسم نص الحضور المكتوب بفواصل أو أسطر، ويحذف المكرر. */
export function parseAttendees(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[،,\n؛;]+/)) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

export function attendeesLabel(n: number): string {
  return arCount(n, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصًا');
}
