import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, combineDateTime, endOfDayISO, splitDateTime } from '../src/lib/dates';
import { all, get, put, wipeAll } from '../src/lib/db';
import { serializeBackup, parseBackup, restoreBackup } from '../src/lib/backup';
import {
  activeFilterCount,
  allStepsDone,
  compareTasks,
  describeEdit,
  EMPTY_FILTER,
  inTab,
  isOverdue,
  matchesFilter,
  matchesQuery,
  normalizeAr,
  normalizeTxnNo,
  postpone,
  progress,
  setStatus,
  toggleStep,
} from '../src/lib/tasks';
import {
  addAttachment,
  attachmentsFor,
  deleteTask,
  removeAttachment,
  saveTask,
  sweepOrphanAttachments,
  updateTask,
} from '../src/lib/taskStore';
import type { Task } from '../src/lib/types';

// الخميس ١٧ ديسمبر ٢٠٢٦ (الأسبوع من الأحد ١٣ إلى السبت ١٩)
const TODAY = '2026-12-17';
const NOW = new Date(2026, 11, 17, 12, 0).getTime();

let seq = 0;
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

const ctx = {
  officeName: (id: string | null | undefined) => (id === 'o1' ? 'جزر القمر' : ''),
  staffName: (id: string | null | undefined) => (id === 's1' ? 'سالم الباحث' : 'أنا'),
};

describe('نسبة الإنجاز', () => {
  it('تُحسب من الخطوات، والمنجزة ١٠٠٪', () => {
    const t = task({
      steps: [
        { id: 'a', text: 'أ', done: true },
        { id: 'b', text: 'ب', done: false },
        { id: 'c', text: 'ج', done: true },
      ],
    });
    expect(progress(t)).toEqual({ done: 2, total: 3, pct: 67 });
    expect(progress(task()).pct).toBe(0);
    expect(progress({ ...t, status: 'done' }).pct).toBe(100);
    expect(allStepsDone(t)).toBe(false);
    expect(allStepsDone(toggleStep(t, 'b'))).toBe(true);
  });

  it('تأشير أول خطوة ينقل المهمة الجديدة إلى «قيد التنفيذ» ويُسجَّل', () => {
    const t = task({ steps: [{ id: 'a', text: 'قراءة الخطاب', done: false }] });
    const n = toggleStep(t, 'a', '2026-12-17T09:00:00.000Z');
    expect(n.status).toBe('doing');
    expect(n.log.map((l) => l.text)).toEqual(['أُنجزت خطوة: قراءة الخطاب', 'الحالة: قيد التنفيذ']);
    expect(t.steps[0].done).toBe(false); // لا تعديل على الأصل
  });
});

describe('التبويبات', () => {
  const dueToday = task({ dueAt: combineDateTime(TODAY, '15:00') });
  const dueTodayPassed = task({ dueAt: combineDateTime(TODAY, '09:00') });
  const dueSat = task({ dueAt: endOfDayISO('2026-12-19'), allDay: true });
  const dueNextWeek = task({ dueAt: endOfDayISO('2026-12-21'), allDay: true });
  const lastMonday = task({ dueAt: endOfDayISO('2026-12-14'), allDay: true });
  const noDue = task();
  const doneToday = task({ dueAt: combineDateTime(TODAY, '10:00'), status: 'done' });
  const list = [dueToday, dueTodayPassed, dueSat, dueNextWeek, lastMonday, noDue, doneToday];
  const ids = (tab: Parameters<typeof inTab>[1]) => list.filter((t) => inTab(t, tab, TODAY, NOW)).map((t) => t.id);

  it('اليوم وهذا الأسبوع والمتأخر والكل', () => {
    expect(ids('today')).toEqual([dueToday.id, dueTodayPassed.id]);
    expect(ids('week')).toEqual([dueToday.id, dueTodayPassed.id, dueSat.id, lastMonday.id]);
    expect(ids('overdue')).toEqual([dueTodayPassed.id, lastMonday.id]);
    expect(ids('all')).toEqual([dueToday.id, dueTodayPassed.id, dueSat.id, dueNextWeek.id, lastMonday.id, noDue.id]);
  });

  it('مهمة بلا وقت لا تتأخر قبل نهاية يومها', () => {
    const allDayToday = task({ dueAt: endOfDayISO(TODAY), allDay: true });
    expect(isOverdue(allDayToday, NOW)).toBe(false);
  });

  it('الترتيب: الأقرب موعدًا ثم الأعلى أولوية، وبلا موعد في الآخر', () => {
    const a = task({ dueAt: endOfDayISO(TODAY), priority: 'normal' });
    const b = task({ dueAt: endOfDayISO(TODAY), priority: 'urgent2' });
    const c = task({ dueAt: combineDateTime(TODAY, '08:00') });
    const d = task({ priority: 'urgent2' });
    expect([a, d, b, c].sort(compareTasks).map((t) => t.id)).toEqual([c.id, b.id, a.id, d.id]);
  });
});

describe('البحث والفلترة', () => {
  const t = task({
    title: 'الرد على خطاب مكتب جزر القمر',
    txnNo: '308/455/48',
    officeId: 'o1',
    assigneeId: 's1',
    priority: 'urgent',
    steps: [{ id: 'x', text: 'مراجعة الميزانية', done: false }],
  });

  it('برقم المعاملة بأي أرقام وأي فاصل', () => {
    expect(matchesQuery(t, '308/455', ctx)).toBe(true);
    expect(matchesQuery(t, '٣٠٨/٤٥٥/٤٨', ctx)).toBe(true);
    expect(matchesQuery(t, '308-455', ctx)).toBe(true);
    expect(matchesQuery(t, '455/48', ctx)).toBe(true);
    expect(matchesQuery(t, '309', ctx)).toBe(false);
  });

  it('بالكلمات مع توحيد الهمزات والتاء المربوطة، وفي الجهة والمسؤول والخطوات', () => {
    expect(matchesQuery(t, 'خطاب القمر', ctx)).toBe(true);
    expect(matchesQuery(t, 'الميزانيه', ctx)).toBe(true);
    expect(matchesQuery(t, 'سالم', ctx)).toBe(true);
    expect(matchesQuery(t, 'خطاب مصر', ctx)).toBe(false);
    expect(normalizeAr('إعتماد  الخُطّة')).toBe('اعتماد الخطه');
  });

  it('الفلترة حسب الجهة والمسؤول والأولوية', () => {
    expect(matchesFilter(t, EMPTY_FILTER)).toBe(true);
    expect(matchesFilter(t, { ...EMPTY_FILTER, officeId: 'o1' })).toBe(true);
    expect(matchesFilter(t, { ...EMPTY_FILTER, officeId: 'none' })).toBe(false);
    expect(matchesFilter(task(), { ...EMPTY_FILTER, officeId: 'none' })).toBe(true);
    expect(matchesFilter(t, { ...EMPTY_FILTER, assignee: 'me' })).toBe(false);
    expect(matchesFilter(task(), { ...EMPTY_FILTER, assignee: 'me' })).toBe(true);
    expect(matchesFilter(t, { ...EMPTY_FILTER, assignee: 's1', priority: 'urgent' })).toBe(true);
    expect(matchesFilter(t, { ...EMPTY_FILTER, priority: 'normal' })).toBe(false);
    expect(activeFilterCount({ officeId: 'o1', assignee: '', priority: 'urgent' })).toBe(2);
  });

  it('رقم المعاملة يُخزَّن بأرقام لاتينية وفاصل موحد', () => {
    expect(normalizeTxnNo(' ٣٠٨ / ٤٥٥ - ٤٨ ')).toBe('308/455/48');
    expect(normalizeTxnNo('12\\7')).toBe('12/7');
  });
});

describe('الحالة والتأجيل', () => {
  it('الإنجاز يسجل وقته، وإعادة الفتح تمسحه', () => {
    const t = task();
    const d = setStatus(t, 'done', '2026-12-17T10:00:00.000Z');
    expect(d.doneAt).toBe('2026-12-17T10:00:00.000Z');
    expect(d.log.at(-1)!.text).toBe('أُنجزت المهمة');
    const r = setStatus(d, 'doing', '2026-12-17T11:00:00.000Z');
    expect(r.doneAt).toBeNull();
    expect(r.log.at(-1)!.text).toBe('أُعيد فتحها: قيد التنفيذ');
    expect(setStatus(r, 'doing')).toBe(r);
  });

  it('التأجيل يحافظ على الوقت، ويسجل التاريخ الجديد', () => {
    const timed = task({ dueAt: combineDateTime(TODAY, '09:30') });
    const p = postpone(timed, addDays(TODAY, 1));
    expect(splitDateTime(p.dueAt!)).toEqual({ date: '2026-12-18', time: '09:30' });
    expect(p.allDay).toBe(false);
    expect(p.log.at(-1)).toMatchObject({ text: 'أُجّلت إلى', date: '2026-12-18' });

    const none = postpone(task(), '2026-12-20');
    expect(none.allDay).toBe(true);
    expect(splitDateTime(none.dueAt!).date).toBe('2026-12-20');
  });

  it('وصف التعديل للسجل', () => {
    const t = task({ title: 'أ' });
    expect(describeEdit(t, { ...t, title: 'ب', priority: 'urgent' })).toEqual(['العنوان', 'الأولوية']);
    expect(describeEdit(t, { ...t })).toEqual([]);
  });
});

describe('حفظ المهام ومرفقاتها', () => {
  beforeEach(async () => {
    await wipeAll();
  });

  it('حالة التوجيه تتبع حالة مهمته', async () => {
    const d = await put('directives', { text: 'جهّز التقرير', date: TODAY, staffId: 's1', status: 'open', taskId: null });
    const t = await saveTask(task({ source: { type: 'directive', id: d.id } }));
    expect((await get('directives', d.id))!.taskId).toBe(t.id);
    const r = await updateTask(t.id, (x) => setStatus(x, 'done'));
    expect((await get('directives', d.id))!.status).toBe('done');
    // التراجع يعيد الحالة السابقة
    await saveTask(r!.prev);
    expect((await get('tasks', t.id))!.status).toBe('new');
    expect((await get('directives', d.id))!.status).toBe('open');
    await updateTask(t.id, (x) => setStatus(x, 'cancelled'));
    expect((await get('directives', d.id))!.status).toBe('cancelled');
    await deleteTask(t.id);
    expect((await get('directives', d.id))!.taskId).toBeNull();
  });

  it('المرفقات تُضاف وتُحذف مع المهمة، واليتيمة تُنظَّف', async () => {
    const t = await saveTask(task());
    const a = await addAttachment(t.id, new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'خطاب.pdf');
    let saved = (await get('tasks', t.id))!;
    expect(saved.attachmentIds).toEqual([a.id]);
    expect(saved.log.at(-1)!.text).toBe('أُضيف مرفق: خطاب.pdf');
    expect((await attachmentsFor(t.id)).map((x) => x.name)).toEqual(['خطاب.pdf']);

    await removeAttachment(a);
    saved = (await get('tasks', t.id))!;
    expect(saved.attachmentIds).toEqual([]);

    // مرفق لمهمة جديدة لم تُحفظ: يبقى حتى التنظيف
    await addAttachment('draft-id', new Blob(['x'], { type: 'image/jpeg' }), 'صورة.jpg');
    const b = await addAttachment(t.id, new Blob(['y'], { type: 'image/jpeg' }), 'صورة2.jpg');
    expect(await sweepOrphanAttachments()).toBe(1);
    expect((await all('attachments')).map((x) => x.id)).toEqual([b.id]);

    await deleteTask(t.id);
    expect(await all('attachments')).toHaveLength(0);
  });

  it('المهمة ومرفقها يعبران النسخة الاحتياطية', async () => {
    const t = await saveTask(task({ txnNo: '308/455/48', steps: [{ id: 's', text: 'خطوة', done: true }] }));
    await addAttachment(t.id, new Blob([new Uint8Array([9, 8, 7])], { type: 'image/jpeg' }), 'م.jpg');
    const text = await serializeBackup();
    await wipeAll();
    await restoreBackup(await parseBackup(text), 'replace');
    const back = (await get('tasks', t.id))!;
    expect(back.txnNo).toBe('308/455/48');
    expect(back.steps[0].done).toBe(true);
    const atts = await attachmentsFor(t.id);
    expect(atts).toHaveLength(1);
    expect([...new Uint8Array(await atts[0].blob.arrayBuffer())]).toEqual([9, 8, 7]);
  });
});
