import { beforeEach, describe, expect, it } from 'vitest';
import { all, getSettings, put, saveSettings, wipeAll } from '../src/lib/db';
import { checkPin, lockoutDurationMs, setPin } from '../src/lib/lock';
import { backupCounts, isEncryptedText, parseBackup, restoreBackup, serializeBackup } from '../src/lib/backup';
import { WrongPasswordError } from '../src/lib/crypto';
import { countDemo, deleteDemo, seedIfNeeded, DEFAULT_OFFICES } from '../src/lib/seed';

beforeEach(async () => {
  await wipeAll();
});

describe('القفل', () => {
  it('الرمز الصحيح يفتح والخاطئ يُرفض', async () => {
    await setPin('2468');
    const s = await getSettings();
    expect(s.pinHash).toBeTruthy();
    expect(s.pinHash).not.toContain('2468');
    expect(s.pinLength).toBe(4);
    expect((await checkPin('1111')).ok).toBe(false);
    expect((await checkPin('2468')).ok).toBe(true);
    expect((await getSettings()).failedAttempts).toBe(0);
  });
  it('خمس محاولات خاطئة توقف المحاولة مؤقتًا', async () => {
    await setPin('2468');
    for (let i = 0; i < 4; i++) expect((await checkPin('0000')).waitMs).toBe(0);
    const r = await checkPin('0000');
    expect(r.waitMs).toBe(30_000);
    // حتى الرمز الصحيح يُرفض أثناء الانتظار
    expect((await checkPin('2468')).ok).toBe(false);
    expect(lockoutDurationMs(10)).toBe(60_000);
    expect(lockoutDurationMs(100)).toBe(15 * 60_000);
  });
});

describe('الأمثلة والقيم الافتراضية', () => {
  it('تُزرع مرة واحدة وتُحذف الأمثلة فقط', async () => {
    await seedIfNeeded();
    expect((await all('offices')).map((o) => o.name).sort()).toEqual([...DEFAULT_OFFICES].sort());
    // موظفان ومهمتان وموعدان
    expect(await countDemo()).toBe(6);
    const demoEvents = await all('events');
    expect(demoEvents.every((e) => e.demo && e.title.startsWith('مثال'))).toBe(true);
    expect(demoEvents.some((e) => e.minutes && e.decisions.length === 2)).toBe(true);
    const demoTasks = await all('tasks');
    expect(demoTasks.every((t) => t.demo && t.title.startsWith('مثال'))).toBe(true);
    const salem = (await all('staff')).find((s) => s.name === 'مثال: سالم الباحث')!;
    // المسؤول ثابت مهما كان ترتيب المعرّفات العشوائية
    expect(demoTasks.find((t) => t.assigneeId)!.assigneeId).toBe(salem.id);
    expect(await deleteDemo()).toBe(6);
    await seedIfNeeded();
    expect(await countDemo()).toBe(0);
    expect((await all('offices')).length).toBe(DEFAULT_OFFICES.length);
  });

  it('من حذف أمثلة المرحلة الأولى لا تظهر له أمثلة المهام', async () => {
    // حالة مستخدم المرحلة الأولى: زُرعت الجهات والموظفون ثم حُذفت الأمثلة
    await saveSettings({ seeded: { offices: true, staff: true } });
    await put('staff', { name: 'خالد', active: true });
    await seedIfNeeded();
    expect(await all('tasks')).toHaveLength(0);
    expect(await all('events')).toHaveLength(0);
    expect((await getSettings()).seeded.tasks).toBe(true);
    expect((await getSettings()).seeded.events).toBe(true);
  });

  it('من أبقى أمثلة المرحلة الأولى تُضاف له أمثلة المهام مسندة لموظف المثال', async () => {
    await saveSettings({ seeded: { offices: true, staff: true } });
    const s = await put('staff', { name: 'مثال: سالم', active: true, demo: true });
    await seedIfNeeded();
    const tasks = await all('tasks');
    expect(tasks).toHaveLength(2);
    expect(tasks.some((t) => t.assigneeId === s.id)).toBe(true);
  });
});

describe('النسخ الاحتياطي', () => {
  async function sample() {
    await setPin('2468');
    await saveSettings({ theme: 'dark' });
    await put('staff', { name: 'أحمد', title: 'باحث', phone: '0501234567', active: true });
    await put('attachments', {
      blob: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' }),
      mime: 'image/jpeg',
      name: 'صورة.jpg',
      size: 4,
      owner: { type: 'task', id: 't1' },
    });
  }

  it('ذهابًا وإيابًا دون تشفير، مع المرفقات، ودون إعدادات القفل', async () => {
    await sample();
    const text = await serializeBackup();
    expect(isEncryptedText(text)).toBe(false);
    expect(text).not.toContain((await getSettings()).pinHash!);

    await wipeAll();
    await setPin('1357');
    const b = await parseBackup(text);
    expect(backupCounts(b).staff).toBe(1);
    await restoreBackup(b, 'replace');

    expect((await all('staff'))[0].name).toBe('أحمد');
    const att = (await all('attachments'))[0];
    expect(new Uint8Array(await att.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 250]));
    expect((await getSettings()).theme).toBe('dark');
    // رمز الجهاز الحالي باقٍ
    expect((await checkPin('1357')).ok).toBe(true);
  });

  it('مشفّرة بكلمة مرور: الصحيحة تفتح والخاطئة ترفض', async () => {
    await sample();
    const text = await serializeBackup('كلمة-سر-قوية');
    expect(isEncryptedText(text)).toBe(true);
    expect(text).not.toContain('أحمد');
    await expect(parseBackup(text, 'خطأ')).rejects.toBeInstanceOf(WrongPasswordError);
    const b = await parseBackup(text, 'كلمة-سر-قوية');
    expect(backupCounts(b).attachments).toBe(1);
  });

  it('الدمج يُبقي الأحدث تعديلًا', async () => {
    const rec = await put('staff', { name: 'قديم', active: true });
    const text = await serializeBackup();
    await put('staff', { ...rec, name: 'أحدث' });
    await restoreBackup(await parseBackup(text), 'merge');
    expect((await all('staff'))[0].name).toBe('أحدث');
  });

  it('يرفض ملفًا ليس نسخة من التطبيق', async () => {
    await expect(parseBackup('{"a":1}')).rejects.toThrow('ليس نسخة احتياطية');
    await expect(parseBackup('not json')).rejects.toThrow();
  });
});
