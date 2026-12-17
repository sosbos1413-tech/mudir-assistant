// النسخ الاحتياطي: ملف JSON يحوي كل البيانات والمرفقات، ويمكن تشفيره بكلمة مرور.
// إعدادات القفل لا تدخل في النسخة، فيبقى رمز الجهاز الحالي كما هو بعد الاستيراد.

import { b64ToBytes, bytesToB64, decryptText, encryptText, type EncryptedEnvelope } from './crypto';
import { all, clearStore, emitChange, getSettings, openAppDB, saveSettings } from './db';
import { todayISO } from './dates';
import { DATA_STORES, SECURITY_SETTING_KEYS, type DataStoreName, type Settings } from './types';

export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: 'mudir-assistant';
  format: number;
  dbVersion: number;
  exportedAt: string;
  settings: Partial<Settings>;
  stores: Partial<Record<DataStoreName, Record<string, unknown>[]>>;
}

interface EncodedBlob {
  $blob: string;
  type: string;
}

export class BackupError extends Error {}

function prefsOnly(s: Settings): Partial<Settings> {
  const copy: Record<string, unknown> = { ...s };
  for (const k of SECURITY_SETTING_KEYS) delete copy[k];
  delete copy.id;
  return copy as Partial<Settings>;
}

async function encodeBlob(b: Blob): Promise<EncodedBlob> {
  return { $blob: bytesToB64(new Uint8Array(await b.arrayBuffer())), type: b.type };
}

function isEncodedBlob(v: unknown): v is EncodedBlob {
  return !!v && typeof v === 'object' && typeof (v as EncodedBlob).$blob === 'string';
}

export async function buildBackup(): Promise<BackupFile> {
  const stores: BackupFile['stores'] = {};
  for (const name of DATA_STORES) {
    const recs = (await all(name)) as unknown as Record<string, unknown>[];
    const out: Record<string, unknown>[] = [];
    for (const r of recs) {
      const copy: Record<string, unknown> = { ...r };
      for (const [k, v] of Object.entries(copy)) {
        if (v instanceof Blob) copy[k] = await encodeBlob(v);
      }
      out.push(copy);
    }
    stores[name] = out;
  }
  return {
    app: 'mudir-assistant',
    format: BACKUP_FORMAT,
    dbVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: prefsOnly(await getSettings()),
    stores,
  };
}

/** نص الملف، مشفّرًا إن أُعطيت كلمة مرور. */
export async function serializeBackup(password?: string): Promise<string> {
  const json = JSON.stringify(await buildBackup());
  if (!password) return json;
  return JSON.stringify(await encryptText(json, password));
}

export function backupFileName(): string {
  return `mudir-backup-${todayISO()}.json`;
}

export function isEncryptedText(text: string): boolean {
  try {
    const o = JSON.parse(text);
    return o?.app === 'mudir-assistant' && o?.encrypted === true;
  } catch {
    return false;
  }
}

export async function parseBackup(text: string, password?: string): Promise<BackupFile> {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new BackupError('الملف ليس نسخة احتياطية صالحة.');
  }
  const o = obj as Record<string, unknown>;
  if (o?.app !== 'mudir-assistant') throw new BackupError('هذا الملف ليس نسخة احتياطية من «مساعد المدير العام».');
  if (o.encrypted === true) {
    if (!password) throw new BackupError('هذه النسخة مشفّرة، أدخل كلمة مرورها.');
    return parseBackup(await decryptText(o as unknown as EncryptedEnvelope, password));
  }
  if (typeof o.format !== 'number' || o.format > BACKUP_FORMAT) {
    throw new BackupError('هذه النسخة من إصدار أحدث من التطبيق. حدّث التطبيق ثم أعد المحاولة.');
  }
  if (!o.stores || typeof o.stores !== 'object') throw new BackupError('النسخة الاحتياطية ناقصة.');
  return o as unknown as BackupFile;
}

export function backupCounts(b: BackupFile): Partial<Record<DataStoreName, number>> {
  const out: Partial<Record<DataStoreName, number>> = {};
  for (const name of DATA_STORES) out[name] = b.stores[name]?.length ?? 0;
  return out;
}

function decodeRecord(r: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...r };
  for (const [k, v] of Object.entries(copy)) {
    if (isEncodedBlob(v)) copy[k] = new Blob([b64ToBytes(v.$blob)], { type: v.type });
  }
  return copy;
}

/**
 * merge: يُضاف الجديد، وعند تطابق المعرّف يبقى الأحدث تعديلًا (وعند التساوي ما على الجهاز).
 * replace: تُحذف بيانات التطبيق الحالية كلها ثم تُكتب النسخة.
 */
export async function restoreBackup(b: BackupFile, mode: 'merge' | 'replace'): Promise<number> {
  const db = await openAppDB();
  let written = 0;
  for (const name of DATA_STORES) {
    const incoming = (b.stores[name] ?? []).filter((r) => r && typeof r.id === 'string');
    if (mode === 'replace') await clearStore(name);
    const tx = db.transaction(name, 'readwrite');
    for (const raw of incoming) {
      const rec = decodeRecord(raw);
      if (mode === 'merge') {
        const cur = (await tx.store.get(rec.id as string)) as { updatedAt?: string } | undefined;
        // عند التساوي يبقى ما على الجهاز
        if (cur?.updatedAt && typeof rec.updatedAt === 'string' && cur.updatedAt >= rec.updatedAt) continue;
      }
      await tx.store.put(rec);
      written++;
    }
    await tx.done;
  }
  const prefs = { ...(b.settings ?? {}) } as Record<string, unknown>;
  for (const k of SECURITY_SETTING_KEYS) delete prefs[k];
  delete prefs.id;
  await saveSettings(prefs as Partial<Settings>);
  emitChange(...DATA_STORES);
  return written;
}
