// المواعيد والاجتماعات: عرض يومي وأسبوعي وشهري بالتقويمين، وصفحة الموعد بمحضره
// وقراراته، ونموذج الموعد الكامل.

import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { Attachments } from '../components/Attachments';
import { DateText } from '../components/Compound';
import { DateField } from '../components/DateField';
import { DemoPill, Empty, Field, Group, Note, Segmented } from '../components/Form';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { StaffSelect } from '../components/Pickers';
import { Box, useBox } from '../lib/box';
import { hijriLong } from '../lib/compound';
import {
  combineDateTime,
  endOfDayISO,
  formatDuration,
  formatLead,
  formatTime,
  formatTimeRange,
  pad2,
  relTime,
  relativeDayLabel,
  splitDateTime,
  todayISO,
  weekdayName,
  type ISODate,
} from '../lib/dates';
import { get, newId, nowISO, put, remove } from '../lib/db';
import { toArabicDigits } from '../lib/digits';
import {
  attendeesLabel,
  conflictsWith,
  dayNum,
  eventState,
  eventsOn,
  monthGrid,
  monthOf,
  monthTitle,
  otherCalSpan,
  parseAttendees,
  rangeTitle,
  shiftPeriod,
  weekDays,
  WEEKDAY_SHORT,
  type CalView,
} from '../lib/events';
import { convertDecision, deleteEvent, updateEvent } from '../lib/eventStore';
import { eventToICS, icsFileName } from '../lib/ics';
import { useAll, useLive, useSettings } from '../lib/live';
import { go, goBack, replaceRoute } from '../lib/router';
import { attachmentsFor } from '../lib/taskStore';
import type { Decision, EventRec, PrimaryCal, Priority, Settings } from '../lib/types';
import { confirmDialog, eventDraftBox, PrefsContext, toast } from '../ui';
import { StatusPill } from './Tasks';

/** الوقت الحالي، يتجدد كل نصف دقيقة (لحالة «جارٍ الآن» و«انتهى»). */
function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** الرابط يُعرض رابطًا فقط إن كان http أو https. */
export function safeLink(link?: string): string | null {
  if (!link?.trim()) return null;
  try {
    const u = new URL(link.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** يكمل «meet.example.com/x» إلى https://، ويرفض غير http(s). */
function normalizeLink(raw: string): { link: string; ok: boolean } {
  const s = raw.trim();
  if (!s) return { link: '', ok: true };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s;
  const ok = !!safeLink(withScheme) && /\./.test(new URL(withScheme).hostname);
  return { link: ok ? new URL(withScheme).href : s, ok };
}

// ——— صف الموعد ———

function EventRow({ e, now }: { e: EventRec; now: number }) {
  const st = eventState(e, now);
  return (
    <button type="button" class={'row ev-row ' + st} onClick={() => go('events/' + e.id)}>
      <span class="time ev-time">
        <span>{formatTime(e.startAt)}</span>
        <small>{formatDuration(e.durationMin)}</small>
      </span>
      <span class="row-main">
        <span class="row-title">{e.title}</span>
        <span class="row-sub">
          {st === 'now' && <span class="pill ok">جارٍ الآن</span>}
          {st === 'ended' && <span class="pill">انتهى</span>}
          {e.place ? <span>{e.place}</span> : e.link ? <span>اجتماع عن بُعد</span> : null}
          {e.attendees.length > 0 && <span>{attendeesLabel(e.attendees.length)}</span>}
          {e.decisions.length > 0 && <span>القرارات: {toArabicDigits(e.decisions.length)}</span>}
          <DemoPill demo={e.demo} />
        </span>
      </span>
      <span class="row-end">
        <Icon name="chevron" />
      </span>
    </button>
  );
}

function EventList({ list, now }: { list: EventRec[]; now: number }) {
  return (
    <div class="card flush">
      <ul class="list">
        {list.map((e) => (
          <li key={e.id}>
            <EventRow e={e} now={now} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function addOn(date: ISODate) {
  eventDraftBox.set({ title: '', date: date < todayISO() ? todayISO() : date, time: '', duration: 60 });
  go('events/new');
}

// ——— شاشة المواعيد ———

interface CalState {
  view: CalView;
  date: ISODate;
  /** تقويم العرض الشهري؛ null = التقويم الأساسي */
  monthCal: PrimaryCal | null;
}
const calBox = new Box<CalState>({ view: 'week', date: todayISO(), monthCal: null });

const VIEW_LABEL: Record<CalView, string> = { day: 'يوم', week: 'أسبوع', month: 'شهر' };

export function EventsScreen() {
  const st = useBox(calBox);
  const events = useAll('events');
  const { primaryCal } = useContext(PrefsContext);
  const now = useNow();
  const today = todayISO();
  const cal = st.view === 'month' ? (st.monthCal ?? primaryCal) : primaryCal;
  const other: PrimaryCal = cal === 'hijri' ? 'greg' : 'hijri';
  const set = (patch: Partial<CalState>) => calBox.set({ ...calBox.value, ...patch });
  const move = (n: number) => set({ date: shiftPeriod(st.view, st.date, n, cal) });

  let title = '';
  let sub = '';
  let hasToday = st.date === today;
  if (st.view === 'day') {
    const rel = relativeDayLabel(st.date);
    title = (rel ? rel + '، ' : '') + weekdayName(st.date);
  } else if (st.view === 'week') {
    const days = weekDays(st.date);
    title = rangeTitle(days[0], days[6], cal);
    sub = rangeTitle(days[0], days[6], other);
    hasToday = days.includes(today);
  } else {
    const ref = monthOf(st.date, cal);
    title = monthTitle(ref);
    sub = otherCalSpan(ref);
    const t = monthOf(today, cal);
    hasToday = t.y === ref.y && t.m === ref.m;
  }

  const all = events ?? [];
  return (
    <>
      <Header
        title="المواعيد"
        actions={
          <button class="icon-btn" aria-label="موعد جديد" onClick={() => addOn(st.date)}>
            <Icon name="plus" />
          </button>
        }
      >
        <div class="tabs three" role="tablist" aria-label="طريقة العرض">
          {(['day', 'week', 'month'] as CalView[]).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={st.view === v} class={'tab' + (st.view === v ? ' on' : '')} onClick={() => set({ view: v })}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
      </Header>
      <main class="content">
        <div class="period">
          <button type="button" class="icon-btn" aria-label="السابق" onClick={() => move(-1)}>
            <Icon name="chevronR" />
          </button>
          <div class="period-title">
            <strong>{title}</strong>
            {st.view === 'day' ? <DateText iso={st.date} long /> : <span class="muted small">{sub}</span>}
          </div>
          <button type="button" class="icon-btn" aria-label="التالي" onClick={() => move(1)}>
            <Icon name="chevron" />
          </button>
        </div>
        {!hasToday && (
          <button type="button" class="link-btn period-today" onClick={() => set({ date: today })}>
            العودة إلى اليوم
          </button>
        )}
        {events === undefined ? null : st.view === 'day' ? (
          <DayView date={st.date} events={all} now={now} />
        ) : st.view === 'week' ? (
          <WeekView date={st.date} events={all} now={now} onDay={(d) => set({ view: 'day', date: d })} />
        ) : (
          <MonthView
            date={st.date}
            cal={cal}
            events={all}
            now={now}
            onCal={(c) => set({ monthCal: c })}
            onPick={(d) => set({ date: d })}
          />
        )}
      </main>
    </>
  );
}

function DayView({ date, events, now }: { date: ISODate; events: EventRec[]; now: number }) {
  const list = eventsOn(events, date);
  if (!list.length) {
    return (
      <Empty icon="calendar" title="لا مواعيد في هذا اليوم">
        <button type="button" class="btn secondary" onClick={() => addOn(date)}>
          <Icon name="plus" />
          إضافة موعد
        </button>
      </Empty>
    );
  }
  return <EventList list={list} now={now} />;
}

function WeekView({ date, events, now, onDay }: { date: ISODate; events: EventRec[]; now: number; onDay: (d: ISODate) => void }) {
  const today = todayISO();
  return (
    <div class="week">
      {weekDays(date).map((d) => {
        const list = eventsOn(events, d);
        return (
          <section key={d} class={'wk-day' + (d === today ? ' today' : '') + (d < today ? ' past' : '')}>
            <button type="button" class="wk-head" onClick={() => onDay(d)} aria-label={`${weekdayName(d)} ${hijriLong(d)}: عرض اليوم`}>
              <span class="wk-name">{d === today ? 'اليوم' : weekdayName(d)}</span>
              <DateText iso={d} />
              {!list.length && <span class="wk-empty">لا مواعيد</span>}
            </button>
            {list.length > 0 && <EventList list={list} now={now} />}
          </section>
        );
      })}
    </div>
  );
}

function MonthView({
  date,
  cal,
  events,
  now,
  onCal,
  onPick,
}: {
  date: ISODate;
  cal: PrimaryCal;
  events: EventRec[];
  now: number;
  onCal: (c: PrimaryCal) => void;
  onPick: (d: ISODate) => void;
}) {
  const ref = monthOf(date, cal);
  const other: PrimaryCal = cal === 'hijri' ? 'greg' : 'hijri';
  const today = todayISO();
  const counts = new Map<ISODate, number>();
  for (const e of events) {
    const d = splitDateTime(e.startAt).date;
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const list = eventsOn(events, date);
  return (
    <>
      <Segmented
        label="تقويم الشهر"
        block
        value={cal}
        options={[
          { value: 'hijri', label: 'هجري' },
          { value: 'greg', label: 'ميلادي' },
        ]}
        onChange={onCal}
      />
      <div class="month card" role="grid" aria-label={monthTitle(ref)}>
        <div class="month-row month-head" role="row">
          {WEEKDAY_SHORT.map((n) => (
            <span key={n} role="columnheader">
              {n}
            </span>
          ))}
        </div>
        {monthGrid(ref).map((week) => (
          <div key={week[0]} class="month-row" role="row">
            {week.map((d) => {
              const n = counts.get(d) ?? 0;
              const inMonth = monthOf(d, cal).m === ref.m;
              const cls = ['md', inMonth ? '' : 'out', d === today ? 'today' : '', d === date ? 'sel' : ''].filter(Boolean).join(' ');
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  class={cls}
                  aria-selected={d === date}
                  aria-label={`${weekdayName(d)} ${hijriLong(d)}${n ? `، ${n === 1 ? 'موعد واحد' : 'مواعيد: ' + toArabicDigits(n)}` : ''}`}
                  onClick={() => onPick(d)}
                >
                  <span class="md-1">{toArabicDigits(dayNum(d, cal))}</span>
                  <span class="md-2">{toArabicDigits(dayNum(d, other))}</span>
                  <span class="md-dots" aria-hidden="true">
                    {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div class="section-title">
        {relativeDayLabel(date) ? relativeDayLabel(date) + '، ' : ''}
        <DateText iso={date} weekday />
      </div>
      {list.length ? (
        <EventList list={list} now={now} />
      ) : (
        <div class="wk-none">
          <span class="muted">لا مواعيد في هذا اليوم</span>
          <button type="button" class="link-btn" onClick={() => addOn(date)}>
            إضافة موعد
          </button>
        </div>
      )}
    </>
  );
}

// ——— ملف التقويم ———

function icsFile(e: EventRec): File {
  return new File([eventToICS(e)], icsFileName(e), { type: 'text/calendar' });
}

function downloadICS(e: EventRec) {
  const file = icsFile(e);
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast('جُهّز ملف التقويم؛ افتحه لإضافة الموعد');
}

async function shareICS(e: EventRec) {
  const file = icsFile(e);
  try {
    await navigator.share({ files: [file], title: e.title });
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast('تعذّرت المشاركة', 'error');
  }
}

const canShareFiles = () => {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'x.ics', { type: 'text/calendar' })] });
  } catch {
    return false;
  }
};

// ——— صفحة الموعد ———

function useStaffName() {
  const staff = useAll('staff');
  return (id: string | null | undefined) => (id ? (staff?.find((s) => s.id === id)?.name ?? 'موظف محذوف') : 'أنا');
}

function DecisionItem({ e, d, onConvert }: { e: EventRec; d: Decision; onConvert: () => void }) {
  const task = useLive(async () => (d.taskId ? ((await get('tasks', d.taskId)) ?? null) : null), ['tasks'], [d.taskId]);
  const staffName = useStaffName();
  const del = async () => {
    const ok = await confirmDialog({
      title: 'حذف القرار؟',
      message: task ? 'تبقى المهمة التي حُوّل إليها.' : undefined,
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    await updateEvent(e.id, (x) => ({ ...x, decisions: x.decisions.filter((y) => y.id !== d.id) }));
  };
  return (
    <li class="decision">
      <div class="decision-text">{d.text}</div>
      <div class="decision-foot">
        {task ? (
          <>
            <StatusPill s={task.status} />
            <span class="muted small">المسؤول: {staffName(task.assigneeId)}</span>
            <button type="button" class="link-btn" onClick={() => go('tasks/' + task.id)}>
              فتح المهمة
            </button>
          </>
        ) : task === null ? (
          <button type="button" class="btn secondary sm" onClick={onConvert}>
            <Icon name="tasks" />
            تحويل القرار إلى مهمة
          </button>
        ) : null}
        <button type="button" class="icon-btn" aria-label={'حذف القرار: ' + d.text} onClick={del}>
          <Icon name="trash" />
        </button>
      </div>
    </li>
  );
}

function MinutesCard({ e }: { e: EventRec }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(e.minutes ?? '');
  const save = async (ev: Event) => {
    ev.preventDefault();
    await updateEvent(e.id, (x) => ({ ...x, minutes: text.trim() || undefined }));
    setEditing(false);
    toast('حُفظ المحضر');
  };
  return (
    <section class="card">
      <div class="card-title">
        <Icon name="minutes" />
        المحضر
      </div>
      {editing ? (
        <form class="form" onSubmit={save}>
          <textarea
            class="textarea"
            rows={6}
            value={text}
            autoFocus
            aria-label="نص المحضر"
            placeholder="ملخص ما دار في الاجتماع"
            onInput={(x) => setText(x.currentTarget.value)}
          />
          <div class="btn-row">
            <button type="submit" class="btn">
              <Icon name="check" />
              حفظ المحضر
            </button>
            <button
              type="button"
              class="btn secondary"
              onClick={() => {
                setText(e.minutes ?? '');
                setEditing(false);
              }}
            >
              إلغاء
            </button>
          </div>
        </form>
      ) : e.minutes ? (
        <>
          <p class="pre" style={{ margin: '0 0 12px' }}>
            {e.minutes}
          </p>
          <button type="button" class="btn ghost" onClick={() => setEditing(true)}>
            <Icon name="edit" />
            تعديل المحضر
          </button>
        </>
      ) : (
        <>
          <p class="muted small" style={{ margin: '0 0 10px' }}>
            {eventState(e) === 'upcoming' ? 'يُكتب بعد الاجتماع: ملخص مختصر لما دار فيه.' : 'لم يُكتب المحضر بعد.'}
          </p>
          <button type="button" class="btn secondary" onClick={() => setEditing(true)}>
            <Icon name="edit" />
            كتابة المحضر
          </button>
        </>
      )}
    </section>
  );
}

export function EventDetail({ id }: { id: string }) {
  const e = useLive(async () => (await get('events', id)) ?? null, ['events'], [id]);
  const events = useAll('events');
  const now = useNow();
  const [decText, setDecText] = useState('');
  const [converting, setConverting] = useState<Decision | null>(null);

  if (e === undefined) return <Header title="الموعد" back="events" />;
  if (e === null) {
    return (
      <>
        <Header title="الموعد" back="events" />
        <main class="content">
          <Empty icon="calendar" title="لم يعد هذا الموعد موجودًا" />
        </main>
      </>
    );
  }

  const st = eventState(e, now);
  const date = splitDateTime(e.startAt).date;
  const link = safeLink(e.link);
  const clashes = st === 'ended' ? [] : conflictsWith(e, events ?? [], e.id);

  const addDecision = async (ev: Event) => {
    ev.preventDefault();
    const text = decText.trim();
    if (!text) return;
    await updateEvent(e.id, (x) => ({ ...x, decisions: [...x.decisions, { id: newId(), text, taskId: null }] }));
    setDecText('');
  };

  const del = async () => {
    const ok = await confirmDialog({
      title: 'حذف الموعد؟',
      message: 'يُحذف الموعد ومحضره وقراراته ومرفقاته. المهام التي حُوّلت من قراراته تبقى.',
      confirmText: 'حذف نهائيًا',
      danger: true,
    });
    if (!ok) return;
    await deleteEvent(e.id);
    toast('حُذف الموعد');
    goBack('events');
  };

  return (
    <>
      <Header
        title="الموعد"
        back="events"
        actions={
          <button class="icon-btn" aria-label="تعديل الموعد" onClick={() => go(`events/${e.id}/edit`)}>
            <Icon name="edit" />
          </button>
        }
      />
      <main class="content">
        <section class="card task-head ev-head">
          <h2>{e.title}</h2>
          <div class="pills">
            {st === 'now' && <span class="pill ok">جارٍ الآن</span>}
            {st === 'ended' && <span class="pill">انتهى</span>}
            {st === 'upcoming' && <span class="pill info">{relTime(e.startAt, now)}</span>}
            <DemoPill demo={e.demo} />
          </div>
          <div class="ev-when">
            <DateText iso={date} long weekday />
            <span class="ev-time-range">
              {relativeDayLabel(date) ? relativeDayLabel(date) + '، ' : ''}
              {formatTimeRange(e.startAt, e.durationMin)}
            </span>
          </div>
          {clashes.length > 0 && (
            <Note tone="warn" icon="alert">
              يتداخل مع: {clashes.map((c) => `${c.title} (${formatTime(c.startAt)})`).join('، ')}
            </Note>
          )}
        </section>

        <section class="card">
          <dl class="kv kv-task">
            <dt>المدة</dt>
            <dd>{formatDuration(e.durationMin)}</dd>
            {e.place && (
              <>
                <dt>المكان</dt>
                <dd>{e.place}</dd>
              </>
            )}
            {e.link && (
              <>
                <dt>الرابط</dt>
                <dd>
                  {link ? (
                    <a class="ev-link" href={link} target="_blank" rel="noopener noreferrer" dir="ltr">
                      {link.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </a>
                  ) : (
                    <bdi dir="ltr">{e.link}</bdi>
                  )}
                </dd>
              </>
            )}
            <dt>التذكير</dt>
            <dd>{formatLead(e.remindBefore)}</dd>
          </dl>
        </section>

        {e.attendees.length > 0 && (
          <section class="card">
            <div class="card-title">
              <Icon name="users" />
              الحضور ({toArabicDigits(e.attendees.length)})
            </div>
            <ul class="chips">
              {e.attendees.map((a) => (
                <li key={a}>
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {e.agenda && (
          <section class="card">
            <div class="card-title">
              <Icon name="report" />
              جدول الأعمال
            </div>
            <p class="pre" style={{ margin: 0 }}>
              {e.agenda}
            </p>
          </section>
        )}

        {e.bring && (
          <section class="card">
            <div class="card-title">
              <Icon name="paperclip" />
              ما يلزم إحضاره
            </div>
            <p class="pre" style={{ margin: 0 }}>
              {e.bring}
            </p>
          </section>
        )}

        {st !== 'ended' && (
          <section class="card form">
            <div class="card-title" style={{ margin: 0 }}>
              <Icon name="calendar" />
              تقويم الجوال
            </div>
            <div class="btn-row">
              <button type="button" class="btn secondary" onClick={() => downloadICS(e)}>
                <Icon name="download" />
                إضافة إلى تقويم الجوال
              </button>
              {canShareFiles() && (
                <button type="button" class="btn secondary" onClick={() => shareICS(e)}>
                  <Icon name="share" />
                  مشاركة
                </button>
              )}
            </div>
            <span class="field-hint">
              ليصلك التنبيه ولو كان التطبيق مغلقًا. يُنقل العنوان والوقت والمكان والتنبيه فقط، دون الحضور وجدول الأعمال، لأن تقويم الجوال
              قد يُزامَن مع حسابك في iCloud أو Google.
            </span>
          </section>
        )}

        <MinutesCard key={e.id + (e.minutes ?? '')} e={e} />

        <section class="card">
          <div class="card-title">
            <Icon name="check" />
            القرارات
          </div>
          {e.decisions.length > 0 ? (
            <ul class="decisions">
              {e.decisions.map((d) => (
                <DecisionItem key={d.id} e={e} d={d} onConvert={() => setConverting(d)} />
              ))}
            </ul>
          ) : (
            <p class="muted small" style={{ margin: '0 0 10px' }}>
              سجّل قرارات الاجتماع، وحوّل ما يحتاج متابعة إلى مهمة بمسؤول وموعد.
            </p>
          )}
          <form class="inline-add" onSubmit={addDecision}>
            <input
              class="input"
              value={decText}
              placeholder="قرار جديد"
              aria-label="قرار جديد"
              onInput={(x) => setDecText(x.currentTarget.value)}
            />
            <button type="submit" class="icon-btn solid" aria-label="إضافة القرار" disabled={!decText.trim()}>
              <Icon name="plus" />
            </button>
          </form>
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="paperclip" />
            المرفقات
          </div>
          <Attachments ownerId={e.id} ownerType="event" />
        </section>

        <div class="btn-row">
          <button type="button" class="btn secondary" onClick={() => go(`events/${e.id}/edit`)}>
            <Icon name="edit" />
            تعديل
          </button>
          <button type="button" class="btn danger" onClick={del}>
            <Icon name="trash" />
            حذف
          </button>
        </div>
      </main>
      {converting && <DecisionSheet e={e} d={converting} onClose={() => setConverting(null)} />}
    </>
  );
}

// ——— تحويل القرار إلى مهمة ———

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'urgent2', label: 'عاجل جدًا' },
  { value: 'urgent', label: 'عاجل' },
  { value: 'normal', label: 'عادي' },
];

function DecisionSheet({ e, d, onClose }: { e: EventRec; d: Decision; onClose: () => void }) {
  const settings = useSettings();
  const [title, setTitle] = useState(d.text);
  const [assignee, setAssignee] = useState('me');
  const [date, setDate] = useState<ISODate | ''>('');
  const [time, setTime] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');

  const save = async (ev: Event) => {
    ev.preventDefault();
    const dueAt = date ? (time ? combineDateTime(date, time) : endOfDayISO(date)) : null;
    const t = await convertDecision(e.id, d.id, {
      title,
      assigneeId: assignee === 'me' ? null : assignee,
      dueAt,
      allDay: !!dueAt && !time,
      priority,
      remindBefore: settings?.reminderDefaults.taskMin || null,
    });
    onClose();
    if (t) toast('حُوّل القرار إلى مهمة', 'ok', { label: 'فتح', run: () => go('tasks/' + t.id) });
  };

  return (
    <Sheet
      title="تحويل القرار إلى مهمة"
      onClose={onClose}
      footer={
        <button class="btn" type="submit" form="decision-form">
          <Icon name="check" />
          إنشاء المهمة
        </button>
      }
    >
      <form id="decision-form" class="form" onSubmit={save}>
        <Field label="عنوان المهمة">
          <input class="input" value={title} onInput={(x) => setTitle(x.currentTarget.value)} />
        </Field>
        <Field label="المسؤول">
          <StaffSelect value={assignee} onChange={setAssignee} withMe />
        </Field>
        <DateField label="الموعد النهائي" value={date} onChange={setDate} optional />
        {date && (
          <Field label="الوقت (اختياري)">
            <input class="input" type="time" value={time} onInput={(x) => setTime(x.currentTarget.value)} />
          </Field>
        )}
        <Group label="الأولوية">
          <Segmented label="الأولوية" block value={priority} options={PRIORITIES} onChange={setPriority} />
        </Group>
        <span class="field-hint">تُنشأ المهمة ومصدرها هذا الاجتماع، ويُكتب نص القرار في «الإجراء المطلوب».</span>
      </form>
    </Sheet>
  );
}

// ——— نموذج الموعد ———

const DURATIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];

const REMIND_OPTIONS = [
  { value: 0, label: 'بلا' },
  { value: 15, label: '١٥ دقيقة' },
  { value: 30, label: 'نصف ساعة' },
  { value: 60, label: 'ساعة' },
  { value: 1440, label: 'يوم' },
];

interface EvDraft {
  title: string;
  date: ISODate | '';
  time: string;
  duration: number;
  place: string;
  link: string;
  attendees: string[];
  attendeeText: string;
  agenda: string;
  bring: string;
  remind: number;
}

function nextHour(): string {
  return `${pad2((new Date().getHours() + 1) % 24)}:00`;
}

function draftFrom(e: EventRec): EvDraft {
  const { date, time } = splitDateTime(e.startAt);
  return {
    title: e.title,
    date,
    time,
    duration: e.durationMin,
    place: e.place ?? '',
    link: e.link ?? '',
    attendees: e.attendees,
    attendeeText: '',
    agenda: e.agenda ?? '',
    bring: e.bring ?? '',
    remind: e.remindBefore ?? 0,
  };
}

function newDraft(settings: Settings): EvDraft {
  const q = eventDraftBox.value;
  return {
    title: q?.title ?? '',
    date: q?.date || todayISO(),
    time: q?.time || nextHour(),
    duration: q?.duration ?? 60,
    place: '',
    link: '',
    attendees: [],
    attendeeText: '',
    agenda: '',
    bring: '',
    remind: settings.reminderDefaults.eventMin,
  };
}

function AttendeesInput({
  value,
  text,
  onChange,
  onText,
}: {
  value: string[];
  text: string;
  onChange: (v: string[]) => void;
  onText: (t: string) => void;
}) {
  const staff = (useAll('staff') ?? []).filter((s) => s.active && !value.includes(s.name)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const add = (raw: string) => {
    const names = parseAttendees(raw).filter((n) => !value.includes(n));
    if (names.length) onChange([...value, ...names]);
    onText('');
  };
  return (
    <div class="field" role="group" aria-label="الحضور">
      <span class="field-label">الحضور</span>
      {value.length > 0 && (
        <ul class="chips">
          {value.map((n) => (
            <li key={n}>
              <span>{n}</span>
              <button type="button" aria-label={'إزالة ' + n} onClick={() => onChange(value.filter((x) => x !== n))}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div class="inline-add">
        <input
          class="input"
          value={text}
          placeholder="اسم الحاضر أو صفته"
          aria-label="إضافة حاضر"
          onInput={(x) => {
            const v = x.currentTarget.value;
            if (/[،,\n]/.test(v)) add(v);
            else onText(v);
          }}
          onKeyDown={(x) => {
            if (x.key === 'Enter') {
              x.preventDefault();
              add(text);
            }
          }}
        />
        <button type="button" class="icon-btn solid" aria-label="إضافة الحاضر" disabled={!text.trim()} onClick={() => add(text)}>
          <Icon name="plus" />
        </button>
      </div>
      {staff.length > 0 && (
        <div class="suggest">
          {staff.slice(0, 6).map((s) => (
            <button key={s.id} type="button" class="chip" onClick={() => add(s.name)}>
              <Icon name="plus" />
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function EventEditor({ id, settings }: { id?: string; settings: Settings }) {
  const existing = useLive(async () => (id ? ((await get('events', id)) ?? null) : null), ['events'], [id]);
  if (id && existing === undefined) return <Header title="تعديل الموعد" back={`events/${id}`} />;
  if (id && !existing) {
    return (
      <>
        <Header title="تعديل الموعد" back="events" />
        <main class="content">
          <Empty icon="calendar" title="لم يعد هذا الموعد موجودًا" />
        </main>
      </>
    );
  }
  return <EventForm ev={existing ?? null} settings={settings} />;
}

function EventForm({ ev, settings }: { ev: EventRec | null; settings: Settings }) {
  const isNew = !ev;
  const eventId = useRef(ev?.id ?? newId()).current;
  const initial = useRef<EvDraft>(ev ? draftFrom(ev) : newDraft(settings)).current;
  const [d, setD] = useState<EvDraft>(initial);
  const [tried, setTried] = useState(false);
  const events = useAll('events');
  const set = <K extends keyof EvDraft>(k: K, v: EvDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    eventDraftBox.set(null);
  }, []);

  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const back = isNew ? 'events' : `events/${eventId}`;
  const link = normalizeLink(d.link);
  const startAt = d.date && d.time ? combineDateTime(d.date, d.time) : null;
  const clashes = startAt ? conflictsWith({ startAt, durationMin: d.duration }, events ?? [], eventId) : [];
  const durations = DURATIONS.includes(d.duration) ? DURATIONS : [...DURATIONS, d.duration].sort((a, b) => a - b);

  const leave = async () => {
    if (dirty && !(await confirmDialog({ title: 'تجاهل التعديلات؟', confirmText: 'تجاهل', cancelText: 'متابعة التعديل', danger: true })))
      return;
    if (isNew) for (const a of await attachmentsFor(eventId)) await remove('attachments', a.id);
    goBack(back);
  };

  const save = async (x?: Event) => {
    x?.preventDefault();
    setTried(true);
    if (!d.title.trim()) {
      document.getElementById('ev-title')?.focus();
      return;
    }
    if (!startAt || !link.ok) return;
    const fields = {
      title: d.title.trim(),
      startAt,
      durationMin: d.duration,
      place: d.place.trim() || undefined,
      link: link.link || undefined,
      attendees: [...d.attendees, ...parseAttendees(d.attendeeText).filter((n) => !d.attendees.includes(n))],
      agenda: d.agenda.trim() || undefined,
      bring: d.bring.trim() || undefined,
      remindBefore: d.remind || null,
    };
    if (!ev) {
      const now = nowISO();
      await put('events', { id: eventId, createdAt: now, updatedAt: now, ...fields, decisions: [] });
      toast('حُفظ الموعد');
      replaceRoute('events/' + eventId);
    } else {
      const fresh = (await get('events', ev.id)) ?? ev;
      await put('events', { ...fresh, ...fields });
      toast('حُفظت التعديلات');
      goBack(back);
    }
  };

  return (
    <>
      <Header
        title={isNew ? 'موعد جديد' : 'تعديل الموعد'}
        back={back}
        onBack={leave}
        actions={
          <button type="submit" form="event-form" class="hdr-btn">
            حفظ
          </button>
        }
      />
      <main class="content">
        <form id="event-form" class="form card" onSubmit={save} noValidate>
          <Field label="عنوان الموعد" error={tried && !d.title.trim() ? 'اكتب عنوان الموعد' : null}>
            <input
              id="ev-title"
              class="input"
              value={d.title}
              placeholder="مثل: اجتماع لجنة المشاريع"
              autoFocus={isNew && !d.title}
              onInput={(x) => set('title', x.currentTarget.value)}
            />
          </Field>
          <DateField label="التاريخ" value={d.date} onChange={(v) => set('date', v)} />
          {tried && !d.date && <span class="field-error">اختر التاريخ</span>}
          <div class="two-col">
            <Field label="الوقت" error={tried && !d.time ? 'اختر الوقت' : null}>
              <input class="input" type="time" value={d.time} onInput={(x) => set('time', x.currentTarget.value)} />
            </Field>
            <Field label="المدة">
              <select class="select" value={d.duration} onChange={(x) => set('duration', Number(x.currentTarget.value))}>
                {durations.map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {clashes.length > 0 && (
            <Note tone="warn" icon="alert">
              يتداخل مع: {clashes.map((c) => `${c.title} (${formatTime(c.startAt)})`).join('، ')}
            </Note>
          )}
          <Group label="التذكير قبل الموعد" hint="يظهر عند فتح التطبيق، ويصلك إشعارًا إن سمحت بالإشعارات.">
            <Segmented label="التذكير قبل الموعد" value={d.remind} options={REMIND_OPTIONS} onChange={(v) => set('remind', v)} />
          </Group>
        </form>

        <section class="card form">
          <Field label="المكان">
            <input class="input" value={d.place} placeholder="مثل: قاعة الاجتماعات" onInput={(x) => set('place', x.currentTarget.value)} />
          </Field>
          <Field
            label="رابط الاجتماع (اختياري)"
            error={tried && !link.ok ? 'الرابط غير صحيح' : null}
            hint="للاجتماعات عن بُعد"
          >
            <input
              class="input"
              type="url"
              dir="ltr"
              inputMode="url"
              autoComplete="off"
              value={d.link}
              placeholder="https://"
              onInput={(x) => set('link', x.currentTarget.value)}
            />
          </Field>
          <AttendeesInput
            value={d.attendees}
            text={d.attendeeText}
            onChange={(v) => set('attendees', v)}
            onText={(t) => set('attendeeText', t)}
          />
        </section>

        <section class="card form">
          <Field label="جدول الأعمال">
            <textarea
              class="textarea"
              rows={4}
              value={d.agenda}
              placeholder="بند في كل سطر"
              onInput={(x) => set('agenda', x.currentTarget.value)}
            />
          </Field>
          <Field label="ما يلزم إحضاره">
            <textarea
              class="textarea"
              rows={2}
              value={d.bring}
              placeholder="مثل: تقرير الربع الثالث"
              onInput={(x) => set('bring', x.currentTarget.value)}
            />
          </Field>
        </section>

        <section class="card">
          <div class="card-title">
            <Icon name="paperclip" />
            المرفقات
          </div>
          <Attachments ownerId={eventId} ownerType="event" />
          {isNew && <span class="field-hint">تُحفظ المرفقات مع الموعد.</span>}
        </section>

        <button type="submit" form="event-form" class="btn">
          <Icon name="check" />
          حفظ الموعد
        </button>
      </main>
    </>
  );
}
