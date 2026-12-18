// قاعدة البيانات على الجهاز (IndexedDB). لا شيء يغادر الجوال.

import { openDB, deleteDB, type IDBPDatabase } from 'idb';
import { DATA_STORES, type Settings, type StoreMap, type StoreName } from './types';

export const DB_NAME = 'mudir-assistant';
export const DB_VERSION = 1;

type IndexSpec = [name: string, keyPath: string];

const INDEXES: Record<StoreName, IndexSpec[]> = {
  settings: [],
  offices: [['order', 'order']],
  staff: [['name', 'name']],
  tasks: [
    ['status', 'status'],
    ['dueAt', 'dueAt'],
    ['assigneeId', 'assigneeId'],
    ['officeId', 'officeId'],
    ['txnNo', 'txnNo'],
  ],
  events: [['startAt', 'startAt']],
  directives: [
    ['staffId', 'staffId'],
    ['date', 'date'],
  ],
  followups: [
    ['staffId', 'staffId'],
    ['remindAt', 'remindAt'],
  ],
  transactions: [
    ['no', 'no'],
    ['date', 'date'],
    ['officeId', 'officeId'],
  ],
  notes: [['createdAt', 'createdAt']],
  contacts: [['group', 'group']],
  attachments: [['ownerId', 'owner.id']],
};

let dbPromise: Promise<IDBPDatabase> | null = null;

export function openAppDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // الإصدار ١: إنشاء كل المخازن. الإصدارات اللاحقة تضيف ترحيلها هنا.
        if (oldVersion < 1) {
          for (const name of ['settings', ...DATA_STORES] as StoreName[]) {
            const store = db.createObjectStore(name, { keyPath: 'id' });
            for (const [idx, path] of INDEXES[name]) store.createIndex(idx, path);
          }
        }
      },
      blocking() {
        // نسخة أحدث فُتحت في مكان آخر: أغلق لتسمح بالترقية.
        dbPromise?.then((db) => db.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

// ——— الإشعار بالتغييرات حتى تتحدث الشاشات تلقائيًا ———

type ChangeListener = (stores: Set<StoreName>) => void;
const listeners = new Set<ChangeListener>();

export function onChange(cb: ChangeListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function emitChange(...stores: StoreName[]) {
  const set = new Set(stores);
  listeners.forEach((l) => l(set));
}

// ——— أدوات عامة ———

export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const nowISO = () => new Date().toISOString();

/** يُكمل المعرّف وتاريخي الإنشاء والتحديث. */
export function stamp<T extends { id?: string; createdAt?: string; updatedAt?: string }>(rec: T): T & {
  id: string;
  createdAt: string;
  updatedAt: string;
} {
  const now = nowISO();
  return { ...rec, id: rec.id || newId(), createdAt: rec.createdAt || now, updatedAt: now };
}

export async function all<S extends StoreName>(store: S): Promise<StoreMap[S][]> {
  const db = await openAppDB();
  return db.getAll(store);
}

export async function get<S extends StoreName>(store: S, id: string): Promise<StoreMap[S] | undefined> {
  const db = await openAppDB();
  return db.get(store, id);
}

type Insertable<S extends StoreName> = Omit<StoreMap[S], 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
};

export async function put<S extends StoreName>(store: S, rec: Insertable<S>): Promise<StoreMap[S]> {
  const db = await openAppDB();
  const full = stamp(rec) as unknown as StoreMap[S];
  await db.put(store, full);
  emitChange(store);
  return full;
}

/** يحفظ عدة سجلات في عملية واحدة. stampIt=false يُبقي التواريخ كما هي (للاستيراد). */
export async function putMany<S extends StoreName>(
  store: S,
  recs: Insertable<S>[],
  stampIt = true,
): Promise<void> {
  const db = await openAppDB();
  const tx = db.transaction(store, 'readwrite');
  for (const r of recs) await tx.store.put(stampIt ? stamp(r) : r);
  await tx.done;
  emitChange(store);
}

export async function remove(store: StoreName, id: string): Promise<void> {
  const db = await openAppDB();
  await db.delete(store, id);
  emitChange(store);
}

export async function clearStore(store: StoreName): Promise<void> {
  const db = await openAppDB();
  await db.clear(store);
  emitChange(store);
}

// ——— الإعدادات ———

export function defaultSettings(): Settings {
  const now = nowISO();
  return {
    id: 'app',
    createdAt: now,
    updatedAt: now,
    failedAttempts: 0,
    lockoutUntil: null,
    bioCredId: null,
    autoLockMin: 1,
    theme: 'system',
    primaryCal: 'hijri',
    reminderDefaults: { taskMin: 60, eventMin: 30 },
    notifyPrivate: false,
    backupReminder: true,
    lastBackupAt: null,
    lastWeeklySummaryAt: null,
    seeded: {},
  };
}

export async function getSettings(): Promise<Settings> {
  const db = await openAppDB();
  const s = (await db.get('settings', 'app')) as Settings | undefined;
  return { ...defaultSettings(), ...(s ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const db = await openAppDB();
  const cur = await getSettings();
  const next: Settings = { ...cur, ...patch, id: 'app', updatedAt: nowISO() };
  await db.put('settings', next);
  emitChange('settings');
  return next;
}

/** حذف قاعدة البيانات كاملة (مسح التطبيق). */
export async function wipeAll(): Promise<void> {
  const db = await dbPromise;
  db?.close();
  dbPromise = null;
  await deleteDB(DB_NAME);
}

// ——— حماية التخزين من الحذف التلقائي ———

export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
