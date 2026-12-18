// القيم الافتراضية والأمثلة. الأمثلة موسومة demo:true وتُحذف دفعة واحدة.
// كل قسم يُزرع مرة واحدة فقط، فلا تعود الأمثلة بعد حذفها.

import { addDays, combineDateTime, endOfDayISO, todayISO } from './dates';
import { all, getSettings, newId, openAppDB, emitChange, putMany, saveSettings } from './db';
import { sweepOrphanAttachments } from './taskStore';
import { DATA_STORES, type EventRec, type Office, type Staff, type Task } from './types';

export const DEFAULT_OFFICES = [
  'السودان',
  'تشاد',
  'مصر',
  'جزر القمر',
  'السنغال',
  'تنزانيا',
  'الصومال',
  'جيبوتي',
  'الإدارات الداخلية',
];

type NewRec<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'>;

const SEEDERS: Record<string, () => Promise<void>> = {
  async offices() {
    const recs: NewRec<Office>[] = DEFAULT_OFFICES.map((name, i) => ({ name, order: i, archived: false }));
    await putMany('offices', recs);
  },
  async staff() {
    const recs: NewRec<Staff>[] = [
      { name: 'مثال: سالم الباحث', title: 'باحث', phone: '0500000001', active: true, demo: true },
      { name: 'مثال: نورة المنسقة', title: 'منسقة', phone: '0500000002', active: true, demo: true },
    ];
    await putMany('staff', recs);
  },
  async tasks() {
    const today = todayISO();
    const offices = await all('offices');
    const officeId = (name: string) => offices.find((o) => o.name === name)?.id ?? null;
    // ترتيب ثابت: ترتيب المخزن يتبع المعرّف العشوائي، فيتغيّر المسؤول من تثبيت لآخر
    const demoStaff = (await all('staff'))
      .filter((s) => s.demo && s.active)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const ago = (days: number, hh: string) => combineDateTime(addDays(today, -days), hh);
    const step = (text: string, done: boolean) => ({ id: newId(), text, done });
    const recs: NewRec<Task>[] = [
      {
        title: 'مثال: الرد على خطاب مكتب السودان بشأن ميزانية الربع القادم',
        txnNo: '308/455/48',
        txnDate: addDays(today, -3),
        officeId: officeId('السودان'),
        action: 'إعداد مسودة الرد ومراجعة الأرقام، ثم عرضها للتوقيع.',
        assigneeId: demoStaff[0]?.id ?? null,
        dueAt: combineDateTime(addDays(today, 1), '10:00'),
        allDay: false,
        remindBefore: 60,
        priority: 'urgent',
        status: 'doing',
        steps: [
          step('قراءة خطاب المكتب ومرفقاته', true),
          step('إعداد مسودة الرد', true),
          step('مراجعة الأرقام مع الإدارة المالية', false),
          step('عرض الرد للتوقيع', false),
        ],
        notes: 'مثال توضيحي؛ يُحذف من الإعدادات ← بيانات الأمثلة.',
        attachmentIds: [],
        log: [
          { at: ago(3, '09:15'), text: 'أُنشئت المهمة' },
          { at: ago(2, '11:40'), text: 'أُنجزت خطوة: قراءة خطاب المكتب ومرفقاته' },
          { at: ago(2, '11:40'), text: 'الحالة: قيد التنفيذ' },
          { at: ago(1, '13:05'), text: 'أُنجزت خطوة: إعداد مسودة الرد' },
        ],
        source: null,
        doneAt: null,
        demo: true,
      },
      {
        title: 'مثال: اعتماد خطة زيارة مكتب تشاد',
        officeId: officeId('تشاد'),
        action: 'مراجعة الخطة المقترحة واعتمادها، أو إعادتها بملاحظات.',
        assigneeId: null,
        dueAt: endOfDayISO(addDays(today, -1)),
        allDay: true,
        remindBefore: null,
        priority: 'urgent2',
        status: 'waitingMe',
        steps: [step('قراءة الخطة المقترحة', false), step('تحديد الوفد وموعد الزيارة', false)],
        attachmentIds: [],
        log: [
          { at: ago(5, '10:00'), text: 'أُنشئت المهمة' },
          { at: ago(4, '12:30'), text: 'الحالة: بانتظار قراري' },
        ],
        source: null,
        doneAt: null,
        demo: true,
      },
    ];
    await putMany('tasks', recs);
  },
  async events() {
    const today = todayISO();
    const staff = (await all('staff')).filter((s) => s.demo).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const names = staff.map((s) => s.name);
    const recs: NewRec<EventRec>[] = [
      {
        title: 'مثال: اجتماع لجنة متابعة المكاتب الخارجية',
        startAt: combineDateTime(addDays(today, 1), '09:30'),
        durationMin: 90,
        place: 'قاعة الاجتماعات، الدور الثالث',
        attendees: [...names, 'مدير الشؤون المالية'],
        agenda: 'مراجعة تقارير المكاتب للربع الثالث\nميزانية الربع القادم\nخطة زيارة مكتب تشاد',
        bring: 'تقرير الربع الثالث، وجدول الميزانية المقترحة',
        remindBefore: 30,
        decisions: [],
        demo: true,
      },
      {
        title: 'مثال: لقاء وفد مكتب جيبوتي',
        startAt: combineDateTime(addDays(today, -2), '11:00'),
        durationMin: 60,
        place: 'مكتب المدير',
        attendees: ['رئيس مكتب جيبوتي', ...names.slice(0, 1)],
        agenda: 'احتياجات المكتب للعام القادم',
        remindBefore: 30,
        minutes:
          'عرض الوفد احتياجات المكتب من الكوادر والتجهيزات، واتُّفق على دراسة الطلب ضمن ميزانية العام القادم.\nمثال توضيحي؛ يُحذف من الإعدادات ← بيانات الأمثلة.',
        decisions: [
          { id: newId(), text: 'إعداد دراسة باحتياجات مكتب جيبوتي من الكوادر', taskId: null },
          { id: newId(), text: 'الرد على الوفد خلال أسبوعين', taskId: null },
        ],
        demo: true,
      },
    ];
    await putMany('events', recs);
  },
};

/** حذف المدير الأمثلة سابقًا؟ (فلا تُضاف أمثلة الأقسام الجديدة) */
async function demosCleared(seeded: Record<string, boolean>): Promise<boolean> {
  if (seeded.demoCleared) return true;
  if (!seeded.staff) return false;
  return !(await all('staff')).some((s) => s.demo);
}

/** أقسام كل ما يُزرع فيها أمثلة (لا قيم افتراضية). */
const DEMO_ONLY = new Set(['staff', 'tasks', 'events']);

export async function seedIfNeeded(): Promise<void> {
  const s = await getSettings();
  const seeded = { ...s.seeded };
  let changed = false;
  const cleared = await demosCleared(seeded);
  for (const [section, seed] of Object.entries(SEEDERS)) {
    if (seeded[section]) continue;
    if (!(cleared && DEMO_ONLY.has(section))) await seed();
    seeded[section] = true;
    changed = true;
  }
  if (changed) await saveSettings({ seeded });
}

export async function countDemo(): Promise<number> {
  let n = 0;
  for (const name of DATA_STORES) {
    n += ((await all(name)) as { demo?: boolean }[]).filter((r) => r.demo).length;
  }
  return n;
}

export async function deleteDemo(): Promise<number> {
  const db = await openAppDB();
  let n = 0;
  for (const name of DATA_STORES) {
    const tx = db.transaction(name, 'readwrite');
    let cursor = await tx.store.openCursor();
    while (cursor) {
      if ((cursor.value as { demo?: boolean }).demo) {
        await cursor.delete();
        n++;
      }
      cursor = await cursor.continue();
    }
    await tx.done;
  }
  emitChange(...DATA_STORES);
  await sweepOrphanAttachments();
  const s = await getSettings();
  await saveSettings({ seeded: { ...s.seeded, demoCleared: true } });
  return n;
}
