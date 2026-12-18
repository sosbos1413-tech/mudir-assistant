import { beforeEach, describe, expect, it } from 'vitest';
import { combineDateTime, endOfDayISO, formatTimeRange, relTime } from '../src/lib/dates';
import { get, put, wipeAll } from '../src/lib/db';
import {
  conflictsWith,
  dayOfMonth,
  eventsOn,
  eventState,
  monthGrid,
  monthOf,
  monthTitle,
  otherCalSpan,
  parseAttendees,
  rangeTitle,
  shiftPeriod,
  weekDays,
} from '../src/lib/events';
import { convertDecision, deleteEvent } from '../src/lib/eventStore';
import { eventToICS, foldLine, icsEscape, icsFileName } from '../src/lib/ics';
import { ackReminder, activeReminders, nextChangeAt, snoozeReminder, taskFireAt } from '../src/lib/reminders';
import { addAttachment, attachmentsFor, deleteTask } from '../src/lib/taskStore';
import type { EventRec, Task } from '../src/lib/types';

// الخميس ١٧ ديسمبر ٢٠٢٦م = ٨ رجب ١٤٤٨هـ
const TODAY = '2026-12-17';
const NOW = new Date(2026, 11, 17, 12, 0).getTime();
const at = (hh: string, date = TODAY) => combineDateTime(date, hh);
const MIN = 60000;

let seq = 0;
function ev(over: Partial<EventRec> = {}): EventRec {
  seq++;
  return {
    id: 'e' + seq,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    title: 'اجتماع ' + seq,
    startAt: at('10:00'),
    durationMin: 60,
    attendees: [],
    decisions: [],
    ...over,
  };
}
function task(over: Partial<Task> = {}): Task {
  seq++;
  return {
    id: 't' + seq,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    title: 'مهمة ' + seq,
    assigneeId: null,
    priority: 'normal',
    status: 'new',
    steps: [],
    attachmentIds: [],
    log: [],
    ...over,
  };
}

describe('المواعيد', () => {
  it('حالة الموعد: قادم، جارٍ، انتهى', () => {
    const e = ev({ startAt: at('11:30'), durationMin: 60 });
    expect(eventState(e, NOW - 31 * MIN)).toBe('upcoming');
    expect(eventState(e, NOW)).toBe('now');
    expect(eventState(e, NOW + 31 * MIN)).toBe('ended');
  });

  it('مواعيد اليوم مرتبة، والتداخل يستثني الموعد نفسه', () => {
    const a = ev({ startAt: at('13:00') });
    const b = ev({ startAt: at('09:00'), durationMin: 90 });
    const c = ev({ startAt: at('09:00', '2026-12-18') });
    expect(eventsOn([a, b, c], TODAY).map((e) => e.id)).toEqual([b.id, a.id]);
    const draft = { startAt: at('10:00'), durationMin: 30 };
    expect(conflictsWith(draft, [a, b, c]).map((e) => e.id)).toEqual([b.id]);
    expect(conflictsWith(b, [a, b, c], b.id)).toEqual([]);
    // موعد ينتهي حين يبدأ الآخر لا يُعدّ تداخلًا
    expect(conflictsWith({ startAt: at('10:30'), durationMin: 30 }, [b])).toEqual([]);
  });

  it('مدة الموعد بالكلمات والوقت النسبي', () => {
    expect(formatTimeRange(at('09:30'), 90)).toBe('٩:٣٠ ص – ١١:٠٠ ص');
    expect(relTime(NOW + 20 * MIN, NOW)).toBe('بعد ٢٠ دقيقة');
    expect(relTime(NOW + 5 * MIN, NOW)).toBe('بعد ٥ دقائق');
    expect(relTime(NOW - 2 * 60 * MIN, NOW)).toBe('قبل ساعتين');
    expect(relTime(NOW + 30 * 1000, NOW)).toBe('الآن');
    expect(relTime(NOW + 24 * 60 * MIN, NOW)).toBe('بعد يوم');
  });

  it('الحضور من نص مفصول بفواصل أو أسطر', () => {
    expect(parseAttendees('سالم، نورة\nمدير المالية, سالم ;  ')).toEqual(['سالم', 'نورة', 'مدير المالية']);
  });
});

describe('الأسبوع والشهر بالتقويمين', () => {
  it('الأسبوع من الأحد إلى السبت', () => {
    expect(weekDays(TODAY)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
  });

  it('الشهر الهجري: رجب ١٤٤٨هـ يبدأ الخميس ١٠ ديسمبر', () => {
    const ref = monthOf(TODAY, 'hijri');
    expect(ref).toEqual({ cal: 'hijri', y: 1448, m: 7 });
    expect(monthTitle(ref)).toBe('رجب ١٤٤٨هـ');
    expect(dayOfMonth(ref, 1)).toBe('2026-12-10');
    const grid = monthGrid(ref);
    expect(grid[0][0]).toBe('2026-12-06');
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid.flat()).toContain(dayOfMonth(ref, 29));
    expect(otherCalSpan(ref)).toBe('ديسمبر ٢٠٢٦م – يناير ٢٠٢٧م');
  });

  it('الشهر الميلادي: ديسمبر ٢٠٢٦م في خمسة أسابيع', () => {
    const grid = monthGrid(monthOf(TODAY, 'greg'));
    expect(grid.length).toBe(5);
    expect(grid[0][0]).toBe('2026-11-29');
    expect(grid[4][6]).toBe('2027-01-02');
  });

  it('التنقل بين الفترات يحفظ اليوم ويقصّه إلى آخر الشهر', () => {
    expect(shiftPeriod('day', TODAY, -1, 'hijri')).toBe('2026-12-16');
    expect(shiftPeriod('week', TODAY, 1, 'hijri')).toBe('2026-12-24');
    expect(shiftPeriod('month', '2027-01-31', 1, 'greg')).toBe('2027-02-28');
    // ٨ رجب ← ٨ شعبان
    const next = shiftPeriod('month', TODAY, 1, 'hijri');
    expect(monthOf(next, 'hijri')).toEqual({ cal: 'hijri', y: 1448, m: 8 });
    expect(dayOfMonth(monthOf(next, 'hijri'), 8)).toBe(next);
    // من ذي الحجة إلى محرم من السنة التالية
    expect(monthOf(shiftPeriod('month', dayOfMonth({ cal: 'hijri', y: 1448, m: 12 }, 5), 1, 'hijri'), 'hijri')).toEqual({ cal: 'hijri', y: 1449, m: 1 });
  });

  it('النطاق بالكلمات حتى لا تنقلب الأرقام', () => {
    expect(rangeTitle('2026-12-13', '2026-12-19', 'hijri')).toBe('من ٤ إلى ١٠ رجب ١٤٤٨هـ');
    expect(rangeTitle('2026-12-27', '2027-01-02', 'greg')).toBe('من ٢٧ ديسمبر ٢٠٢٦م إلى ٢ يناير ٢٠٢٧م');
  });
});

describe('التذكيرات', () => {
  it('تذكير المهمة يحين قبل موعدها بالمدة المختارة', () => {
    const soon = task({ dueAt: at('12:30'), remindBefore: 60 });
    const later = task({ dueAt: at('15:00'), remindBefore: 60 });
    const done = task({ dueAt: at('12:30'), remindBefore: 60, status: 'done' });
    const none = task({ dueAt: at('12:30'), remindBefore: null });
    expect(activeReminders([soon, later, done, none], [], NOW).map((r) => r.id)).toEqual([soon.id]);
    expect(nextChangeAt([soon, later], [], NOW)).toBe(new Date(at('14:00')).getTime());
  });

  it('المهمة بلا وقت: يُحسب التذكير من الثامنة صباح يومها', () => {
    const t = task({ dueAt: endOfDayISO(TODAY), allDay: true, remindBefore: 60 });
    expect(taskFireAt(t)).toBe(at('07:00'));
    expect(activeReminders([t], [], NOW)).toHaveLength(1);
  });

  it('المهمة تخرج من التذكيرات بعد يوم من موعدها', () => {
    const t = task({ dueAt: new Date(NOW - 25 * 60 * MIN).toISOString(), remindBefore: 60 });
    expect(activeReminders([t], [], NOW)).toEqual([]);
  });

  it('«تم» يُغلق التذكير، ويعود إن تغيّر الموعد', () => {
    const t = task({ dueAt: at('12:30'), remindBefore: 60 });
    const [r] = activeReminders([t], [], NOW);
    const acked = ackReminder(t, r.fireAt);
    expect(activeReminders([acked], [], NOW)).toEqual([]);
    const moved = { ...acked, dueAt: at('12:45') };
    expect(activeReminders([moved], [], NOW)).toHaveLength(1);
  });

  it('«لاحقًا» يخفي التذكير حتى انتهاء المدة', () => {
    const t = task({ dueAt: at('12:30'), remindBefore: 60 });
    const [r] = activeReminders([t], [], NOW);
    const snoozed = snoozeReminder(t, r.fireAt, 10, NOW);
    expect(activeReminders([snoozed], [], NOW + 9 * MIN)).toEqual([]);
    const [again] = activeReminders([snoozed], [], NOW + 10 * MIN);
    expect(again.key).toBe(r.key);
    // مفتاح إشعار جديد حتى يُشعَر به من جديد بعد انتهاء «لاحقًا»
    expect(again.notifyKey).not.toBe(r.notifyKey);
    expect(nextChangeAt([snoozed], [], NOW)).toBe(NOW + 10 * MIN);
  });

  it('تذكير الاجتماع يبقى حتى نهايته', () => {
    const e = ev({ startAt: at('12:20'), durationMin: 30, remindBefore: 30 });
    expect(activeReminders([], [e], NOW).map((r) => r.route)).toEqual(['events/' + e.id]);
    expect(activeReminders([], [e], NOW + 51 * MIN)).toEqual([]);
    expect(activeReminders([], [ev({ startAt: at('13:00'), remindBefore: 30 })], NOW)).toEqual([]);
  });
});

describe('ملف التقويم ics', () => {
  it('موعد بالتوقيت العالمي مع تنبيه، دون الحضور وجدول الأعمال', () => {
    const e = ev({
      title: 'اجتماع، لجنة; المشاريع',
      startAt: '2026-12-17T07:00:00.000Z',
      durationMin: 90,
      place: 'قاعة الاجتماعات',
      remindBefore: 30,
      attendees: ['سالم'],
      agenda: 'بند سري',
    });
    const ics = eventToICS(e, Date.UTC(2026, 11, 1, 8, 0));
    expect(ics).toContain('DTSTART:20261217T070000Z\r\n');
    expect(ics).toContain('DTEND:20261217T083000Z\r\n');
    expect(ics).toContain('DTSTAMP:20261201T080000Z\r\n');
    expect(ics).toContain('SUMMARY:اجتماع، لجنة\\; المشاريع\r\n');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics).not.toContain('سالم');
    expect(ics).not.toContain('بند سري');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('طيّ الأسطر الطويلة عند ٧٥ بايتًا دون قطع حرف', () => {
    const line = 'SUMMARY:' + 'اجتماع لجنة متابعة المكاتب الخارجية '.repeat(4);
    const folded = foldLine(line);
    const enc = new TextEncoder();
    for (const l of folded.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    expect(icsEscape('أ,ب;ج\nد\\')).toBe('أ\\,ب\\;ج\\nد\\\\');
    expect(icsFileName(ev({ startAt: new Date(2026, 11, 17, 9, 5).toISOString() }))).toBe('mawid-20261217-0905.ics');
  });
});

describe('قرارات الاجتماع', () => {
  beforeEach(async () => {
    await wipeAll();
  });

  it('تحويل القرار إلى مهمة، ثم حذف المهمة يعيده قابلًا للتحويل', async () => {
    const e = await put('events', ev({ decisions: [{ id: 'd1', text: 'إعداد تقرير الزيارة' }] }));
    const fields = { title: '', assigneeId: 's1', dueAt: at('10:00', '2026-12-20'), allDay: false, priority: 'urgent' as const, remindBefore: 60 };
    const t = await convertDecision(e.id, 'd1', fields);
    expect(t).not.toBeNull();
    expect(t!.title).toBe('إعداد تقرير الزيارة');
    expect(t!.source).toEqual({ type: 'event', id: e.id });
    expect(t!.log[0].text).toBe(`أُنشئت من قرار اجتماع: ${e.title}`);
    expect((await get('events', e.id))!.decisions[0].taskId).toBe(t!.id);
    // لا يُحوَّل القرار مرتين
    expect(await convertDecision(e.id, 'd1', fields)).toBeNull();
    await deleteTask(t!.id);
    expect((await get('events', e.id))!.decisions[0].taskId).toBeNull();
  });

  it('حذف الموعد يحذف مرفقاته ويُبقي مهام قراراته', async () => {
    const e = await put('events', ev({ decisions: [{ id: 'd1', text: 'قرار' }] }));
    await addAttachment(e.id, new Blob(['x'], { type: 'application/pdf' }), 'عرض.pdf', 'event');
    expect((await attachmentsFor(e.id))[0].owner).toEqual({ type: 'event', id: e.id });
    const t = await convertDecision(e.id, 'd1', { title: 'قرار', assigneeId: null, dueAt: null, allDay: false, priority: 'normal', remindBefore: 60 });
    expect(t!.remindBefore).toBeNull();
    await deleteEvent(e.id);
    expect(await attachmentsFor(e.id)).toEqual([]);
    expect(await get('tasks', t!.id)).toBeTruthy();
  });
});
