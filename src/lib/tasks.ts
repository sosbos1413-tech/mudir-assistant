// منطق المهام: الحالة، ونسبة الإنجاز، والتبويبات، والبحث، والفلترة، والتأجيل.
// دوال خالصة لا تلمس قاعدة البيانات، حتى تُختبر وحدها.

import {
  combineDateTime,
  endOfDayISO,
  endOfWeek,
  splitDateTime,
  startOfWeek,
  todayISO,
  type ISODate,
} from './dates';
import { toLatinDigits } from './digits';
import { STATUS_LABEL, type LogEntry, type Priority, type Task, type TaskStatus } from './types';

export const STATUS_ORDER: TaskStatus[] = ['new', 'doing', 'waitingParty', 'waitingMe', 'done', 'cancelled'];
export const PRIORITY_ORDER: Priority[] = ['urgent2', 'urgent', 'normal'];

export const isOpen = (t: Task) => t.status !== 'done' && t.status !== 'cancelled';

export function dueDate(t: Task): ISODate | null {
  return t.dueAt ? splitDateTime(t.dueAt).date : null;
}

export function isOverdue(t: Task, now: number = Date.now()): boolean {
  return isOpen(t) && !!t.dueAt && new Date(t.dueAt).getTime() < now;
}

export interface Progress {
  done: number;
  total: number;
  /** ٠–١٠٠. المهمة المنجزة ١٠٠٪ ولو بقيت خطوات غير مؤشَّرة. */
  pct: number;
}

/** نسبة الإنجاز من خطوات التنفيذ. */
export function progress(t: Task): Progress {
  const total = t.steps.length;
  const done = t.steps.filter((s) => s.done).length;
  const pct = t.status === 'done' ? 100 : total ? Math.round((done * 100) / total) : 0;
  return { done, total, pct };
}

// ——— التبويبات ———

export type TaskTab = 'today' | 'week' | 'overdue' | 'all';

export const TAB_LABEL: Record<TaskTab, string> = {
  today: 'اليوم',
  week: 'هذا الأسبوع',
  overdue: 'المتأخر',
  all: 'الكل',
};

/** التبويبات تعرض المفتوح وحده؛ المنجز والملغى يظهران في «الكل» عند طلبهما. */
export function inTab(t: Task, tab: TaskTab, today: ISODate = todayISO(), now: number = Date.now()): boolean {
  if (!isOpen(t)) return false;
  const d = dueDate(t);
  switch (tab) {
    case 'today':
      return d === today;
    case 'week':
      return !!d && d >= startOfWeek(today) && d <= endOfWeek(today);
    case 'overdue':
      return isOverdue(t, now);
    default:
      return true;
  }
}

const prioRank = (p: Priority) => PRIORITY_ORDER.indexOf(p);

/** الأقرب موعدًا أولًا، وما بلا موعد في الآخر، ثم الأعلى أولوية. */
export function compareTasks(a: Task, b: Task): number {
  const da = a.dueAt ?? '9999';
  const db = b.dueAt ?? '9999';
  if (da !== db) return da < db ? -1 : 1;
  const p = prioRank(a.priority) - prioRank(b.priority);
  if (p) return p;
  return b.createdAt.localeCompare(a.createdAt);
}

/** المنجز والملغى: الأحدث أولًا. */
export function compareClosed(a: Task, b: Task): number {
  return (b.doneAt ?? b.updatedAt).localeCompare(a.doneAt ?? a.updatedAt);
}

// ——— الفلترة ———

export interface TaskFilter {
  /** '' الكل، 'none' بلا جهة، أو معرّف الجهة */
  officeId: string;
  /** '' الكل، 'me' المدير، أو معرّف الموظف */
  assignee: string;
  priority: Priority | '';
}

export const EMPTY_FILTER: TaskFilter = { officeId: '', assignee: '', priority: '' };

export function activeFilterCount(f: TaskFilter): number {
  return (f.officeId ? 1 : 0) + (f.assignee ? 1 : 0) + (f.priority ? 1 : 0);
}

export function matchesFilter(t: Task, f: TaskFilter): boolean {
  if (f.officeId === 'none' ? !!t.officeId : f.officeId && t.officeId !== f.officeId) return false;
  if (f.assignee === 'me' ? t.assigneeId !== null : f.assignee && t.assigneeId !== f.assignee) return false;
  if (f.priority && t.priority !== f.priority) return false;
  return true;
}

// ——— البحث ———

/** توحيد النص العربي للبحث: الأرقام لاتينية، بلا تشكيل، وتوحيد الألف والياء والتاء المربوطة. */
export function normalizeAr(s: string): string {
  return toLatinDigits(s)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200E\u200F]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/(\d)\s*[\\\-–_.]\s*(?=\d)/g, '$1/')
    .replace(/(\d)\s*\/\s*(?=\d)/g, '$1/')
    .replace(/\s+/g, ' ')
    .trim();
}

/** رقم المعاملة للتخزين: أرقام لاتينية وفاصل «/» موحد. */
export function normalizeTxnNo(s: string): string {
  return toLatinDigits(s)
    .replace(/[\u200E\u200F]/g, '')
    .trim()
    .replace(/\s*[\\\-–_.\/]\s*/g, '/')
    .replace(/\s+/g, ' ');
}

export interface SearchContext {
  officeName: (id: string | null | undefined) => string;
  staffName: (id: string | null | undefined) => string;
}

/** كل كلمة في البحث يجب أن تظهر في المهمة: العنوان، أو رقم المعاملة، أو الإجراء، أو الملاحظات، أو الخطوات، أو الجهة، أو المسؤول. */
export function matchesQuery(t: Task, query: string, ctx: SearchContext): boolean {
  const q = normalizeAr(query);
  if (!q) return true;
  const hay = normalizeAr(
    [
      t.title,
      t.txnNo ?? '',
      t.action ?? '',
      t.notes ?? '',
      ...t.steps.map((s) => s.text),
      ctx.officeName(t.officeId),
      ctx.staffName(t.assigneeId),
    ].join('\n'),
  );
  return q.split(' ').every((w) => hay.includes(w));
}

// ——— التعديلات (تُرجع نسخة جديدة مع سطر في السجل) ———

const entry = (text: string, now: string, date?: ISODate): LogEntry => (date ? { at: now, text, date } : { at: now, text });

export function withLog(t: Task, text: string, now: string, date?: ISODate): Task {
  return { ...t, log: [...t.log, entry(text, now, date)] };
}

export function setStatus(t: Task, status: TaskStatus, now: string = new Date().toISOString()): Task {
  if (t.status === status) return t;
  const text =
    status === 'done'
      ? 'أُنجزت المهمة'
      : status === 'cancelled'
        ? 'أُلغيت المهمة'
        : !isOpen(t)
          ? `أُعيد فتحها: ${STATUS_LABEL[status]}`
          : `الحالة: ${STATUS_LABEL[status]}`;
  return withLog({ ...t, status, doneAt: status === 'done' ? now : null }, text, now);
}

/** تأجيل الموعد النهائي إلى يوم آخر، مع الإبقاء على الوقت إن كان محددًا. */
export function postpone(t: Task, date: ISODate, now: string = new Date().toISOString()): Task {
  const timed = !!t.dueAt && !t.allDay;
  const dueAt = timed ? combineDateTime(date, splitDateTime(t.dueAt!).time) : endOfDayISO(date);
  return withLog({ ...t, dueAt, allDay: !timed }, 'أُجّلت إلى', now, date);
}

/** تأشير خطوة أو إلغاء تأشيرها. أول خطوة تُنجز تنقل المهمة الجديدة إلى «قيد التنفيذ». */
export function toggleStep(t: Task, stepId: string, now: string = new Date().toISOString()): Task {
  const step = t.steps.find((s) => s.id === stepId);
  if (!step) return t;
  const done = !step.done;
  let next: Task = { ...t, steps: t.steps.map((s) => (s.id === stepId ? { ...s, done } : s)) };
  next = withLog(next, `${done ? 'أُنجزت خطوة' : 'أُلغي تأشير خطوة'}: ${step.text}`, now);
  if (done && next.status === 'new') next = setStatus(next, 'doing', now);
  return next;
}

/** هل اكتملت كل الخطوات والمهمة ما زالت مفتوحة؟ */
export function allStepsDone(t: Task): boolean {
  return isOpen(t) && t.steps.length > 0 && t.steps.every((s) => s.done);
}

/** وصف ما تغيّر عند تعديل المهمة، لسجل التحديثات. */
export function describeEdit(prev: Task, next: Task): string[] {
  const out: string[] = [];
  if (prev.title !== next.title) out.push('العنوان');
  if ((prev.action ?? '') !== (next.action ?? '')) out.push('الإجراء المطلوب');
  if ((prev.txnNo ?? '') !== (next.txnNo ?? '') || (prev.txnDate ?? null) !== (next.txnDate ?? null)) out.push('المعاملة');
  if ((prev.officeId ?? null) !== (next.officeId ?? null)) out.push('الجهة');
  if (prev.assigneeId !== next.assigneeId) out.push('المسؤول');
  if ((prev.dueAt ?? null) !== (next.dueAt ?? null)) out.push('الموعد النهائي');
  if ((prev.remindBefore ?? null) !== (next.remindBefore ?? null)) out.push('التذكير');
  if (prev.priority !== next.priority) out.push('الأولوية');
  if (JSON.stringify(prev.steps) !== JSON.stringify(next.steps)) out.push('الخطوات');
  if ((prev.notes ?? '') !== (next.notes ?? '')) out.push('الملاحظات');
  return out;
}
