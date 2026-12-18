// الإعدادات: الجهات، الموظفون، التذكيرات، المظهر، الأمثلة، حول التطبيق.

import { useEffect, useState } from 'preact/hooks';
import { DateText } from '../components/Compound';
import { DemoPill, Empty, Field, Group, Note, Row, Segmented, Toggle } from '../components/Form';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { todayISO } from '../lib/dates';
import { all, put, putMany, remove, requestPersistence, saveSettings } from '../lib/db';
import { toArabicDigits, toLatinDigits } from '../lib/digits';
import { useAll, useLive } from '../lib/live';
import { go } from '../lib/router';
import { countDemo, deleteDemo } from '../lib/seed';
import { arCount, formatBytes, formatPhone } from '../lib/text';
import { applyTheme } from '../lib/theme';
import type { Office, Settings, Staff, Theme } from '../lib/types';
import { isIOS, notifState, showNotification, type NotifState } from '../lib/notify';
import { wipeEverything } from '../lib/wipe';
import { confirmDialog, toast } from '../ui';

export function SettingsIndex() {
  return (
    <>
      <Header title="الإعدادات" back="more" />
      <main class="content">
        <div class="section-title">البيانات الأساسية</div>
        <div class="card flush">
          <Row icon="building" title="الجهات والمكاتب" sub="قائمة الجهات في المهام والمعاملات" chevron onClick={() => go('settings/offices')} />
          <Row icon="users" title="الموظفون" sub="الأسماء والمسميات والجوالات" chevron onClick={() => go('settings/staff')} />
        </div>
        <div class="section-title">التنبيهات والأمان</div>
        <div class="card flush">
          <Row icon="bell" title="التذكيرات والإشعارات" chevron onClick={() => go('settings/reminders')} />
          <Row icon="lock" title="القفل" sub="الرمز، والبصمة أو الوجه، والقفل التلقائي" chevron onClick={() => go('settings/lock')} />
        </div>
        <div class="section-title">البيانات</div>
        <div class="card flush">
          <Row icon="database" title="النسخ الاحتياطي" sub="تصدير واستيراد ملف JSON" chevron onClick={() => go('settings/backup')} />
          <Row icon="layers" title="بيانات الأمثلة" chevron onClick={() => go('settings/demo')} />
        </div>
        <div class="section-title">العرض</div>
        <div class="card flush">
          <Row icon="moon" title="المظهر والتقويم" sub="الوضع الليلي، والتقويم الأساسي" chevron onClick={() => go('settings/appearance')} />
          <Row icon="info" title="حول التطبيق" chevron onClick={() => go('settings/about')} />
        </div>
      </main>
    </>
  );
}

// ——— الجهات ———

export function OfficesSettings() {
  const offices = useAll('offices');
  const [editing, setEditing] = useState<Office | 'new' | null>(null);
  const active = (offices ?? []).filter((o) => !o.archived).sort((a, b) => a.order - b.order);
  const archived = (offices ?? []).filter((o) => o.archived);

  const move = async (i: number, dir: -1 | 1) => {
    const a = active[i];
    const b = active[i + dir];
    if (!a || !b) return;
    await putMany('offices', [
      { ...a, order: b.order },
      { ...b, order: a.order },
    ]);
  };

  return (
    <>
      <Header title="الجهات والمكاتب" back="settings" />
      <main class="content">
        <div class="card flush">
          <ul class="list">
            {active.map((o, i) => (
              <li key={o.id}>
                <div class="row">
                  <span class="row-main">
                    <span class="row-title">{o.name}</span>
                  </span>
                  <span class="row-end">
                    <button class="icon-btn" aria-label={`رفع ${o.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <Icon name="up" />
                    </button>
                    <button
                      class="icon-btn"
                      aria-label={`إنزال ${o.name}`}
                      disabled={i === active.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <Icon name="down" />
                    </button>
                    <button class="icon-btn" aria-label={`تعديل ${o.name}`} onClick={() => setEditing(o)}>
                      <Icon name="edit" />
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <button class="btn secondary" onClick={() => setEditing('new')}>
          <Icon name="plus" />
          إضافة جهة
        </button>
        {archived.length > 0 && (
          <>
            <div class="section-title">مؤرشفة (لا تظهر في الاختيار)</div>
            <div class="card flush">
              <ul class="list">
                {archived.map((o) => (
                  <li key={o.id}>
                    <div class="row">
                      <span class="row-main">
                        <span class="row-title">{o.name}</span>
                      </span>
                      <button
                        class="btn ghost"
                        style={{ width: 'auto' }}
                        onClick={() =>
                          put('offices', {
                            ...o,
                            archived: false,
                            order: Math.max(-1, ...active.map((x) => x.order)) + 1,
                          })
                        }
                      >
                        إرجاع
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </main>
      {editing && (
        <OfficeSheet
          office={editing === 'new' ? null : editing}
          nextOrder={Math.max(-1, ...active.map((x) => x.order)) + 1}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function OfficeSheet({ office, nextOrder, onClose }: { office: Office | null; nextOrder: number; onClose: () => void }) {
  const [name, setName] = useState(office?.name ?? '');
  const save = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (office) await put('offices', { ...office, name: name.trim() });
    else await put('offices', { name: name.trim(), order: nextOrder, archived: false });
    toast('حُفظت الجهة');
    onClose();
  };
  const archive = async () => {
    if (!office) return;
    await put('offices', { ...office, archived: true });
    toast('أُرشفت الجهة');
    onClose();
  };
  return (
    <Sheet
      title={office ? 'تعديل الجهة' : 'جهة جديدة'}
      onClose={onClose}
      footer={
        <button class="btn" type="submit" form="office-form" disabled={!name.trim()}>
          حفظ
        </button>
      }
    >
      <form id="office-form" class="form" onSubmit={save}>
        <Field label="اسم الجهة أو المكتب">
          <input class="input" value={name} autoFocus onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        {office && (
          <>
            <Note>الأرشفة تُخفي الجهة من قوائم الاختيار، وتبقى مرتبطة بالمهام والمعاملات السابقة.</Note>
            <button type="button" class="btn secondary" onClick={archive}>
              <Icon name="archive" />
              أرشفة الجهة
            </button>
          </>
        )}
      </form>
    </Sheet>
  );
}

// ——— الموظفون ———

export function StaffSettings() {
  const staff = useAll('staff');
  const [editing, setEditing] = useState<Staff | 'new' | null>(null);
  const list = (staff ?? []).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'ar'));
  return (
    <>
      <Header title="الموظفون" back="settings" />
      <main class="content">
        {staff === undefined ? null : list.length ? (
          <div class="card flush">
            <ul class="list">
              {list.map((s) => (
                <li key={s.id}>
                  <Row
                    icon="users"
                    title={
                      <>
                        {s.name} <DemoPill demo={s.demo} />
                      </>
                    }
                    sub={
                      <>
                        {s.title && <span>{s.title}</span>}
                        {s.phone && <bdi dir="ltr">{formatPhone(s.phone)}</bdi>}
                        {!s.active && <span class="pill">غير نشط</span>}
                      </>
                    }
                    chevron
                    onClick={() => setEditing(s)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty icon="users" title="لا موظفين بعد" />
        )}
        <button class="btn secondary" onClick={() => setEditing('new')}>
          <Icon name="plus" />
          إضافة موظف
        </button>
      </main>
      {editing && <StaffSheet staff={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function StaffSheet({ staff, onClose }: { staff: Staff | null; onClose: () => void }) {
  const [name, setName] = useState(staff?.name ?? '');
  const [title, setTitle] = useState(staff?.title ?? '');
  const [phone, setPhone] = useState(staff?.phone ?? '');
  const [active, setActive] = useState(staff?.active ?? true);

  const cleanPhone = toLatinDigits(phone).replace(/[^\d+]/g, '');
  const save = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    const rec = { name: name.trim(), title: title.trim(), phone: cleanPhone, active };
    if (staff) await put('staff', { ...staff, ...rec, demo: staff.demo && name.trim() === staff.name ? staff.demo : false });
    else await put('staff', rec);
    toast('حُفظ الموظف');
    onClose();
  };

  const del = async () => {
    if (!staff) return;
    const tasks = (await all('tasks')).filter((t) => t.assigneeId === staff.id).length;
    if (tasks > 0) {
      const ok = await confirmDialog({
        title: 'تعطيل بدل الحذف؟',
        message: `لـ${staff.name} ${arCount(tasks, 'مهمة واحدة مسندة', 'مهمتان مسندتان', 'مهام مسندة', 'مهمة مسندة')}. التعطيل يُخفيه من قوائم الاختيار ويُبقي سجله.`,
        confirmText: 'تعطيله',
      });
      if (ok) {
        await put('staff', { ...staff, active: false });
        toast('عُطّل الموظف');
        onClose();
      }
      return;
    }
    if (await confirmDialog({ title: `حذف ${staff.name}؟`, confirmText: 'حذف', danger: true })) {
      await remove('staff', staff.id);
      toast('حُذف الموظف');
      onClose();
    }
  };

  return (
    <Sheet
      title={staff ? 'بيانات الموظف' : 'موظف جديد'}
      onClose={onClose}
      footer={
        <button class="btn" type="submit" form="staff-form" disabled={!name.trim()}>
          حفظ
        </button>
      }
    >
      <form id="staff-form" class="form" onSubmit={save}>
        <Field label="الاسم">
          <input class="input" value={name} autoFocus={!staff} onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <Field label="المسمى الوظيفي">
          <input class="input" value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        </Field>
        <Field label="الجوال" hint="يُستعمل للاتصال والواتساب">
          <input
            class="input ltr"
            inputMode="tel"
            dir="ltr"
            value={toArabicDigits(phone)}
            placeholder="٠٥٠٠٠٠٠٠٠٠"
            onInput={(e) => setPhone(toLatinDigits(e.currentTarget.value))}
          />
        </Field>
        <div class="card flush">
          <Toggle checked={active} onChange={setActive} label="نشط" hint="غير النشط لا يظهر في قوائم الإسناد" />
        </div>
        {staff && (
          <button type="button" class="btn danger" onClick={del}>
            <Icon name="trash" />
            حذف الموظف
          </button>
        )}
      </form>
    </Sheet>
  );
}

// ——— التذكيرات والإشعارات ———

const LEADS = [
  { value: 0, label: 'بلا' },
  { value: 15, label: '١٥ دقيقة' },
  { value: 30, label: 'نصف ساعة' },
  { value: 60, label: 'ساعة' },
  { value: 120, label: 'ساعتان' },
  { value: 1440, label: 'يوم' },
];

export function RemindersSettings({ settings }: { settings: Settings }) {
  const [perm, setPerm] = useState<NotifState>(notifState());
  const setLead = (k: 'taskMin' | 'eventMin', v: number) =>
    saveSettings({ reminderDefaults: { ...settings.reminderDefaults, [k]: v } });

  const test = () =>
    showNotification({
      title: 'مساعد المدير العام',
      body: settings.notifyPrivate ? 'لديك تذكير. افتح التطبيق لعرضه.' : 'هكذا تصلك التذكيرات.',
      tag: 'test',
      route: 'settings/reminders',
    });

  const ask = async () => {
    const r = await Notification.requestPermission();
    setPerm(r);
    if (r === 'granted') await test();
  };

  return (
    <>
      <Header title="التذكيرات والإشعارات" back="settings" />
      <main class="content">
        <div class="card form">
          <Group label="تذكير المهام قبل موعدها النهائي" hint="القيمة الافتراضية للمهام الجديدة، وتُعدَّل لكل مهمة.">
            <Segmented label="تذكير المهام" value={settings.reminderDefaults.taskMin} options={LEADS} onChange={(v) => setLead('taskMin', v)} />
          </Group>
          <Group label="تذكير المواعيد قبل وقتها">
            <Segmented label="تذكير المواعيد" value={settings.reminderDefaults.eventMin} options={LEADS} onChange={(v) => setLead('eventMin', v)} />
          </Group>
        </div>
        <div class="card form">
          <div class="card-title" style={{ margin: 0 }}>
            <Icon name="bell" />
            إشعارات الجوال
          </div>
          {perm === 'granted' && (
            <>
              <span class="pill ok" style={{ justifySelf: 'start' }}>
                مسموحة
              </span>
              <button class="btn secondary" onClick={test}>
                إرسال إشعار تجريبي
              </button>
            </>
          )}
          {perm === 'denied' && (
            <Note tone="warn">رُفضت الإشعارات. لتفعيلها افتح إعدادات الجوال ثم التطبيق أو المتصفح، واسمح بالإشعارات.</Note>
          )}
          {perm === 'default' && (
            <button class="btn secondary" onClick={ask}>
              السماح بالإشعارات
            </button>
          )}
          {perm === 'unsupported' && (
            <Note tone="warn">
              {isIOS()
                ? 'على الآيفون: ثبّت التطبيق أولًا على الشاشة الرئيسية (زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»)، وافتحه منها، ثم فعّل الإشعارات من هنا.'
                : 'هذا المتصفح لا يدعم الإشعارات.'}
            </Note>
          )}
          <Note>
            تظهر التذكيرات دائمًا عند فتح التطبيق. وإشعار الجوال يصل والتطبيق مفتوح أو في الخلفية القريبة، لأن التطبيق لا يستعمل أي
            خادم خارجي. وللمواعيد المهمة افتح الموعد واختر «إضافة إلى تقويم الجوال»، ليصلك التنبيه ولو كان التطبيق مغلقًا.
          </Note>
        </div>
        <div class="card flush">
          <Toggle
            checked={settings.notifyPrivate}
            onChange={(v) => saveSettings({ notifyPrivate: v })}
            label="إخفاء التفاصيل في الإشعار"
            hint="يظهر «لديك تذكير» فقط، دون عنوان المهمة أو الموعد، لأن الإشعار يظهر على شاشة قفل الجوال"
          />
        </div>
        <div class="card flush">
          <Toggle
            checked={settings.backupReminder}
            onChange={(v) => saveSettings({ backupReminder: v })}
            label="تذكير أسبوعي بالنسخ الاحتياطي"
            hint="يظهر في شاشة اليوم إن مرّ أسبوع بلا نسخة"
          />
        </div>
      </main>
    </>
  );
}

// ——— المظهر والتقويم ———

export function AppearanceSettings({ settings }: { settings: Settings }) {
  const setTheme = (t: Theme) => {
    applyTheme(t);
    saveSettings({ theme: t });
  };
  return (
    <>
      <Header title="المظهر والتقويم" back="settings" />
      <main class="content">
        <div class="card form">
          <Group label="الوضع">
            <Segmented
              label="الوضع"
              block
              value={settings.theme}
              options={[
                { value: 'system', label: 'حسب الجوال' },
                { value: 'light', label: 'نهاري' },
                { value: 'dark', label: 'ليلي' },
              ]}
              onChange={setTheme}
            />
          </Group>
          <Group label="التقويم الأساسي" hint="يُعرض التاريخان دائمًا، والأساسي أولًا.">
            <Segmented
              label="التقويم الأساسي"
              block
              value={settings.primaryCal}
              options={[
                { value: 'hijri', label: 'الهجري أولًا' },
                { value: 'greg', label: 'الميلادي أولًا' },
              ]}
              onChange={(v) => saveSettings({ primaryCal: v })}
            />
          </Group>
          <div class="note">
            <Icon name="calendar" />
            <div>
              اليوم: <DateText iso={todayISO()} />
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

// ——— الأمثلة ———

export function DemoSettings() {
  const count = useLive(countDemo, ['staff', 'tasks', 'events', 'notes', 'directives', 'offices', 'transactions', 'contacts']);
  const del = async () => {
    const ok = await confirmDialog({
      title: 'حذف كل الأمثلة؟',
      message: 'تُحذف السجلات الموسومة «مثال» فقط، ولا يُمس شيء مما أدخلته أنت.',
      confirmText: 'حذف الأمثلة',
      danger: true,
    });
    if (!ok) return;
    const n = await deleteDemo();
    toast(`حُذف ${arCount(n, 'مثال واحد', 'مثالان', 'أمثلة', 'مثالًا')}`);
  };
  return (
    <>
      <Header title="بيانات الأمثلة" back="settings" />
      <main class="content">
        <Note>
          في كل قسم مثالان موسومان «مثال» ليتضح كيف تبدو البيانات. احذفها متى شئت؛ لن تعود.
        </Note>
        <div class="card form">
          <div>
            عدد الأمثلة الآن: <strong>{count === undefined ? '…' : toArabicDigits(count)}</strong>
          </div>
          <button class="btn danger" disabled={!count} onClick={del}>
            <Icon name="trash" />
            حذف كل الأمثلة
          </button>
        </div>
      </main>
    </>
  );
}

// ——— حول التطبيق ———

export function AboutSettings() {
  const [usage, setUsage] = useState<number | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(e.usage ?? null)).catch(() => {});
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const wipe = async () => {
    const ok = await confirmDialog({
      title: 'مسح كل البيانات؟',
      message: 'ستُحذف كل المهام والمواعيد والموظفين والإعدادات من هذا الجوال نهائيًا. احفظ نسخة احتياطية أولًا إن أردت الرجوع إليها.',
      confirmText: 'متابعة',
      danger: true,
    });
    if (!ok) return;
    const sure = await confirmDialog({ title: 'تأكيد أخير', message: 'لا يمكن التراجع عن المسح.', confirmText: 'امسح كل شيء', danger: true });
    if (sure) await wipeEverything();
  };

  return (
    <>
      <Header title="حول التطبيق" back="settings" />
      <main class="content">
        <div class="card">
          <dl class="kv">
            <dt>التطبيق</dt>
            <dd>مساعد المدير العام</dd>
            <dt>الإصدار</dt>
            <dd>
              <bdi dir="ltr">{toArabicDigits(__APP_VERSION__)}</bdi>
            </dd>
            <dt>المساحة المستخدمة</dt>
            <dd>{usage === null ? 'غير معروفة' : formatBytes(usage)}</dd>
            <dt>حماية التخزين</dt>
            <dd>{persisted === null ? 'غير معروفة' : persisted ? 'مفعّلة' : 'غير مفعّلة'}</dd>
          </dl>
        </div>
        {persisted === false && (
          <div class="card form">
            <Note>
              حماية التخزين تمنع المتصفح من حذف البيانات حين تمتلئ ذاكرة الجوال. يمنحها المتصفح عادةً للتطبيق المثبّت على الشاشة الرئيسية.
            </Note>
            <button
              class="btn secondary"
              onClick={async () => {
                const ok = await requestPersistence();
                setPersisted(ok);
                toast(ok ? 'فُعّلت حماية التخزين' : 'لم يمنحها المتصفح الآن؛ ثبّت التطبيق ثم أعد المحاولة', ok ? 'ok' : 'error');
              }}
            >
              طلب حماية التخزين
            </button>
          </div>
        )}
        <div class="card">
          <div class="card-title">
            <Icon name="shield" />
            الخصوصية
          </div>
          <p class="muted" style={{ margin: 0 }}>
            كل البيانات تُحفظ على هذا الجوال وحده، ولا يتصل التطبيق بأي خدمة خارجية؛ فالقيود التقنية فيه تمنع أي اتصال بغير موقعه.
            النسخة الاحتياطية ملف تحفظه أنت حيث تشاء.
          </p>
        </div>
        <button class="btn danger" onClick={wipe}>
          <Icon name="alert" />
          مسح كل البيانات
        </button>
      </main>
    </>
  );
}
