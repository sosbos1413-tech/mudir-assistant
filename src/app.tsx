// الهيكل العام: الإعداد الأول ← القفل ← التطبيق، مع القفل التلقائي.

import { useEffect, useRef, useState } from 'preact/hooks';
import { BottomNav, Fab, type Tab } from './components/Nav';
import { ConfirmHost, Toast, UpdateBar } from './components/Overlays';
import { useBox } from './lib/box';
import { openAppDB, requestPersistence } from './lib/db';
import { useSettings } from './lib/live';
import { switchTab, useRoute } from './lib/router';
import { seedIfNeeded } from './lib/seed';
import { applyTheme } from './lib/theme';
import type { Settings } from './lib/types';
import { LockScreen, Onboarding } from './screens/Lock';
import { EventDetail, EventEditor, EventsScreen } from './screens/Events';
import { ReminderEngine, RemindersSheet } from './screens/Reminders';
import {
  DirectivesScreen,
  MoreScreen,
  NotesScreen,
  StaffScreen,
  TodayScreen,
} from './screens/Main';
import { TaskDetail, TaskEditor, TasksScreen } from './screens/Tasks';
import { sweepOrphanAttachments } from './lib/taskStore';
import { QuickAdd } from './screens/QuickAdd';
import {
  AboutSettings,
  AppearanceSettings,
  DemoSettings,
  OfficesSettings,
  RemindersSettings,
  SettingsIndex,
  StaffSettings,
} from './screens/Settings';
import { BackupSettings, LockSettings } from './screens/SettingsSecure';
import { PrefsContext, quickAddBox, sessionBox } from './ui';

export function App() {
  const phase = useBox(sessionBox);
  const settings = useSettings();
  const [fatal, setFatal] = useState(false);
  const settingsRef = useRef<Settings | undefined>(settings);
  settingsRef.current = settings;

  useEffect(() => {
    openAppDB().catch(() => {
      setFatal(true);
      sessionBox.set('error');
    });
  }, []);

  useEffect(() => {
    if (settings && phase === 'loading') sessionBox.set(settings.pinHash ? 'locked' : 'onboarding');
  }, [settings, phase]);

  useEffect(() => {
    if (settings) applyTheme(settings.theme);
  }, [settings?.theme]);

  // القفل التلقائي بعد مغادرة التطبيق مدة يحددها المدير
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const at = hiddenAt;
      hiddenAt = null;
      if (at === null || sessionBox.value !== 'unlocked') return;
      const mins = settingsRef.current?.autoLockMin ?? 1;
      if (Date.now() - at >= mins * 60_000) {
        quickAddBox.set(false);
        sessionBox.set('locked');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // أول فتح للقفل في الجلسة: أمثلة الأقسام الجديدة (مرة واحدة)، وتنظيف المرفقات اليتيمة.
  // التنظيف مرة واحدة فقط: بعدها قد يكون نموذج جديد مفتوحًا تحت القفل ومعه مرفقات لم تُحفظ.
  const [hasUnlocked, setHasUnlocked] = useState(false);
  useEffect(() => {
    if (phase !== 'unlocked') return;
    if (hasUnlocked) return;
    setHasUnlocked(true);
    seedIfNeeded()
      .then(sweepOrphanAttachments)
      .catch((e) => console.error(e));
  }, [phase]);

  const finishOnboarding = async () => {
    await seedIfNeeded();
    requestPersistence();
    switchTab('today');
    sessionBox.set('unlocked');
  };

  let body;
  if (phase === 'error' || fatal) {
    body = (
      <main class="splash">
        <div style={{ padding: '24px', textAlign: 'center' }}>
          <h1>تعذّر فتح قاعدة البيانات</h1>
          <p>قد يكون المتصفح في وضع التصفح الخاص، أو لا يسمح بالتخزين. افتح التطبيق في متصفح عادي أو ثبّته على الشاشة الرئيسية.</p>
        </div>
      </main>
    );
  } else if (!settings || phase === 'loading') {
    body = (
      <main class="splash" aria-busy="true">
        <div class="app-mark" aria-label="مساعد المدير العام">
          م
        </div>
      </main>
    );
  } else {
    // القفل طبقة فوق التطبيق، فلا تضيع النماذج المفتوحة عند القفل التلقائي
    const keepShell = phase === 'unlocked' || (phase === 'locked' && hasUnlocked);
    const hidden = phase !== 'unlocked';
    body = (
      <>
        {keepShell && (
          <div class="app-host" inert={hidden} aria-hidden={hidden ? 'true' : undefined}>
            <Shell settings={settings} />
          </div>
        )}
        {phase === 'onboarding' && <Onboarding onDone={finishOnboarding} />}
        {phase === 'locked' && (
          <div class="lock-layer">
            <LockScreen settings={settings} />
          </div>
        )}
        {(phase === 'locked' || phase === 'unlocked') && <ReminderEngine settings={settings} phase={phase} />}
      </>
    );
  }

  return (
    <PrefsContext.Provider value={{ primaryCal: settings?.primaryCal ?? 'hijri' }}>
      {body}
      <ConfirmHost />
      <Toast />
      <UpdateBar />
    </PrefsContext.Provider>
  );
}

const TABS: Tab[] = ['today', 'tasks', 'events', 'staff', 'more'];
const UNDER_MORE = ['notes', 'directives', 'settings'];

function Shell({ settings }: { settings: Settings }) {
  const path = useRoute();
  const [top, sub, sub2] = path.split('/');

  let screen;
  switch (top) {
    case 'tasks':
      screen = !sub ? (
        <TasksScreen />
      ) : sub === 'new' ? (
        <TaskEditor key="new" settings={settings} />
      ) : sub2 === 'edit' ? (
        <TaskEditor key={sub + '/edit'} id={sub} settings={settings} />
      ) : (
        <TaskDetail key={sub} id={sub} />
      );
      break;
    case 'events':
      screen = !sub ? (
        <EventsScreen />
      ) : sub === 'new' ? (
        <EventEditor key="new" settings={settings} />
      ) : sub2 === 'edit' ? (
        <EventEditor key={sub + '/edit'} id={sub} settings={settings} />
      ) : (
        <EventDetail key={sub} id={sub} />
      );
      break;
    case 'staff':
      screen = <StaffScreen />;
      break;
    case 'more':
      screen = <MoreScreen />;
      break;
    case 'notes':
      screen = <NotesScreen />;
      break;
    case 'directives':
      screen = <DirectivesScreen />;
      break;
    case 'settings':
      screen = <SettingsRouter sub={sub} settings={settings} />;
      break;
    default:
      screen = <TodayScreen settings={settings} />;
  }

  const tab: Tab = (TABS as string[]).includes(top) ? (top as Tab) : UNDER_MORE.includes(top) ? 'more' : 'today';
  return (
    <div class="shell">
      {screen}
      <Fab />
      <BottomNav active={tab} />
      <QuickAdd settings={settings} />
      <RemindersSheet />
    </div>
  );
}

function SettingsRouter({ sub, settings }: { sub?: string; settings: Settings }) {
  switch (sub) {
    case 'offices':
      return <OfficesSettings />;
    case 'staff':
      return <StaffSettings />;
    case 'reminders':
      return <RemindersSettings settings={settings} />;
    case 'lock':
      return <LockSettings settings={settings} />;
    case 'backup':
      return <BackupSettings settings={settings} />;
    case 'appearance':
      return <AppearanceSettings settings={settings} />;
    case 'demo':
      return <DemoSettings />;
    case 'about':
      return <AboutSettings />;
    default:
      return <SettingsIndex />;
  }
}
