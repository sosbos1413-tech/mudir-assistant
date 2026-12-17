// القيم الافتراضية والأمثلة. الأمثلة موسومة demo:true وتُحذف دفعة واحدة.
// كل قسم يُزرع مرة واحدة فقط، فلا تعود الأمثلة بعد حذفها.

import { all, getSettings, openAppDB, emitChange, putMany, saveSettings } from './db';
import { DATA_STORES, type Office, type Staff } from './types';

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
};

export async function seedIfNeeded(): Promise<void> {
  const s = await getSettings();
  const seeded = { ...s.seeded };
  let changed = false;
  for (const [section, seed] of Object.entries(SEEDERS)) {
    if (seeded[section]) continue;
    await seed();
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
  return n;
}
