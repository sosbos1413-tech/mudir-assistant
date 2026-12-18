// محرك التذكيرات: يحسب ما حان تذكيره من المهام والمواعيد، دون أي خدمة خارجية.
// التذكير يُطلق في (الموعد − المدة المختارة)، ويبقى ظاهرًا حتى يُغلق بـ«تم»
// أو يُؤجَّل، أو يفقد معناه (انتهى الاجتماع، أو أُنجزت المهمة، أو مضى يوم على موعدها).

import { endMs, startMs } from './events';
import type { EventRec, ReminderState, Task } from './types';

/** المهمة بلا وقت: يُحسب تذكيرها من الثامنة صباح يوم استحقاقها. */
export const ALL_DAY_REF_HOUR = 8;
/** المهمة تبقى في التذكيرات يومًا بعد موعدها، ثم تكفي قائمة «المتأخر». */
const TASK_WINDOW_MS = 24 * 3600_000;

export interface Reminder {
  key: string;
  /** مفتاح الإشعار: يتغيّر بعد كل «لاحقًا» حتى يُشعَر من جديد عند انتهائه */
  notifyKey: string;
  kind: 'task' | 'event';
  id: string;
  title: string;
  /** وقت إطلاق التذكير */
  fireAt: string;
  /** موعد المهمة أو بداية الاجتماع */
  at: string;
  allDay?: boolean;
  route: string;
  demo?: boolean;
}

export const reminderKey = (id: string, fireAt: string) => `${id}@${fireAt}`;

const isOpenTask = (t: Task) => t.status !== 'done' && t.status !== 'cancelled';

/** الوقت المرجعي للمهمة: موعدها، أو الثامنة صباح يومها إن كانت بلا وقت. */
export function taskRefMs(t: Task): number | null {
  if (!t.dueAt) return null;
  const due = new Date(t.dueAt);
  if (!t.allDay) return due.getTime();
  return new Date(due.getFullYear(), due.getMonth(), due.getDate(), ALL_DAY_REF_HOUR, 0, 0, 0).getTime();
}

export function taskFireAt(t: Task): string | null {
  const ref = taskRefMs(t);
  if (ref === null || !t.remindBefore || !isOpenTask(t)) return null;
  return new Date(ref - t.remindBefore * 60000).toISOString();
}

export function eventFireAt(e: EventRec): string | null {
  if (!e.remindBefore) return null;
  return new Date(startMs(e) - e.remindBefore * 60000).toISOString();
}

/** هل التذكير لم يُغلق ولم يؤجَّل إلى ما بعد الآن؟ */
function pending(rec: ReminderState, fireAt: string, now: number): boolean {
  if (rec.remindAck === fireAt) return false;
  if (rec.snooze?.fireAt === fireAt && now < new Date(rec.snooze.until).getTime()) return false;
  return true;
}

interface Candidate {
  rec: Omit<Reminder, 'notifyKey'>;
  state: ReminderState;
  fireMs: number;
  /** بعده لا معنى للتذكير */
  untilMs: number;
}

function candidates(tasks: Task[], events: EventRec[]): Candidate[] {
  const out: Candidate[] = [];
  for (const t of tasks) {
    const fireAt = taskFireAt(t);
    if (!fireAt || !t.dueAt) continue;
    out.push({
      rec: {
        key: reminderKey(t.id, fireAt),
        kind: 'task',
        id: t.id,
        title: t.title,
        fireAt,
        at: t.dueAt,
        allDay: !!t.allDay,
        route: 'tasks/' + t.id,
        demo: t.demo,
      },
      state: t,
      fireMs: new Date(fireAt).getTime(),
      untilMs: new Date(t.dueAt).getTime() + TASK_WINDOW_MS,
    });
  }
  for (const e of events) {
    const fireAt = eventFireAt(e);
    if (!fireAt) continue;
    out.push({
      rec: { key: reminderKey(e.id, fireAt), kind: 'event', id: e.id, title: e.title, fireAt, at: e.startAt, route: 'events/' + e.id, demo: e.demo },
      state: e,
      fireMs: new Date(fireAt).getTime(),
      untilMs: endMs(e),
    });
  }
  return out;
}

/** التذكيرات الظاهرة الآن، الأقرب موعدًا أولًا. */
export function activeReminders(tasks: Task[], events: EventRec[], now = Date.now()): Reminder[] {
  return candidates(tasks, events)
    .filter((c) => c.fireMs <= now && now < c.untilMs && pending(c.state, c.rec.fireAt, now))
    .map((c) => {
      const sn = c.state.snooze?.fireAt === c.rec.fireAt ? c.state.snooze.until : null;
      return { ...c.rec, notifyKey: sn ? `${c.rec.key}~${sn}` : c.rec.key };
    })
    .sort((a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title, 'ar'));
}

/** أقرب وقت يتغيّر فيه شيء (تذكير يحين، أو تأجيل ينتهي، أو تذكير يفقد معناه). */
export function nextChangeAt(tasks: Task[], events: EventRec[], now = Date.now()): number | null {
  let next: number | null = null;
  const consider = (ms: number) => {
    if (ms > now && (next === null || ms < next)) next = ms;
  };
  for (const c of candidates(tasks, events)) {
    if (c.state.remindAck === c.rec.fireAt) continue;
    consider(c.fireMs);
    consider(c.untilMs);
    if (c.state.snooze?.fireAt === c.rec.fireAt) consider(new Date(c.state.snooze.until).getTime());
  }
  return next;
}

/** «تم»: يُغلق هذا التذكير؛ ويعود وحده إن تغيّر الموعد أو مدة التذكير. */
export function ackReminder<T extends ReminderState>(rec: T, fireAt: string): T {
  return { ...rec, remindAck: fireAt, snooze: null };
}

/** «ذكّرني لاحقًا» بعد عدد من الدقائق. */
export function snoozeReminder<T extends ReminderState>(rec: T, fireAt: string, minutes: number, now = Date.now()): T {
  return { ...rec, snooze: { fireAt, until: new Date(now + minutes * 60000).toISOString() } };
}
