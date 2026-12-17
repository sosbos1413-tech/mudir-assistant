// الشاشات الرئيسية في صورتها المبدئية للمرحلة الأولى.

import type { ComponentChildren } from 'preact';
import { DateText } from '../components/Compound';
import { Due } from '../components/Due';
import { DemoPill, Empty, Note, Row } from '../components/Form';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { gregLong, hijriLong } from '../lib/compound';
import { all, remove } from '../lib/db';
import {
  diffDays,
  formatDuration,
  formatTime,
  greeting,
  relativeDayLabel,
  splitDateTime,
  todayISO,
  weekdayName,
  type ISODate,
} from '../lib/dates';
import { useAll, useLive } from '../lib/live';
import { go } from '../lib/router';
import { arCount, formatPhone } from '../lib/text';
import { PRIORITY_LABEL, type Priority, type Settings, type Staff, type Task } from '../lib/types';
import { confirmDialog, lockNow, toast } from '../ui';

const isOpen = (t: Task) => t.status !== 'done' && t.status !== 'cancelled';

export function PriorityPill({ p }: { p: Priority }) {
  if (p === 'normal') return null;
  return <span class={'pill ' + (p === 'urgent2' ? 'danger' : 'warn')}>{PRIORITY_LABEL[p]}</span>;
}

function staffName(staff: Staff[] | undefined, id: string | null | undefined): string {
  if (!id) return 'أنا';
  return staff?.find((s) => s.id === id)?.name ?? 'موظف محذوف';
}

// ——— اليوم ———

interface ProgramItem {
  key: string;
  at: string | null;
  title: string;
  icon: IconName;
  sub?: ComponentChildren;
}

export function TodayScreen({ settings }: { settings: Settings }) {
  const today = todayISO();
  const tasks = useAll('tasks');
  const events = useAll('events');
  const staff = useAll('staff');
  const hasRealData = useLive(
    async () => {
      for (const s of ['tasks', 'events', 'notes', 'directives'] as const) {
        if ((await all(s)).some((r) => !r.demo)) return true;
      }
      return false;
    },
    ['tasks', 'events', 'notes', 'directives'],
  );

  const items: ProgramItem[] = [
    ...(events ?? [])
      .filter((e) => splitDateTime(e.startAt).date === today)
      .map((e) => ({
        key: e.id,
        at: e.startAt,
        title: e.title,
        icon: 'calendar' as IconName,
        sub: <span>موعد · {formatDuration(e.durationMin)}</span>,
      })),
    ...(tasks ?? [])
      .filter((t) => isOpen(t) && t.dueAt && splitDateTime(t.dueAt).date === today)
      .map((t) => ({
        key: t.id,
        at: t.allDay ? null : t.dueAt!,
        title: t.title,
        icon: 'tasks' as IconName,
        sub: (
          <>
            <span>مهمة · {staffName(staff, t.assigneeId)}</span>
            <PriorityPill p={t.priority} />
          </>
        ),
      })),
  ].sort((a, b) => (a.at ?? '9999').localeCompare(b.at ?? '9999'));

  const daysSinceBackup = settings.lastBackupAt ? diffDays(splitDateTime(settings.lastBackupAt).date, today) : null;
  const needBackup = settings.backupReminder && hasRealData && (daysSinceBackup === null || daysSinceBackup >= 7);

  return (
    <>
      <header class="hdr hdr-today">
        <div class="greet">{greeting()}</div>
        <div class="day">
          <bdi dir="rtl">
            {weekdayName(today)} {settings.primaryCal === 'hijri' ? hijriLong(today) : gregLong(today)}
          </bdi>
        </div>
        <div class="greg">
          <bdi dir="rtl">{settings.primaryCal === 'hijri' ? gregLong(today) : hijriLong(today)}</bdi>
        </div>
      </header>
      <main class="content">
        {needBackup && (
          <div class="card">
            <div class="card-title">
              <Icon name="database" />
              النسخة الاحتياطية
            </div>
            <p class="muted" style={{ margin: '0 0 12px' }}>
              {daysSinceBackup === null
                ? 'لم تحفظ نسخة احتياطية بعد. بياناتك على هذا الجوال وحده.'
                : `آخر نسخة احتياطية قبل ${arCount(daysSinceBackup, 'يوم', 'يومين', 'أيام', 'يومًا')}.`}
            </p>
            <button class="btn secondary" onClick={() => go('settings/backup')}>
              حفظ نسخة الآن
            </button>
          </div>
        )}
        <section class="card flush" aria-label="برنامج اليوم">
          <div class="card-title" style={{ padding: '14px 16px 0' }}>
            <Icon name="clock" />
            برنامج اليوم
          </div>
          {items.length ? (
            <ul class="list">
              {items.map((it) => (
                <li key={it.key}>
                  <div class="row">
                    <span class="time">{it.at ? formatTime(it.at) : 'خلال اليوم'}</span>
                    <span class="row-main">
                      <span class="row-title">{it.title}</span>
                      {it.sub && <span class="row-sub">{it.sub}</span>}
                    </span>
                    <span class="row-end">
                      <Icon name={it.icon} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="today" title="لا شيء في برنامج اليوم">
              أضف موعدًا أو مهمة من زر «+».
            </Empty>
          )}
        </section>
        <Note>بطاقات «تحتاج قرارك» و«متأخر» و«غدًا» ونسبة إنجاز الأسبوع تأتي في المرحلة الرابعة.</Note>
      </main>
    </>
  );
}

// ——— المهام (عرض مبدئي) ———

export function TasksScreen() {
  const tasks = useAll('tasks');
  const staff = useAll('staff');
  const open = (tasks ?? []).filter(isOpen).sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
  return (
    <>
      <Header title="المهام" />
      <main class="content">
        <Note>عرض مبدئي. التبويبات والبحث والفلترة والسحب للإنجاز أو التأجيل تأتي في المرحلة الثانية.</Note>
        {tasks === undefined ? null : open.length ? (
          <div class="card flush">
            <ul class="list">
              {open.map((t) => (
                <li key={t.id}>
                  <Row
                    icon="tasks"
                    title={t.title}
                    sub={
                      <>
                        <PriorityPill p={t.priority} />
                        <Due dueAt={t.dueAt} allDay={t.allDay} />
                        <span>· {staffName(staff, t.assigneeId)}</span>
                        <DemoPill demo={t.demo} />
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty icon="tasks" title="لا مهام مفتوحة">
            اضغط زر «+» لإضافة مهمة.
          </Empty>
        )}
      </main>
    </>
  );
}

// ——— المواعيد (عرض مبدئي) ———

export function EventsScreen() {
  const events = useAll('events');
  const today = todayISO();
  const upcoming = (events ?? [])
    .filter((e) => splitDateTime(e.startAt).date >= today)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const groups = new Map<ISODate, typeof upcoming>();
  for (const e of upcoming) {
    const d = splitDateTime(e.startAt).date;
    groups.set(d, [...(groups.get(d) ?? []), e]);
  }
  return (
    <>
      <Header title="المواعيد والاجتماعات" />
      <main class="content">
        <Note>عرض مبدئي. تفاصيل الاجتماع والمحضر والقرارات والعرض اليومي والأسبوعي والشهري تأتي في المرحلة الثالثة.</Note>
        {events === undefined ? null : upcoming.length ? (
          [...groups.entries()].map(([date, list]) => (
            <section key={date}>
              <div class="section-title" style={{ marginBottom: '8px' }}>
                {relativeDayLabel(date) ? `${relativeDayLabel(date)} · ` : ''}
                <DateText iso={date} weekday />
              </div>
              <div class="card flush">
                <ul class="list">
                  {list.map((e) => (
                    <li key={e.id}>
                      <div class="row">
                        <span class="time">{formatTime(e.startAt)}</span>
                        <span class="row-main">
                          <span class="row-title">{e.title}</span>
                          <span class="row-sub">
                            {formatDuration(e.durationMin)}
                            <DemoPill demo={e.demo} />
                          </span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))
        ) : (
          <Empty icon="calendar" title="لا مواعيد قادمة">
            اضغط زر «+» لإضافة موعد.
          </Empty>
        )}
      </main>
    </>
  );
}

// ——— الموظفون (عرض مبدئي) ———

export function StaffScreen() {
  const staff = useAll('staff');
  const active = (staff ?? []).filter((s) => s.active).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return (
    <>
      <Header title="الموظفون" />
      <main class="content">
        <Note>عرض مبدئي. الملفات المسندة والمتابعات ونسبة إنجاز كل موظف تأتي في المرحلة الخامسة.</Note>
        {staff === undefined ? null : active.length ? (
          <div class="card flush">
            <ul class="list">
              {active.map((s) => (
                <li key={s.id}>
                  <div class="row">
                    <span class="row-ico">
                      <Icon name="users" />
                    </span>
                    <span class="row-main">
                      <span class="row-title">
                        {s.name} <DemoPill demo={s.demo} />
                      </span>
                      <span class="row-sub">
                        {s.title}
                        {s.phone && <bdi dir="ltr">{formatPhone(s.phone)}</bdi>}
                      </span>
                    </span>
                    {s.phone && (
                      <a class="icon-btn" href={'tel:' + s.phone} aria-label={'اتصال بـ' + s.name}>
                        <Icon name="phone" />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty icon="users" title="لا موظفين بعد" />
        )}
        <button class="btn secondary" onClick={() => go('settings/staff')}>
          إدارة قائمة الموظفين
        </button>
      </main>
    </>
  );
}

// ——— المزيد ———

const MORE: { icon: IconName; title: string; route?: string; phase?: number }[] = [
  { icon: 'report', title: 'الملخص التنفيذي الأسبوعي', phase: 6 },
  { icon: 'chart', title: 'نسبة الإنجاز', phase: 6 },
  { icon: 'building', title: 'المكاتب الخارجية', phase: 6 },
  { icon: 'send', title: 'التوجيهات', route: 'directives' },
  { icon: 'file', title: 'المعاملات', phase: 6 },
  { icon: 'note', title: 'ملاحظات سريعة', route: 'notes' },
  { icon: 'contacts', title: 'جهات الاتصال المهمة', phase: 6 },
  { icon: 'archive', title: 'الأرشيف', phase: 6 },
];

export function MoreScreen() {
  return (
    <>
      <Header
        title="المزيد"
        actions={
          <button class="icon-btn" aria-label="قفل التطبيق الآن" onClick={lockNow}>
            <Icon name="lock" />
          </button>
        }
      />
      <main class="content">
        <div class="card flush">
          <ul class="list">
            {MORE.map((m) => (
              <li key={m.title}>
                <Row
                  icon={m.icon}
                  title={m.title}
                  disabled={!m.route}
                  end={m.phase ? <span class="pill">المرحلة {m.phase === 6 ? 'السادسة' : m.phase}</span> : undefined}
                  chevron={!!m.route}
                  onClick={m.route ? () => go(m.route!) : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
        <div class="card flush">
          <Row icon="sliders" title="الإعدادات" sub="الجهات، الموظفون، القفل، النسخ الاحتياطي، المظهر" chevron onClick={() => go('settings')} />
        </div>
      </main>
    </>
  );
}

// ——— الملاحظات والتوجيهات (قوائم بسيطة) ———

export function NotesScreen() {
  const notes = useAll('notes');
  const list = (notes ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const del = async (id: string) => {
    if (await confirmDialog({ title: 'حذف الملاحظة؟', confirmText: 'حذف', danger: true })) {
      await remove('notes', id);
      toast('حُذفت الملاحظة');
    }
  };
  return (
    <>
      <Header title="ملاحظات سريعة" back="more" />
      <main class="content">
        <Note>الملاحظات الصوتية وتحويل الملاحظة إلى مهمة بلمسة تأتي في المرحلة السادسة.</Note>
        {notes === undefined ? null : list.length ? (
          <div class="card flush">
            <ul class="list">
              {list.map((n) => (
                <li key={n.id}>
                  <div class="row">
                    <span class="row-main">
                      <span class="row-title" style={{ fontWeight: 500, whiteSpace: 'pre-line' }}>
                        {n.text}
                      </span>
                      <span class="row-sub">
                        <DateText iso={splitDateTime(n.createdAt).date} only="primary" />
                        <span>{formatTime(n.createdAt)}</span>
                      </span>
                    </span>
                    <button class="icon-btn" aria-label="حذف الملاحظة" onClick={() => del(n.id)}>
                      <Icon name="trash" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty icon="note" title="لا ملاحظات">
            اضغط زر «+» ثم «ملاحظة».
          </Empty>
        )}
      </main>
    </>
  );
}

export function DirectivesScreen() {
  const directives = useAll('directives');
  const staff = useAll('staff');
  const list = (directives ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <Header title="التوجيهات" back="more" />
      <main class="content">
        <Note>سجل التوجيهات الكامل وحالة تنفيذها تأتي في المرحلة السادسة. كل توجيه يُنشئ مهمة مسندة للموظف تلقائيًا.</Note>
        {directives === undefined ? null : list.length ? (
          <div class="card flush">
            <ul class="list">
              {list.map((d) => (
                <li key={d.id}>
                  <Row
                    icon="send"
                    title={d.text}
                    sub={
                      <>
                        <span>إلى {staffName(staff, d.staffId)}</span>
                        <DateText iso={d.date} only="primary" />
                        <span class={'pill' + (d.status === 'done' ? ' ok' : '')}>
                          {d.status === 'open' ? 'قيد التنفيذ' : d.status === 'done' ? 'نُفّذ' : 'أُلغي'}
                        </span>
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty icon="send" title="لا توجيهات">
            اضغط زر «+» ثم «توجيه لموظف».
          </Empty>
        )}
      </main>
    </>
  );
}
