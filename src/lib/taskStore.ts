// حفظ المهام ومرفقاتها في قاعدة الجهاز، مع ربط التوجيهات بحالة مهامها.

import { all, emitChange, get, openAppDB, put, remove } from './db';
import type { Attachment, DirectiveStatus, Task, TaskStatus } from './types';

/** حد حجم المرفق الواحد. */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const directiveStatusFor = (s: TaskStatus): DirectiveStatus =>
  s === 'done' ? 'done' : s === 'cancelled' ? 'cancelled' : 'open';

/** إذا جاءت المهمة من توجيه، تتبع حالة التوجيه حالتها. */
async function syncDirective(t: Task): Promise<void> {
  if (t.source?.type !== 'directive') return;
  const d = await get('directives', t.source.id);
  if (!d) return;
  const status = directiveStatusFor(t.status);
  if (d.status !== status || d.taskId !== t.id) await put('directives', { ...d, status, taskId: t.id });
}

export async function saveTask(t: Task): Promise<Task> {
  const saved = await put('tasks', t);
  await syncDirective(saved);
  return saved;
}

/** يقرأ المهمة ويعدّلها ويحفظها، ويُرجع ما قبل التعديل (للتراجع) وما بعده. */
export async function updateTask(id: string, fn: (t: Task) => Task): Promise<{ prev: Task; next: Task } | null> {
  const prev = await get('tasks', id);
  if (!prev) return null;
  const changed = fn(prev);
  if (changed === prev) return { prev, next: prev };
  const next = await saveTask(changed);
  return { prev, next };
}

/** حذف المهمة ومرفقاتها، وفك ارتباط التوجيه بها. */
export async function deleteTask(id: string): Promise<void> {
  const t = await get('tasks', id);
  for (const a of await attachmentsFor(id)) await remove('attachments', a.id);
  await remove('tasks', id);
  if (t?.source?.type === 'directive') {
    const d = await get('directives', t.source.id);
    if (d && d.taskId === id) await put('directives', { ...d, taskId: null });
  }
}

// ——— المرفقات ———

export async function attachmentsFor(ownerId: string): Promise<Attachment[]> {
  const db = await openAppDB();
  const list = (await db.getAllFromIndex('attachments', 'ownerId', ownerId)) as Attachment[];
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** يحفظ مرفقًا للمهمة. المهمة الجديدة قد لا تكون حُفظت بعد؛ تُضم المرفقات إليها عند حفظها. */
export async function addAttachment(taskId: string, blob: Blob, name: string): Promise<Attachment> {
  const att = await put('attachments', {
    blob,
    mime: blob.type || 'application/octet-stream',
    name,
    size: blob.size,
    owner: { type: 'task', id: taskId },
  });
  const t = await get('tasks', taskId);
  if (t && !t.attachmentIds.includes(att.id)) {
    await put('tasks', { ...t, attachmentIds: [...t.attachmentIds, att.id], log: [...t.log, { at: att.createdAt, text: `أُضيف مرفق: ${name}` }] });
  }
  return att;
}

export async function removeAttachment(att: Attachment): Promise<void> {
  await remove('attachments', att.id);
  const t = await get('tasks', att.owner.id);
  if (t) {
    await put('tasks', {
      ...t,
      attachmentIds: t.attachmentIds.filter((x) => x !== att.id),
      log: [...t.log, { at: new Date().toISOString(), text: `حُذف مرفق: ${att.name}` }],
    });
  }
}

/** حذف المرفقات التي لا تتبع أي سجل (مثل مهمة جديدة أُلغي إنشاؤها). */
export async function sweepOrphanAttachments(): Promise<number> {
  const atts = await all('attachments');
  if (!atts.length) return 0;
  const owners = new Set<string>();
  for (const s of ['tasks', 'events', 'notes', 'transactions'] as const) {
    for (const r of await all(s)) owners.add(r.id);
  }
  const db = await openAppDB();
  const tx = db.transaction('attachments', 'readwrite');
  let n = 0;
  for (const a of atts) {
    if (!owners.has(a.owner.id)) {
      await tx.store.delete(a.id);
      n++;
    }
  }
  await tx.done;
  if (n) emitChange('attachments');
  return n;
}
