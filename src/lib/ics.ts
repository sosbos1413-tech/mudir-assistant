// ملف تقويم (ics) لموعد واحد، يُضاف إلى تقويم الجوال فيصل تنبيهه ولو كان التطبيق مغلقًا.
// يُصدَّر أقل ما يلزم: العنوان والوقت والمكان أو الرابط والتنبيه، دون الحضور أو جدول الأعمال
// أو المحضر، لأن تقويم الجوال قد يُزامَن مع حساب خارجي (iCloud أو Google).

import { endMs, startMs } from './events';
import type { EventRec } from './types';

/** تهريب النص وفق RFC 5545. */
export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** 20261217T063000Z */
export function icsTime(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

const enc = new TextEncoder();

/** طيّ السطر عند ٧٥ بايتًا دون قطع حرف عربي، والسطر التالي يبدأ بمسافة. */
export function foldLine(line: string): string {
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = '';
      curBytes = 0;
      limit = 74; // بعد المسافة الأولى
    }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function eventToICS(e: EventRec, now = Date.now()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mudir Assistant//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@mudir-assistant`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(startMs(e))}`,
    `DTEND:${icsTime(endMs(e))}`,
    `SUMMARY:${icsEscape(e.title)}`,
  ];
  const where = e.place?.trim() || e.link?.trim();
  if (where) lines.push(`LOCATION:${icsEscape(where)}`);
  if (e.link?.trim()) lines.push(`URL:${e.link.trim()}`);
  if (e.remindBefore) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, `TRIGGER:-PT${e.remindBefore}M`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/**
 * اسم الملف بحروف لاتينية من تاريخ الموعد ووقته: بعض المتصفحات تُسقط الاسم العربي
 * فيُحفظ الملف دون امتداد ‎.ics‎ ولا يفتحه التقويم. والعنوان العربي داخل الملف.
 */
export function icsFileName(e: EventRec): string {
  const d = new Date(e.startAt);
  const p = (n: number) => String(n).padStart(2, '0');
  return `mawid-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.ics`;
}
