// الإضافة السريعة من الزر «+»: خطوتان — اختيار النوع ثم نموذج مختصر.

import { useEffect, useState } from 'preact/hooks';
import { DateField } from '../components/DateField';
import { Field, Group, Note, Segmented } from '../components/Form';
import { Icon, type IconName } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { StaffSelect } from '../components/Pickers';
import { combineDateTime, endOfDayISO, pad2, todayISO, type ISODate } from '../lib/dates';
import { newId, nowISO, put } from '../lib/db';
import { useAll } from '../lib/live';
import { go } from '../lib/router';
import type { Priority, Settings } from '../lib/types';
import { eventDraftBox, quickAddBox, taskDraftBox, toast } from '../ui';
import { useBox } from '../lib/box';

type Kind = 'task' | 'event' | 'note' | 'directive';

const KINDS: { kind: Kind; label: string; icon: IconName }[] = [
  { kind: 'task', label: 'مهمة', icon: 'tasks' },
  { kind: 'event', label: 'موعد', icon: 'calendar' },
  { kind: 'note', label: 'ملاحظة', icon: 'note' },
  { kind: 'directive', label: 'توجيه لموظف', icon: 'send' },
];

const TITLES: Record<Kind, string> = {
  task: 'مهمة جديدة',
  event: 'موعد جديد',
  note: 'ملاحظة سريعة',
  directive: 'توجيه لموظف',
};

export function QuickAdd({ settings }: { settings: Settings }) {
  const open = useBox(quickAddBox);
  const [kind, setKind] = useState<Kind | null>(null);
  // كل فتح يبدأ من اختيار النوع، أيًّا كانت طريقة الإغلاق
  useEffect(() => {
    if (!open) setKind(null);
  }, [open]);
  if (!open) return null;
  const close = () => {
    quickAddBox.set(false);
    setKind(null);
  };
  const formId = 'qa-form';
  return (
    <Sheet
      title={kind ? TITLES[kind] : 'إضافة سريعة'}
      onClose={close}
      onBack={kind ? () => setKind(null) : undefined}
      footer={
        kind ? (
          <button class="btn" type="submit" form={formId}>
            <Icon name="check" />
            حفظ
          </button>
        ) : undefined
      }
    >
      {!kind && (
        <div class="qa-grid">
          {KINDS.map((k) => (
            <button key={k.kind} type="button" class="qa-tile" onClick={() => setKind(k.kind)}>
              <span class="row-ico">
                <Icon name={k.icon} />
              </span>
              {k.label}
            </button>
          ))}
        </div>
      )}
      {kind === 'task' && <TaskForm id={formId} settings={settings} onDone={close} />}
      {kind === 'event' && <EventForm id={formId} settings={settings} onDone={close} />}
      {kind === 'note' && <NoteForm id={formId} onDone={close} />}
      {kind === 'directive' && <DirectiveForm id={formId} settings={settings} onDone={close} />}
    </Sheet>
  );
}

interface FormProps {
  id: string;
  onDone: () => void;
  settings: Settings;
}

function nextHour(): string {
  const h = (new Date().getHours() + 1) % 24;
  return `${pad2(h)}:00`;
}

function dueFrom(date: ISODate | '', time: string): { dueAt: string | null; allDay: boolean } {
  if (!date) return { dueAt: null, allDay: false };
  return time ? { dueAt: combineDateTime(date, time), allDay: false } : { dueAt: endOfDayISO(date), allDay: true };
}

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'urgent2', label: 'عاجل جدًا' },
  { value: 'urgent', label: 'عاجل' },
  { value: 'normal', label: 'عادي' },
];

function TaskForm({ id, onDone, settings }: FormProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<ISODate | ''>('');
  const [time, setTime] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [assignee, setAssignee] = useState('me');
  const [tried, setTried] = useState(false);

  const save = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim()) return;
    const { dueAt, allDay } = dueFrom(date, time);
    await put('tasks', {
      title: title.trim(),
      assigneeId: assignee === 'me' ? null : assignee,
      dueAt,
      allDay,
      remindBefore: dueAt && settings.reminderDefaults.taskMin ? settings.reminderDefaults.taskMin : null,
      priority,
      status: 'new',
      steps: [],
      attachmentIds: [],
      log: [{ at: nowISO(), text: 'أُنشئت المهمة' }],
      source: null,
      doneAt: null,
    });
    toast('حُفظت المهمة');
    onDone();
  };

  return (
    <form id={id} class="form" onSubmit={save}>
      <Field label="المهمة" error={tried && !title.trim() ? 'اكتب عنوان المهمة' : null}>
        <input
          class="input"
          value={title}
          autoFocus
          placeholder="ماذا يجب أن يُعمل؟"
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </Field>
      <DateField label="الموعد النهائي" value={date} onChange={setDate} optional />
      {date && (
        <Field label="الوقت (اختياري)">
          <input class="input" type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
        </Field>
      )}
      <Group label="الأولوية">
        <Segmented label="الأولوية" block value={priority} options={PRIORITIES} onChange={setPriority} />
      </Group>
      <Field label="المسؤول">
        <StaffSelect value={assignee} onChange={setAssignee} withMe />
      </Field>
      <button
        type="button"
        class="btn ghost"
        onClick={() => {
          taskDraftBox.set({ title, date, time, priority, assignee });
          quickAddBox.set(false);
          go('tasks/new');
        }}
      >
        <Icon name="sliders" />
        كل الحقول
      </button>
      <span class="field-hint" style={{ marginTop: '-12px', textAlign: 'center' }}>
        رقم المعاملة، والجهة، والخطوات، والمرفقات
      </span>
    </form>
  );
}

function EventForm({ id, onDone, settings }: FormProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<ISODate | ''>(todayISO());
  const [time, setTime] = useState(nextHour());
  const [duration, setDuration] = useState(60);
  const [tried, setTried] = useState(false);

  const save = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim() || !date || !time) return;
    await put('events', {
      title: title.trim(),
      startAt: combineDateTime(date, time),
      durationMin: duration,
      attendees: [],
      decisions: [],
      remindBefore: settings.reminderDefaults.eventMin || null,
    });
    toast('حُفظ الموعد');
    onDone();
  };

  return (
    <form id={id} class="form" onSubmit={save}>
      <Field label="الموعد أو الاجتماع" error={tried && !title.trim() ? 'اكتب عنوان الموعد' : null}>
        <input
          class="input"
          value={title}
          autoFocus
          placeholder="مثل: اجتماع لجنة المشاريع"
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </Field>
      <DateField label="التاريخ" value={date} onChange={setDate} />
      {tried && !date && <span class="field-error">اختر التاريخ</span>}
      <Field label="الوقت" error={tried && !time ? 'اختر الوقت' : null}>
        <input class="input" type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
      </Field>
      <Group label="المدة">
        <Segmented
          label="المدة"
          block
          value={duration}
          options={[
            { value: 30, label: 'نصف ساعة' },
            { value: 60, label: 'ساعة' },
            { value: 120, label: 'ساعتان' },
          ]}
          onChange={setDuration}
        />
      </Group>
      <button
        type="button"
        class="btn ghost"
        onClick={() => {
          eventDraftBox.set({ title, date, time, duration });
          quickAddBox.set(false);
          go('events/new');
        }}
      >
        <Icon name="sliders" />
        كل الحقول
      </button>
      <span class="field-hint" style={{ marginTop: '-12px', textAlign: 'center' }}>
        المكان، والحضور، وجدول الأعمال، والتذكير
      </span>
    </form>
  );
}

function NoteForm({ id, onDone }: Omit<FormProps, 'settings'>) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const save = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (!text.trim()) return;
    await put('notes', { text: text.trim(), audioId: null, taskId: null });
    toast('حُفظت الملاحظة');
    onDone();
  };
  return (
    <form id={id} class="form" onSubmit={save}>
      <Field label="الملاحظة" error={tried && !text.trim() ? 'اكتب الملاحظة' : null}>
        <textarea class="textarea" value={text} autoFocus rows={5} onInput={(e) => setText(e.currentTarget.value)} />
      </Field>
    </form>
  );
}

function DirectiveForm({ id, onDone, settings }: FormProps) {
  const [staffId, setStaffId] = useState('');
  const [text, setText] = useState('');
  const [date, setDate] = useState<ISODate | ''>('');
  const [tried, setTried] = useState(false);
  const staff = (useAll('staff') ?? []).filter((s) => s.active);

  const save = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (!staffId || !text.trim()) return;
    const directiveId = newId();
    const { dueAt, allDay } = dueFrom(date, '');
    const task = await put('tasks', {
      title: text.trim(),
      assigneeId: staffId,
      dueAt,
      allDay,
      remindBefore: dueAt && settings.reminderDefaults.taskMin ? settings.reminderDefaults.taskMin : null,
      priority: 'normal',
      status: 'new',
      steps: [],
      attachmentIds: [],
      log: [{ at: nowISO(), text: 'أُنشئت من توجيه' }],
      source: { type: 'directive', id: directiveId },
      doneAt: null,
    });
    await put('directives', {
      id: directiveId,
      text: text.trim(),
      date: todayISO(),
      staffId,
      status: 'open',
      taskId: task.id,
    });
    toast('حُفظ التوجيه وأُسند إلى الموظف');
    onDone();
  };

  if (!staff.length) {
    return (
      <div class="form">
        <Note>لا موظفين في القائمة بعد. أضف الموظفين أولًا من الإعدادات.</Note>
        <button
          type="button"
          class="btn secondary"
          onClick={() => {
            quickAddBox.set(false);
            go('settings/staff');
          }}
        >
          إضافة موظفين
        </button>
      </div>
    );
  }

  return (
    <form id={id} class="form" onSubmit={save}>
      <Field label="الموظف" error={tried && !staffId ? 'اختر الموظف' : null}>
        <StaffSelect value={staffId} onChange={setStaffId} />
      </Field>
      <Field label="التوجيه" error={tried && !text.trim() ? 'اكتب نص التوجيه' : null}>
        <textarea
          class="textarea"
          value={text}
          rows={4}
          placeholder="ماذا تريد من الموظف بالضبط؟"
          onInput={(e) => setText(e.currentTarget.value)}
        />
      </Field>
      <DateField label="المطلوب قبل" value={date} onChange={setDate} optional />
    </form>
  );
}
