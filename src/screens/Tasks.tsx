// المهام: القائمة بتبويباتها وبحثها وفلترتها، وصفحة المهمة، ونموذجها الكامل.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Attachments } from '../components/Attachments';
import { Compound, DateText } from '../components/Compound';
import { DateField } from '../components/DateField';
import { Due } from '../components/Due';
import { DemoPill, Empty, Field, Group, Note, Segmented } from '../components/Form';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { OfficeSelect, StaffSelect } from '../components/Pickers';
import { SwipeRow } from '../components/Swipe';
import { Box, useBox } from '../lib/box';
import {
  addDays,
  combineDateTime,
  endOfDayISO,
  formatLead,
  formatTime,
  relativeDayLabel,
  splitDateTime,
  startOfWeek,
  todayISO,
  type ISODate,
} from '../lib/dates';
import { get, newId, nowISO, remove } from '../lib/db';
import { formatPercent, toArabicDigits } from '../lib/digits';
import { useAll, useLive } from '../lib/live';
import { go, goBack, replaceRoute } from '../lib/router';
import { attachmentsFor, deleteTask, saveTask, updateTask } from '../lib/taskStore';
import {
  activeFilterCount,
  allStepsDone,
  compareClosed,
  compareTasks,
  describeEdit,
  EMPTY_FILTER,
  inTab,
  isOpen,
  isOverdue,
  matchesFilter,
  matchesQuery,
  normalizeAr,
  normalizeTxnNo,
  postpone,
  progress,
  setStatus,
  STATUS_ORDER,
  TAB_LABEL,
  toggleStep,
  withLog,
  type TaskFilter,
  type TaskTab,
} from '../lib/tasks';
import { arCount } from '../lib/text';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  type Priority,
  type Settings,
  type Task,
  type TaskStatus,
  type TaskStep,
} from '../lib/types';
import { confirmDialog, taskDraftBox, toast } from '../ui';

// ——— أدوات مشتركة ———

function useLookups() {
  const offices = useAll('offices');
  const staff = useAll('staff');
  return useMemo(
    () => ({
      officeName: (id: string | null | undefined) => (id ? (offices?.find((o) => o.id === id)?.name ?? 'جهة محذوفة') : ''),
      staffName: (id: string | null | undefined) =>
        id ? (staff?.find((s) => s.id === id)?.name ?? 'موظف محذوف') : 'أنا',
    }),
    [offices, staff],
  );
}

export function PriorityPill({ p, all }: { p: Priority; all?: boolean }) {
  if (p === 'normal' && !all) return null;
  return <span class={'pill ' + (p === 'urgent2' ? 'danger' : p === 'urgent' ? 'warn' : '')}>{PRIORITY_LABEL[p]}</span>;
}

const STATUS_TONE: Record<TaskStatus, string> = {
  new: '',
  doing: 'ok',
  waitingParty: 'info',
  waitingMe: 'warn',
  done: 'ok',
  cancelled: 'off',
};

export function StatusPill({ s }: { s: TaskStatus }) {
  return <span class={'pill ' + STATUS_TONE[s]}>{STATUS_LABEL[s]}</span>;
}

/** حلقة نسبة الإنجاز. */
function Ring({ pct }: { pct: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <span class={'ring' + (pct >= 100 ? ' full' : '')} role="img" aria-label={`نسبة الإنجاز ${formatPercent(pct)}`}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} class="ring-bg" />
        {pct > 0 && <circle cx="20" cy="20" r={r} class="ring-fg" stroke-dasharray={`${(c * pct) / 100} ${c}`} />}
      </svg>
      <span>{formatPercent(pct)}</span>
    </span>
  );
}

function ProgressBar({ t }: { t: Task }) {
  const p = progress(t);
  if (!p.total && isOpen(t)) return null;
  return (
    <div class="prog">
      <div class="prog-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} aria-label="نسبة الإنجاز">
        <span style={{ width: p.pct + '%' }} />
      </div>
      <span class="prog-text">
        <strong>{formatPercent(p.pct)}</strong>
        {p.total > 0 && (
          <span class="muted">
            {/* الصفر الهندي «٠» نقطة، فلا يُكتب «أُنجز ٠ من…» */}
            {p.done === 0
              ? `${arCount(p.total, 'خطوة واحدة', 'خطوتان', 'خطوات', 'خطوة')}، لم يُنجز منها شيء بعد`
              : `أُنجز ${toArabicDigits(p.done)} من ${arCount(p.total, 'خطوة واحدة', 'خطوتين', 'خطوات', 'خطوة')}`}
          </span>
        )}
      </span>
    </div>
  );
}

async function completeTask(id: string) {
  const r = await updateTask(id, (t) => setStatus(t, 'done'));
  if (!r || r.prev === r.next) return;
  toast('أُنجزت المهمة', 'ok', {
    label: 'تراجع',
    run: () => saveTask(r.prev).then(() => toast('أُعيدت المهمة كما كانت')),
  });
}

// ——— التأجيل ———

export function PostponeSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const today = todayISO();
  const [custom, setCustom] = useState<ISODate | ''>('');
  const options = [
    { label: 'غدًا', d: addDays(today, 1) },
    { label: 'بعد غد', d: addDays(today, 2) },
    { label: 'الأحد القادم', d: addDays(startOfWeek(today), 7) },
    { label: 'بعد أسبوع', d: addDays(today, 7) },
  ].filter((o, i, arr) => arr.findIndex((x) => x.d === o.d) === i);

  const apply = async (d: ISODate) => {
    const r = await updateTask(task.id, (t) => postpone(t, d));
    onClose();
    if (!r) return;
    const rel = relativeDayLabel(d);
    toast(rel ? `أُجّلت إلى ${rel === 'غدًا' ? 'الغد' : rel}` : 'أُجّلت المهمة', 'ok', {
      label: 'تراجع',
      run: () => saveTask(r.prev).then(() => toast('أُعيد الموعد كما كان')),
    });
  };

  return (
    <Sheet title="تأجيل المهمة" onClose={onClose}>
      <div class="form">
        <p class="muted" style={{ margin: 0 }}>
          {task.title}
        </p>
        <div class="card flush">
          <ul class="list">
            {options.map((o) => (
              <li key={o.d}>
                <button type="button" class="row" onClick={() => apply(o.d)}>
                  <span class="row-ico">
                    <Icon name="clock" />
                  </span>
                  <span class="row-main">
                    <span class="row-title">{o.label}</span>
                    <span class="row-sub">
                      <DateText iso={o.d} weekday />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <DateField label="تاريخ آخر" value={custom} onChange={setCustom} />
        <button type="button" class="btn" disabled={!custom} onClick={() => custom && apply(custom)}>
          تأجيل إلى هذا التاريخ
        </button>
        {task.dueAt && !task.allDay && <span class="field-hint">يبقى الوقت كما هو: {formatTime(task.dueAt)}</span>}
      </div>
    </Sheet>
  );
}

// ——— القائمة ———

interface ListState {
  tab: TaskTab;
  query: string;
  filter: TaskFilter;
  showClosed: boolean;
}

/** تبقى حالة القائمة عند فتح مهمة والرجوع منها. */
const listBox = new Box<ListState>({ tab: 'today', query: '', filter: EMPTY_FILTER, showClosed: false });
const TABS: TaskTab[] = ['today', 'week', 'overdue', 'all'];
const HINT_KEY = 'mudir-hint-swipe';

function TaskRow({ t, lookups }: { t: Task; lookups: ReturnType<typeof useLookups> }) {
  const p = progress(t);
  const open = isOpen(t);
  const closedAt = t.doneAt ?? t.updatedAt;
  return (
    <button
      type="button"
      class={'row task-row' + (isOverdue(t) ? ' overdue' : '') + (open ? '' : ' closed')}
      onClick={() => go('tasks/' + t.id)}
    >
      <span class="row-main">
        <span class="row-title">{t.title}</span>
        <span class="row-sub">
          {open ? (
            <>
              <PriorityPill p={t.priority} />
              {t.status !== 'new' && <StatusPill s={t.status} />}
              <Due dueAt={t.dueAt} allDay={t.allDay} />
            </>
          ) : (
            <>
              <StatusPill s={t.status} />
              <DateText iso={splitDateTime(closedAt).date} only="primary" />
            </>
          )}
        </span>
        <span class="row-sub">
          <span>{lookups.staffName(t.assigneeId)}</span>
          {t.officeId && <span>{lookups.officeName(t.officeId)}</span>}
          {t.txnNo && (
            <span class="txn">
              معاملة <Compound text={t.txnNo} />
            </span>
          )}
          {t.attachmentIds.length > 0 && (
            <span class="att-count" aria-label={arCount(t.attachmentIds.length, 'مرفق واحد', 'مرفقان', 'مرفقات', 'مرفقًا')}>
              <Icon name="paperclip" />
              {toArabicDigits(t.attachmentIds.length)}
            </span>
          )}
          <DemoPill demo={t.demo} />
        </span>
      </span>
      {p.total > 0 || !open ? <Ring pct={p.pct} /> : <Icon name="chevron" class="chev" />}
    </button>
  );
}

function FilterSheet({ value, onClose }: { value: TaskFilter; onClose: (f?: TaskFilter) => void }) {
  const [f, setF] = useState<TaskFilter>(value);
  return (
    <Sheet
      title="فلترة المهام"
      onClose={() => onClose()}
      footer={
        <div class="btn-row">
          <button type="button" class="btn" onClick={() => onClose(f)}>
            عرض النتائج
          </button>
          <button type="button" class="btn secondary" onClick={() => onClose(EMPTY_FILTER)}>
            مسح الفلاتر
          </button>
        </div>
      }
    >
      <div class="form">
        <Field label="الجهة">
          <select class="select" value={f.officeId} onChange={(e) => setF({ ...f, officeId: e.currentTarget.value })}>
            <option value="">كل الجهات</option>
            <option value="none">بلا جهة</option>
            <OfficeOptions />
          </select>
        </Field>
        <Field label="المسؤول">
          <select class="select" value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.currentTarget.value })}>
            <option value="">الجميع</option>
            <option value="me">أنا (المدير)</option>
            <StaffOptions />
          </select>
        </Field>
        <Group label="الأولوية">
          <Segmented
            label="الأولوية"
            block
            value={f.priority}
            options={[
              { value: '', label: 'الكل' },
              { value: 'urgent2', label: 'عاجل جدًا' },
              { value: 'urgent', label: 'عاجل' },
              { value: 'normal', label: 'عادي' },
            ]}
            onChange={(v) => setF({ ...f, priority: v as Priority | '' })}
          />
        </Group>
      </div>
    </Sheet>
  );
}

function OfficeOptions() {
  const offices = (useAll('offices') ?? []).sort((a, b) => Number(a.archived) - Number(b.archived) || a.order - b.order);
  return (
    <>
      {offices.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
          {o.archived ? ' (مؤرشفة)' : ''}
        </option>
      ))}
    </>
  );
}

function StaffOptions() {
  const staff = (useAll('staff') ?? []).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'ar'));
  return (
    <>
      {staff.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </>
  );
}

export function TasksScreen() {
  const st = useBox(listBox);
  const tasks = useAll('tasks');
  const lookups = useLookups();
  const [postponing, setPostponing] = useState<Task | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [hint, setHint] = useState(() => localStorage.getItem(HINT_KEY) !== 'off');
  const set = (patch: Partial<ListState>) => listBox.set({ ...listBox.value, ...patch });

  const today = todayISO();
  const now = Date.now();
  const pool = (tasks ?? []).filter((t) => matchesFilter(t, st.filter));
  const searching = normalizeAr(st.query) !== '';
  const counts = Object.fromEntries(TABS.map((tab) => [tab, pool.filter((t) => inTab(t, tab, today, now)).length])) as Record<
    TaskTab,
    number
  >;

  let shown: Task[];
  let closed: Task[] = [];
  if (searching) {
    const res = pool.filter((t) => matchesQuery(t, st.query, lookups));
    shown = res.filter(isOpen).sort(compareTasks);
    closed = res.filter((t) => !isOpen(t)).sort(compareClosed);
  } else {
    shown = pool.filter((t) => inTab(t, st.tab, today, now)).sort(compareTasks);
    if (st.tab === 'all') closed = pool.filter((t) => !isOpen(t)).sort(compareClosed);
  }
  const nFilters = activeFilterCount(st.filter);
  const filterBits = [
    st.filter.officeId && (st.filter.officeId === 'none' ? 'بلا جهة' : lookups.officeName(st.filter.officeId)),
    st.filter.assignee && lookups.staffName(st.filter.assignee === 'me' ? null : st.filter.assignee),
    st.filter.priority && PRIORITY_LABEL[st.filter.priority],
  ].filter(Boolean);

  const renderList = (list: Task[]) => (
    <div class="card flush">
      <ul class="list">
        {list.map((t) => (
          <li key={t.id}>
            {isOpen(t) ? (
              <SwipeRow onLeft={() => completeTask(t.id)} onRight={() => setPostponing(t)}>
                <TaskRow t={t} lookups={lookups} />
              </SwipeRow>
            ) : (
              <TaskRow t={t} lookups={lookups} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  const emptyFor = (tab: TaskTab) => {
    if (tab === 'today')
      return (
        <Empty icon="today" title="لا مهام مستحقة اليوم">
          {counts.overdue > 0 ? (
            <button type="button" class="btn ghost" onClick={() => set({ tab: 'overdue' })}>
              عندك {arCount(counts.overdue, 'مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة')}
            </button>
          ) : counts.week > 0 ? (
            <button type="button" class="btn ghost" onClick={() => set({ tab: 'week' })}>
              عرض مهام هذا الأسبوع
            </button>
          ) : null}
        </Empty>
      );
    if (tab === 'week') return <Empty icon="calendar" title="لا مهام مستحقة هذا الأسبوع" />;
    if (tab === 'overdue') return <Empty icon="check" title="لا مهام متأخرة" />;
    return (
      <Empty icon="tasks" title="لا مهام مفتوحة">
        اضغط «+» لإضافة مهمة.
      </Empty>
    );
  };

  return (
    <>
      <Header
        title="المهام"
        class="hdr-tasks"
        actions={
          <button class="icon-btn" aria-label="مهمة جديدة" onClick={() => go('tasks/new')}>
            <Icon name="plus" />
          </button>
        }
      >
        <div class="search-row">
          <label class="search">
            <Icon name="search" />
            <input
              type="search"
              value={st.query}
              placeholder="ابحث برقم المعاملة أو كلمة"
              aria-label="بحث في المهام"
              enterKeyHint="search"
              onInput={(e) => set({ query: e.currentTarget.value })}
            />
            {st.query && (
              <button type="button" class="search-clear" aria-label="مسح البحث" onClick={() => set({ query: '' })}>
                <Icon name="x" />
              </button>
            )}
          </label>
          <button
            type="button"
            class={'icon-btn filter-btn' + (nFilters ? ' on' : '')}
            aria-label={nFilters ? `الفلاتر (${toArabicDigits(nFilters)})` : 'فلترة'}
            onClick={() => setFiltering(true)}
          >
            <Icon name="filter" />
            {nFilters > 0 && <span class="badge">{toArabicDigits(nFilters)}</span>}
          </button>
        </div>
        {!searching && (
          <div class="tabs" role="tablist" aria-label="تصنيف المهام">
            {TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={st.tab === tab}
                class={(st.tab === tab ? 'on' : '') + (tab === 'overdue' && counts.overdue ? ' alert' : '')}
                onClick={() => set({ tab })}
              >
                {TAB_LABEL[tab]}
                <span class="tab-n">{toArabicDigits(counts[tab])}</span>
              </button>
            ))}
          </div>
        )}
      </Header>
      <main class="content">
        {filterBits.length > 0 && (
          <div class="filter-line">
            <Icon name="filter" />
            <span>{filterBits.join('، ')}</span>
            <button type="button" class="link-btn" onClick={() => set({ filter: EMPTY_FILTER })}>
              مسح
            </button>
          </div>
        )}
        {hint && tasks && tasks.some(isOpen) && (
          <div class="note hint">
            <Icon name="info" />
            <div>اسحب المهمة لليسار لإنجازها، ولليمين لتأجيلها.</div>
            <button
              type="button"
              class="icon-btn"
              aria-label="إخفاء التلميح"
              onClick={() => {
                localStorage.setItem(HINT_KEY, 'off');
                setHint(false);
              }}
            >
              <Icon name="x" />
            </button>
          </div>
        )}
        {tasks === undefined ? null : searching ? (
          shown.length + closed.length ? (
            <>
              <div class="section-title">
                {arCount(shown.length + closed.length, 'نتيجة واحدة', 'نتيجتان', 'نتائج', 'نتيجة')} في كل المهام
              </div>
              {shown.length > 0 && renderList(shown)}
              {closed.length > 0 && (
                <>
                  <div class="section-title">المنجزة والملغاة</div>
                  {renderList(closed)}
                </>
              )}
            </>
          ) : (
            <Empty icon="search" title="لا نتائج">
              جرّب رقم المعاملة أو كلمة من العنوان.
            </Empty>
          )
        ) : (
          <>
            {shown.length ? renderList(shown) : emptyFor(st.tab)}
            {st.tab === 'all' && closed.length > 0 && (
              <>
                <button type="button" class="btn secondary" onClick={() => set({ showClosed: !st.showClosed })}>
                  {st.showClosed ? 'إخفاء المنجزة والملغاة' : `عرض المنجزة والملغاة (${toArabicDigits(closed.length)})`}
                </button>
                {st.showClosed && renderList(closed)}
              </>
            )}
          </>
        )}
      </main>
      {postponing && <PostponeSheet task={postponing} onClose={() => setPostponing(null)} />}
      {filtering && (
        <FilterSheet
          value={st.filter}
          onClose={(f) => {
            setFiltering(false);
            if (f) set({ filter: f });
          }}
        />
      )}
    </>
  );
}

// ——— صفحة المهمة ———

function LogList({ t }: { t: Task }) {
  const [all, setAll] = useState(false);
  const list = [...t.log].reverse();
  const shown = all ? list : list.slice(0, 8);
  return (
    <>
      <ul class="log">
        {shown.map((e, i) => (
          <li key={e.at + i}>
            <span class="log-at">
              <DateText iso={splitDateTime(e.at).date} only="primary" />
              <span>{formatTime(e.at)}</span>
            </span>
            <span class="log-text">
              {e.text}
              {e.date && (
                <>
                  {' '}
                  <DateText iso={e.date} />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button type="button" class="btn ghost" onClick={() => setAll(true)}>
          عرض السجل كاملًا ({toArabicDigits(list.length)})
        </button>
      )}
    </>
  );
}

export function TaskDetail({ id }: { id: string }) {
  const t = useLive(async () => (await get('tasks', id)) ?? null, ['tasks'], [id]);
  const sourceEventId = t?.source?.type === 'event' ? t.source.id : null;
  const sourceEvent = useLive(async () => (sourceEventId ? ((await get('events', sourceEventId)) ?? null) : null), ['events'], [sourceEventId]);
  const lookups = useLookups();
  const [postponing, setPostponing] = useState(false);
  const [stepText, setStepText] = useState('');
  const [logText, setLogText] = useState('');

  if (t === undefined) return <Header title="المهمة" back="tasks" />;
  if (t === null) {
    return (
      <>
        <Header title="المهمة" back="tasks" />
        <main class="content">
          <Empty icon="tasks" title="لم تعد هذه المهمة موجودة" />
        </main>
      </>
    );
  }

  const open = isOpen(t);
  const change = (fn: (x: Task) => Task) => updateTask(t.id, fn);

  const addStep = async (e: Event) => {
    e.preventDefault();
    const text = stepText.trim();
    if (!text) return;
    await change((x) => withLog({ ...x, steps: [...x.steps, { id: newId(), text, done: false }] }, `أُضيفت خطوة: ${text}`, nowISO()));
    setStepText('');
  };

  const addLog = async (e: Event) => {
    e.preventDefault();
    const text = logText.trim();
    if (!text) return;
    await change((x) => withLog(x, text, nowISO()));
    setLogText('');
    toast('أُضيف التحديث إلى السجل');
  };

  const del = async () => {
    const ok = await confirmDialog({
      title: 'حذف المهمة؟',
      message: 'تُحذف المهمة ومرفقاتها وسجلها نهائيًا. إن أردت إبقاءها للرجوع إليها فاجعل حالتها «ملغاة».',
      confirmText: 'حذف نهائيًا',
      danger: true,
    });
    if (!ok) return;
    await deleteTask(t.id);
    toast('حُذفت المهمة');
    goBack('tasks');
  };

  return (
    <>
      <Header
        title="المهمة"
        back="tasks"
        actions={
          <button class="icon-btn" aria-label="تعديل المهمة" onClick={() => go(`tasks/${t.id}/edit`)}>
            <Icon name="edit" />
          </button>
        }
      />
      <main class="content">
        <section class="card task-head">
          <h2>{t.title}</h2>
          <div class="pills">
            <PriorityPill p={t.priority} all />
            <StatusPill s={t.status} />
            {isOverdue(t) && <span class="pill danger">متأخرة</span>}
            <DemoPill demo={t.demo} />
          </div>
          <ProgressBar t={t} />
          {allStepsDone(t) && (
            <Note icon="check">
              اكتملت كل الخطوات. هل أُنجزت المهمة؟
            </Note>
          )}
          {open ? (
            <div class="btn-row">
              <button type="button" class="btn" onClick={() => completeTask(t.id)}>
                <Icon name="check" />
                تم الإنجاز
              </button>
              <button type="button" class="btn secondary" onClick={() => setPostponing(true)}>
                <Icon name="clock" />
                تأجيل
              </button>
            </div>
          ) : (
            <button type="button" class="btn secondary" onClick={() => change((x) => setStatus(x, 'doing'))}>
              <Icon name="history" />
              إعادة فتح المهمة
            </button>
          )}
        </section>

        <section class="card">
          <dl class="kv kv-task">
            {t.action && (
              <>
                <dt>الإجراء المطلوب</dt>
                <dd class="pre">{t.action}</dd>
              </>
            )}
            <dt>المسؤول</dt>
            <dd>{lookups.staffName(t.assigneeId)}</dd>
            {t.officeId && (
              <>
                <dt>الجهة</dt>
                <dd>{lookups.officeName(t.officeId)}</dd>
              </>
            )}
            <dt>الموعد النهائي</dt>
            <dd>
              {t.dueAt ? (
                <span class="dd-stack">
                  <DateText iso={splitDateTime(t.dueAt).date} weekday />
                  <span class="muted">
                    {relativeDayLabel(splitDateTime(t.dueAt).date) ?? ''} {t.allDay ? 'خلال اليوم' : formatTime(t.dueAt)}
                  </span>
                </span>
              ) : (
                'بلا موعد'
              )}
            </dd>
            {t.dueAt && (
              <>
                <dt>التذكير</dt>
                <dd>{formatLead(t.remindBefore)}</dd>
              </>
            )}
            {t.txnNo && (
              <>
                <dt>رقم المعاملة</dt>
                <dd>
                  <Compound text={t.txnNo} />
                </dd>
              </>
            )}
            {t.txnDate && (
              <>
                <dt>تاريخ المعاملة</dt>
                <dd>
                  <DateText iso={t.txnDate} />
                </dd>
              </>
            )}
            {t.source?.type === 'directive' && (
              <>
                <dt>المصدر</dt>
                <dd>توجيه من المدير</dd>
              </>
            )}
            {t.source?.type === 'event' && (
              <>
                <dt>المصدر</dt>
                <dd>
                  {sourceEvent ? (
                    <button type="button" class="link-btn" onClick={() => go('events/' + sourceEvent.id)}>
                      قرار اجتماع: {sourceEvent.title}
                    </button>
                  ) : (
                    'قرار اجتماع (حُذف الاجتماع)'
                  )}
                </dd>
              </>
            )}
          </dl>
          <Field label="الحالة">
            <select
              class="select"
              value={t.status}
              onChange={(e) => {
                // تُقرأ القيمة قبل أي انتظار: currentTarget يُمسح بعد انتهاء الحدث
                const v = e.currentTarget.value as TaskStatus;
                change((x) => setStatus(x, v));
              }}
            >
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="tasks" />
            خطوات التنفيذ
          </div>
          {t.steps.length > 0 ? (
            <ul class="steps">
              {t.steps.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={s.done}
                    class={'step' + (s.done ? ' done' : '')}
                    onClick={() => change((x) => toggleStep(x, s.id))}
                  >
                    <span class="box">{s.done && <Icon name="check" />}</span>
                    <span>{s.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted small" style={{ margin: '0 0 10px' }}>
              قسّم المهمة إلى خطوات، فتُحسب نسبة إنجازها تلقائيًا.
            </p>
          )}
          <form class="inline-add" onSubmit={addStep}>
            <input
              class="input"
              value={stepText}
              placeholder="خطوة جديدة"
              aria-label="خطوة جديدة"
              onInput={(e) => setStepText(e.currentTarget.value)}
            />
            <button type="submit" class="icon-btn solid" aria-label="إضافة الخطوة" disabled={!stepText.trim()}>
              <Icon name="plus" />
            </button>
          </form>
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="paperclip" />
            المرفقات
          </div>
          <Attachments ownerId={t.id} />
        </section>

        {t.notes && (
          <section class="card">
            <div class="card-title">
              <Icon name="note" />
              ملاحظات
            </div>
            <p class="pre" style={{ margin: 0 }}>
              {t.notes}
            </p>
          </section>
        )}

        <section class="card">
          <div class="card-title">
            <Icon name="history" />
            سجل التحديثات
          </div>
          <form class="inline-add" onSubmit={addLog}>
            <input
              class="input"
              value={logText}
              placeholder="أضف تحديثًا، مثل: اتصلت بالمكتب"
              aria-label="تحديث جديد"
              onInput={(e) => setLogText(e.currentTarget.value)}
            />
            <button type="submit" class="icon-btn solid" aria-label="إضافة التحديث" disabled={!logText.trim()}>
              <Icon name="plus" />
            </button>
          </form>
          <LogList t={t} />
        </section>

        <div class="btn-row">
          <button type="button" class="btn secondary" onClick={() => go(`tasks/${t.id}/edit`)}>
            <Icon name="edit" />
            تعديل
          </button>
          <button type="button" class="btn danger" onClick={del}>
            <Icon name="trash" />
            حذف
          </button>
        </div>
      </main>
      {postponing && <PostponeSheet task={t} onClose={() => setPostponing(false)} />}
    </>
  );
}

// ——— النموذج الكامل ———

const REMIND_OPTIONS = [
  { value: 0, label: 'بلا' },
  { value: 60, label: 'ساعة' },
  { value: 180, label: '٣ ساعات' },
  { value: 1440, label: 'يوم' },
  { value: 2880, label: 'يومان' },
];

function StepsEditor({ steps, onChange }: { steps: TaskStep[]; onChange: (s: TaskStep[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const v = text.trim();
    if (!v) return;
    onChange([...steps, { id: newId(), text: v, done: false }]);
    setText('');
  };
  const move = (i: number, d: number) => {
    const next = [...steps];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div class="steps-edit">
      {steps.map((s, i) => (
        <div class="step-edit" key={s.id}>
          <span class={'box' + (s.done ? ' on' : '')} aria-hidden="true">
            {s.done && <Icon name="check" />}
          </span>
          <input
            class="input"
            value={s.text}
            aria-label={`الخطوة ${toArabicDigits(i + 1)}`}
            onInput={(e) => onChange(steps.map((x) => (x.id === s.id ? { ...x, text: e.currentTarget.value } : x)))}
          />
          <button type="button" class="icon-btn" aria-label="تقديم الخطوة" disabled={i === 0} onClick={() => move(i, -1)}>
            <Icon name="up" />
          </button>
          <button type="button" class="icon-btn" aria-label="حذف الخطوة" onClick={() => onChange(steps.filter((x) => x.id !== s.id))}>
            <Icon name="x" />
          </button>
        </div>
      ))}
      <div class="inline-add">
        <input
          class="input"
          value={text}
          placeholder={steps.length ? 'خطوة أخرى' : 'أول خطوة'}
          aria-label="خطوة جديدة"
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" class="icon-btn solid" aria-label="إضافة الخطوة" disabled={!text.trim()} onClick={add}>
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}

interface Draft {
  title: string;
  action: string;
  txnNo: string;
  txnDate: ISODate | '';
  officeId: string;
  assignee: string;
  date: ISODate | '';
  time: string;
  remind: number;
  priority: Priority;
  status: TaskStatus;
  steps: TaskStep[];
  notes: string;
}

function draftFrom(t: Task): Draft {
  const due = t.dueAt ? splitDateTime(t.dueAt) : null;
  return {
    title: t.title,
    action: t.action ?? '',
    txnNo: t.txnNo ?? '',
    txnDate: t.txnDate ?? '',
    officeId: t.officeId ?? '',
    assignee: t.assigneeId ?? 'me',
    date: due?.date ?? '',
    time: due && !t.allDay ? due.time : '',
    remind: t.remindBefore ?? 0,
    priority: t.priority,
    status: t.status,
    steps: t.steps,
    notes: t.notes ?? '',
  };
}

function newDraft(settings: Settings): Draft {
  const q = taskDraftBox.value;
  return {
    title: q?.title ?? '',
    action: '',
    txnNo: '',
    txnDate: '',
    officeId: '',
    assignee: q?.assignee ?? 'me',
    date: q?.date ?? '',
    time: q?.time ?? '',
    remind: settings.reminderDefaults.taskMin,
    priority: q?.priority ?? 'normal',
    status: 'new',
    steps: [],
    notes: '',
  };
}

export function TaskEditor({ id, settings }: { id?: string; settings: Settings }) {
  const existing = useLive(async () => (id ? ((await get('tasks', id)) ?? null) : null), ['tasks'], [id]);
  if (id && existing === undefined) return <Header title="تعديل المهمة" back={`tasks/${id}`} />;
  if (id && !existing) {
    return (
      <>
        <Header title="تعديل المهمة" back="tasks" />
        <main class="content">
          <Empty icon="tasks" title="لم تعد هذه المهمة موجودة" />
        </main>
      </>
    );
  }
  return <EditorForm task={existing ?? null} settings={settings} />;
}

function EditorForm({ task, settings }: { task: Task | null; settings: Settings }) {
  const isNew = !task;
  // المهمة الجديدة تأخذ معرّفها من البداية حتى تُحفظ مرفقاتها قبل حفظها
  const taskId = useRef(task?.id ?? newId()).current;
  const initial = useRef<Draft>(task ? draftFrom(task) : newDraft(settings)).current;
  const [d, setD] = useState<Draft>(initial);
  const [tried, setTried] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    taskDraftBox.set(null);
  }, []);

  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const back = isNew ? 'tasks' : `tasks/${taskId}`;

  const leave = async () => {
    if (dirty && !(await confirmDialog({ title: 'تجاهل التعديلات؟', confirmText: 'تجاهل', cancelText: 'متابعة التعديل', danger: true })))
      return;
    if (isNew) {
      for (const a of await attachmentsFor(taskId)) await remove('attachments', a.id);
    }
    goBack(back);
  };

  const save = async (e?: Event) => {
    e?.preventDefault();
    setTried(true);
    if (!d.title.trim()) {
      document.getElementById('task-title')?.focus();
      return;
    }
    const now = nowISO();
    const dueAt = d.date ? (d.time ? combineDateTime(d.date, d.time) : endOfDayISO(d.date)) : null;
    const steps = d.steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text);
    const fields = {
      title: d.title.trim(),
      action: d.action.trim() || undefined,
      txnNo: normalizeTxnNo(d.txnNo) || undefined,
      txnDate: d.txnDate || null,
      officeId: d.officeId || null,
      assigneeId: d.assignee === 'me' ? null : d.assignee,
      dueAt,
      allDay: !!dueAt && !d.time,
      remindBefore: dueAt && d.remind ? d.remind : null,
      priority: d.priority,
      steps,
      notes: d.notes.trim() || undefined,
    };
    if (!task) {
      const attachmentIds = (await attachmentsFor(taskId)).map((a) => a.id);
      let t: Task = {
        id: taskId,
        createdAt: now,
        updatedAt: now,
        ...fields,
        status: 'new',
        attachmentIds,
        log: [{ at: now, text: 'أُنشئت المهمة' }],
        source: null,
        doneAt: null,
      };
      if (d.status !== 'new') t = setStatus(t, d.status, now);
      await saveTask(t);
      toast('حُفظت المهمة');
      replaceRoute('tasks/' + taskId);
    } else {
      const fresh = (await get('tasks', task.id)) ?? task;
      let next: Task = { ...fresh, ...fields };
      const changed = describeEdit(fresh, next);
      if (changed.length) next = withLog(next, `عُدّل: ${changed.join('، ')}`, now);
      if (d.status !== fresh.status) next = setStatus(next, d.status, now);
      await saveTask(next);
      toast('حُفظت التعديلات');
      goBack(back);
    }
  };

  return (
    <>
      <Header
        title={isNew ? 'مهمة جديدة' : 'تعديل المهمة'}
        back={back}
        onBack={leave}
        actions={
          <button type="submit" form="task-form" class="hdr-btn">
            حفظ
          </button>
        }
      />
      <main class="content">
        <form id="task-form" class="form card" onSubmit={save} noValidate>
          <Field label="عنوان المهمة" error={tried && !d.title.trim() ? 'اكتب عنوان المهمة' : null}>
            <input
              id="task-title"
              class="input"
              value={d.title}
              placeholder="مثل: الرد على خطاب مكتب مصر"
              autoFocus={isNew && !d.title}
              onInput={(e) => set('title', e.currentTarget.value)}
            />
          </Field>
          <Field label="الإجراء المطلوب">
            <textarea
              class="textarea"
              rows={3}
              value={d.action}
              placeholder="ماذا يجب أن يُعمل بالضبط؟"
              onInput={(e) => set('action', e.currentTarget.value)}
            />
          </Field>
          <Field
            label="رقم المعاملة (اختياري)"
            hint={
              d.txnNo.trim() ? (
                <>
                  يظهر هكذا: <Compound text={normalizeTxnNo(d.txnNo)} />
                </>
              ) : (
                'مثل: 308/455/48'
              )
            }
          >
            <input
              class="input txn-input"
              dir="ltr"
              inputMode="text"
              autoComplete="off"
              value={d.txnNo}
              onInput={(e) => set('txnNo', e.currentTarget.value)}
            />
          </Field>
          {(d.txnNo.trim() || d.txnDate) && (
            <DateField label="تاريخ المعاملة" value={d.txnDate} onChange={(v) => set('txnDate', v)} optional />
          )}
          <Field label="الجهة">
            <OfficeSelect value={d.officeId} onChange={(v) => set('officeId', v)} />
          </Field>
          <Field label="المسؤول">
            <StaffSelect value={d.assignee} onChange={(v) => set('assignee', v)} withMe />
          </Field>
        </form>

        <section class="card form">
          <DateField label="الموعد النهائي" value={d.date} onChange={(v) => set('date', v)} optional />
          {d.date && (
            <>
              <Field label="الوقت (اختياري)" hint={d.time ? undefined : 'بلا وقت: تُستحق خلال اليوم'}>
                <input class="input" type="time" value={d.time} onInput={(e) => set('time', e.currentTarget.value)} />
              </Field>
              <Group label="التذكير قبل الموعد" hint="يظهر عند فتح التطبيق، ويصلك إشعارًا إن سمحت بالإشعارات.">
                <Segmented label="التذكير قبل الموعد" block value={d.remind} options={REMIND_OPTIONS} onChange={(v) => set('remind', v)} />
              </Group>
            </>
          )}
          <Group label="الأولوية">
            <Segmented
              label="الأولوية"
              block
              value={d.priority}
              options={[
                { value: 'urgent2', label: 'عاجل جدًا' },
                { value: 'urgent', label: 'عاجل' },
                { value: 'normal', label: 'عادي' },
              ]}
              onChange={(v) => set('priority', v)}
            />
          </Group>
          <Field label="الحالة">
            <select class="select" value={d.status} onChange={(e) => set('status', e.currentTarget.value as TaskStatus)}>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="tasks" />
            خطوات التنفيذ
          </div>
          <StepsEditor steps={d.steps} onChange={(v) => set('steps', v)} />
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="paperclip" />
            المرفقات
          </div>
          <Attachments ownerId={taskId} />
          {isNew && <span class="field-hint">تُحفظ المرفقات مع المهمة.</span>}
        </section>

        <section class="card">
          <Field label="ملاحظات">
            <textarea class="textarea" rows={3} value={d.notes} onInput={(e) => set('notes', e.currentTarget.value)} />
          </Field>
        </section>

        <button type="submit" form="task-form" class="btn">
          <Icon name="check" />
          حفظ المهمة
        </button>
      </main>
    </>
  );
}
