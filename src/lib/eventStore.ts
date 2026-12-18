// حفظ المواعيد، وتحويل قرارات الاجتماع إلى مهام.

import { get, newId, nowISO, put, remove } from './db';
import { attachmentsFor, saveTask } from './taskStore';
import type { EventRec, Priority, Task } from './types';

export async function updateEvent(id: string, fn: (e: EventRec) => EventRec): Promise<{ prev: EventRec; next: EventRec } | null> {
  const prev = await get('events', id);
  if (!prev) return null;
  const changed = fn(prev);
  if (changed === prev) return { prev, next: prev };
  const next = await put('events', changed);
  return { prev, next };
}

/** حذف الموعد ومرفقاته. المهام المحوَّلة من قراراته تبقى. */
export async function deleteEvent(id: string): Promise<void> {
  for (const a of await attachmentsFor(id)) await remove('attachments', a.id);
  await remove('events', id);
}

export interface DecisionTaskFields {
  title: string;
  assigneeId: string | null;
  dueAt: string | null;
  allDay: boolean;
  priority: Priority;
  remindBefore: number | null;
}

/** «تحويل القرار إلى مهمة»: تُنشأ مهمة مصدرها الاجتماع، ويُربط القرار بها. */
export async function convertDecision(eventId: string, decisionId: string, f: DecisionTaskFields): Promise<Task | null> {
  const e = await get('events', eventId);
  const dec = e?.decisions.find((d) => d.id === decisionId);
  if (!e || !dec) return null;
  if (dec.taskId && (await get('tasks', dec.taskId))) return null;
  const now = nowISO();
  const task: Task = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    title: f.title.trim() || dec.text,
    action: dec.text,
    assigneeId: f.assigneeId,
    dueAt: f.dueAt,
    allDay: f.allDay,
    remindBefore: f.dueAt ? f.remindBefore : null,
    priority: f.priority,
    status: 'new',
    steps: [],
    attachmentIds: [],
    log: [{ at: now, text: `أُنشئت من قرار اجتماع: ${e.title}` }],
    source: { type: 'event', id: e.id },
    doneAt: null,
  };
  await saveTask(task);
  await put('events', { ...e, decisions: e.decisions.map((d) => (d.id === decisionId ? { ...d, taskId: task.id } : d)) });
  return task;
}
