// التذكيرات: المحرك الذي يعمل ما دام التطبيق مفتوحًا، ونافذة التذكيرات التي تظهر
// عند كل فتح للقفل إن كان هناك ما يُذكَّر به، وبطاقتها في شاشة اليوم.

import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { Box, useBox } from '../lib/box';
import { formatTime, relTime, relativeDayLabel, splitDateTime, todayISO } from '../lib/dates';
import { get, put } from '../lib/db';
import { toArabicDigits } from '../lib/digits';
import { useAll } from '../lib/live';
import { canNotify, markNotified, showNotification, wasNotified } from '../lib/notify';
import { ackReminder, activeReminders, nextChangeAt, snoozeReminder, type Reminder } from '../lib/reminders';
import { go } from '../lib/router';
import type { ReminderState, Settings } from '../lib/types';
import { toast, type Phase } from '../ui';

export const remindersBox = new Box<Reminder[]>([]);
export const reminderSheetBox = new Box(false);


/** سطر يشرح التذكير: «يبدأ بعد ٢٠ دقيقة، ١٠:٠٠ ص» أو «تُستحق اليوم». */
export function reminderLine(r: Reminder, now = Date.now()): string {
  const t = new Date(r.at).getTime();
  if (r.kind === 'event') {
    return t > now ? `يبدأ ${relTime(t, now)}، ${formatTime(r.at)}` : `بدأ ${relTime(t, now)}`;
  }
  if (r.allDay) {
    const rel = relativeDayLabel(splitDateTime(r.at).date, todayISO(new Date(now)));
    if (t < now) return 'متأخرة: كان موعدها أمس';
    return rel ? `تُستحق ${rel}` : 'تُستحق قريبًا';
  }
  return t > now ? `الموعد النهائي ${relTime(t, now)}، ${formatTime(r.at)}` : `فات موعدها ${relTime(t, now)}`;
}

async function updateRec(r: Reminder, fn: <T extends ReminderState>(x: T) => T) {
  if (r.kind === 'task') {
    const t = await get('tasks', r.id);
    if (t) await put('tasks', fn(t));
  } else {
    const e = await get('events', r.id);
    if (e) await put('events', fn(e));
  }
}

export const ackOne = (r: Reminder) => updateRec(r, (x) => ackReminder(x, r.fireAt));
export const snoozeOne = (r: Reminder, minutes: number) => updateRec(r, (x) => snoozeReminder(x, r.fireAt, minutes));

function notifyText(r: Reminder, settings: Settings, now: number) {
  if (settings.notifyPrivate) return { title: 'مساعد المدير العام', body: 'لديك تذكير. افتح التطبيق لعرضه.' };
  return { title: r.kind === 'event' ? 'تذكير بموعد' : 'تذكير بمهمة', body: `${r.title}\n${reminderLine(r, now)}` };
}

/** يحسب التذكيرات كلما تغيّرت البيانات أو حان وقت، ويرسل الإشعار لما حان الآن. */
export function ReminderEngine({ settings, phase }: { settings: Settings; phase: Phase }) {
  const tasks = useAll('tasks');
  const events = useAll('events');
  const [now, setNow] = useState(Date.now());
  const seen = useRef<Set<string> | null>(null);
  // كل فتح للقفل يعرض نافذة التذكيرات إن وُجدت (عند أول حساب بعده)
  const lastPhase = useRef<Phase | null>(null);
  const autoOpen = useRef(false);
  useEffect(() => {
    if (phase === 'unlocked' && lastPhase.current !== 'unlocked') autoOpen.current = true;
    lastPhase.current = phase;
  }, [phase]);

  // الساعة: عند أقرب تغيير، ودقيقة على الأكثر، وعند العودة إلى التطبيق
  useEffect(() => {
    if (!tasks || !events) return;
    const next = nextChangeAt(tasks, events, now);
    const wait = next === null ? 60_000 : Math.min(60_000, Math.max(500, next - Date.now() + 250));
    const t = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(t);
  }, [tasks, events, now]);

  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  useEffect(() => {
    if (!tasks || !events) return;
    const list = activeReminders(tasks, events, now);
    remindersBox.set(list);
    const first = seen.current === null;
    const prev = seen.current ?? new Set<string>();
    seen.current = new Set(list.map((r) => r.notifyKey));

    for (const r of list) {
      if (prev.has(r.notifyKey) || wasNotified(r.notifyKey)) continue;
      markNotified(r.notifyKey);
      // ما حان قبل فتح التطبيق تعرضه نافذة التذكيرات، فلا إشعار له
      if (first) continue;
      const away = document.visibilityState === 'hidden' || phase !== 'unlocked';
      if (away && canNotify()) {
        showNotification({ ...notifyText(r, settings, now), tag: r.key, route: r.route });
      } else if (!away) {
        toast(`تذكير: ${r.title}`, 'ok', { label: 'عرض', run: () => reminderSheetBox.set(true) });
      }
    }

    if (autoOpen.current && phase === 'unlocked') {
      autoOpen.current = false;
      if (list.length) reminderSheetBox.set(true);
    }
  }, [tasks, events, now, phase]);

  return null;
}

export function RemindersSheet() {
  const open = useBox(reminderSheetBox);
  const list = useBox(remindersBox);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [open]);
  // أُغلقت كل التذكيرات: تُغلق النافذة
  useEffect(() => {
    if (open && !list.length) reminderSheetBox.set(false);
  }, [open, list.length]);
  if (!open || !list.length) return null;

  const close = () => reminderSheetBox.set(false);
  const openItem = (r: Reminder) => {
    close();
    go(r.route);
  };
  const ackAll = async () => {
    for (const r of list) await ackOne(r);
    toast('أُغلقت التذكيرات');
  };

  return (
    <Sheet
      title="التذكيرات"
      onClose={close}
      footer={
        list.length > 1 ? (
          <button type="button" class="btn secondary" onClick={ackAll}>
            <Icon name="check" />
            تم للكل
          </button>
        ) : undefined
      }
    >
      <ul class="rem-list">
        {list.map((r) => (
          <li key={r.key} class="rem">
            <span class="row-ico">
              <Icon name={r.kind === 'event' ? 'calendar' : 'tasks'} />
            </span>
            <div class="rem-main">
              <button type="button" class="rem-title" onClick={() => openItem(r)}>
                {r.title}
              </button>
              <span class="rem-sub">{reminderLine(r, now)}</span>
              <div class="rem-actions">
                <button
                  type="button"
                  class="chip on"
                  onClick={async () => {
                    await ackOne(r);
                    toast('أُغلق التذكير');
                  }}
                >
                  <Icon name="check" />
                  تم
                </button>
                <button
                  type="button"
                  class="chip"
                  onClick={async () => {
                    await snoozeOne(r, 10);
                    toast('سأذكّرك بعد ١٠ دقائق');
                  }}
                >
                  بعد ١٠ دقائق
                </button>
                <button
                  type="button"
                  class="chip"
                  onClick={async () => {
                    await snoozeOne(r, 60);
                    toast('سأذكّرك بعد ساعة');
                  }}
                >
                  بعد ساعة
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** بطاقة «تذكيرات الآن» في شاشة اليوم. */
export function RemindersCard() {
  const list = useBox(remindersBox);
  if (!list.length) return null;
  const now = Date.now();
  return (
    <section class="card flush rem-card" aria-label="تذكيرات الآن">
      <div class="card-title" style={{ padding: '14px 16px 0' }}>
        <Icon name="bell" />
        تذكيرات الآن
      </div>
      <ul class="list">
        {list.slice(0, 3).map((r) => (
          <li key={r.key}>
            <button type="button" class="row" onClick={() => go(r.route)}>
              <span class="row-ico">
                <Icon name={r.kind === 'event' ? 'calendar' : 'tasks'} />
              </span>
              <span class="row-main">
                <span class="row-title">{r.title}</span>
                <span class="row-sub">{reminderLine(r, now)}</span>
              </span>
              <span class="row-end">
                <Icon name="chevron" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div style={{ padding: '0 16px 14px' }}>
        <button type="button" class="btn secondary" onClick={() => reminderSheetBox.set(true)}>
          {list.length > 3 ? `كل التذكيرات (${toArabicDigits(list.length)})` : 'إغلاق أو تأجيل'}
        </button>
      </div>
    </section>
  );
}
