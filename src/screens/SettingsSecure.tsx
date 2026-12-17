// إعدادات القفل والنسخ الاحتياطي.

import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DateText } from '../components/Compound';
import { Field, Group, Note, Row, Segmented, Toggle } from '../components/Form';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Overlays';
import { PinDots, PinPad } from '../components/PinPad';
import {
  backupCounts,
  backupFileName,
  BackupError,
  isEncryptedText,
  parseBackup,
  restoreBackup,
  serializeBackup,
  type BackupFile,
} from '../lib/backup';
import { WrongPasswordError } from '../lib/crypto';
import { formatTime, splitDateTime } from '../lib/dates';
import { nowISO, saveSettings } from '../lib/db';
import { toArabicDigits } from '../lib/digits';
import { bioAvailable, bioRegister, checkPin, PIN_MAX, PIN_MIN, setPin } from '../lib/lock';
import type { DataStoreName, Settings } from '../lib/types';
import { confirmDialog, lockNow, toast } from '../ui';

// ——— القفل ———

export function LockSettings({ settings }: { settings: Settings }) {
  const [bioOk, setBioOk] = useState<boolean | null>(null);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    bioAvailable().then(setBioOk);
  }, []);

  const toggleBio = async (on: boolean) => {
    if (on) {
      try {
        const id = await bioRegister();
        await saveSettings({ bioCredId: id });
        toast('فُعّل الفتح بالبصمة أو الوجه');
      } catch {
        toast('لم يُفعَّل الفتح بالبصمة', 'error');
      }
    } else {
      await saveSettings({ bioCredId: null });
      toast('أُوقف الفتح بالبصمة؛ يبقى الرمز وحده');
    }
  };

  return (
    <>
      <Header title="القفل" back="settings" />
      <main class="content">
        <div class="card flush">
          {bioOk ? (
            <Toggle
              checked={!!settings.bioCredId}
              onChange={toggleBio}
              label="الفتح بالبصمة أو الوجه"
              hint="يبقى الرمز بديلًا دائمًا"
            />
          ) : (
            <Row icon="fingerprint" title="الفتح بالبصمة أو الوجه" sub={bioOk === null ? '…' : 'غير متاح على هذا الجهاز أو المتصفح'} />
          )}
          <Row icon="lock" title="تغيير الرمز" chevron onClick={() => setChanging(true)} />
        </div>
        <div class="card form">
          <Group label="القفل التلقائي بعد مغادرة التطبيق" hint="ويُقفل دائمًا عند فتحه من جديد.">
            <Segmented
              label="القفل التلقائي"
              block
              value={settings.autoLockMin}
              options={[
                { value: 0, label: 'فورًا' },
                { value: 1, label: 'دقيقة' },
                { value: 5, label: '٥ دقائق' },
                { value: 15, label: '١٥ دقيقة' },
              ]}
              onChange={(v) => saveSettings({ autoLockMin: v })}
            />
          </Group>
        </div>
        <button class="btn secondary" onClick={lockNow}>
          <Icon name="lock" />
          قفل التطبيق الآن
        </button>
        <Note tone="warn">
          إن نسيت الرمز فلا سبيل لاسترجاعه: يلزم مسح التطبيق ثم استيراد آخر نسخة احتياطية. القفل يمنع فتح التطبيق، أما حماية البيانات
          المخزنة فيتولاها تشفير الجوال نفسه، فأبقِ للجوال رمزًا.
        </Note>
      </main>
      {changing && <ChangePinSheet settings={settings} onClose={() => setChanging(false)} />}
    </>
  );
}

function ChangePinSheet({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  type Step = 'current' | 'new' | 'confirm';
  const [step, setStep] = useState<Step>('current');
  const [pin, setPinVal] = useState('');
  const pinRef = useRef('');
  const [first, setFirst] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const curLen = settings.pinLength ?? PIN_MIN;

  const set = (v: string) => {
    pinRef.current = v;
    setPinVal(v);
  };
  const maxLen = step === 'current' ? curLen : step === 'new' ? PIN_MAX : first.length;

  const complete = async (p: string) => {
    if (step === 'current') {
      setBusy(true);
      const r = await checkPin(p);
      setBusy(false);
      set('');
      if (r.ok) {
        setMsg('');
        setStep('new');
      } else setMsg(r.waitMs ? 'محاولات خاطئة كثيرة، حاول لاحقًا' : 'الرمز الحالي غير صحيح');
    } else if (step === 'new') {
      setFirst(p);
      set('');
      setStep('confirm');
    } else {
      if (p !== first) {
        setMsg('الرمزان غير متطابقين، اختر الرمز الجديد من جديد');
        set('');
        setFirst('');
        setStep('new');
        return;
      }
      setBusy(true);
      await setPin(p);
      setBusy(false);
      toast('تغيّر الرمز');
      onClose();
    }
  };

  const onDigit = (d: string) => {
    if (busy || pinRef.current.length >= maxLen) return;
    const next = pinRef.current + d;
    set(next);
    setMsg('');
    if (next.length === maxLen) complete(next);
  };

  const titles: Record<Step, string> = {
    current: 'أدخل الرمز الحالي',
    new: `اختر رمزًا جديدًا (من ${toArabicDigits(PIN_MIN)} إلى ${toArabicDigits(PIN_MAX)} أرقام)`,
    confirm: 'أعد إدخال الرمز الجديد',
  };

  return (
    <Sheet
      title="تغيير الرمز"
      onClose={onClose}
      footer={
        step === 'new' ? (
          <button class="btn" disabled={pin.length < PIN_MIN} onClick={() => complete(pin)}>
            التالي
          </button>
        ) : undefined
      }
    >
      <div class="pin-sheet">
        <p>{titles[step]}</p>
        <PinDots length={step === 'new' ? Math.max(PIN_MIN, pin.length) : maxLen} filled={pin.length} />
        <div class="lock-msg on-surface" role="alert">
          {msg}
        </div>
        <PinPad onDigit={onDigit} onDelete={() => set(pinRef.current.slice(0, -1))} disabled={busy} />
      </div>
    </Sheet>
  );
}

// ——— النسخ الاحتياطي ———

const STORE_LABEL: Record<DataStoreName, string> = {
  offices: 'الجهات',
  staff: 'الموظفون',
  tasks: 'المهام',
  events: 'المواعيد',
  directives: 'التوجيهات',
  followups: 'المتابعات',
  transactions: 'المعاملات',
  notes: 'الملاحظات',
  contacts: 'جهات الاتصال',
  attachments: 'المرفقات',
};

function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function canShareFiles(): boolean {
  try {
    return (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] })
    );
  } catch {
    return false;
  }
}

export function BackupSettings({ settings }: { settings: Settings }) {
  const [encrypt, setEncrypt] = useState(true);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const shareable = canShareFiles();

  const pwError = !encrypt
    ? null
    : pw && pw.length < 6
      ? 'كلمة المرور ٦ أحرف على الأقل'
      : pw2 && pw !== pw2
        ? 'كلمتا المرور غير متطابقتين'
        : null;
  const ready = !encrypt || (pw.length >= 6 && pw === pw2);

  const doExport = async (how: 'save' | 'share') => {
    setBusy(true);
    try {
      const text = await serializeBackup(encrypt ? pw : undefined);
      const name = backupFileName();
      if (how === 'share') {
        await navigator.share({ files: [new File([text], name, { type: 'application/json' })], title: name });
      } else downloadText(text, name);
      await saveSettings({ lastBackupAt: nowISO() });
      toast('حُفظت النسخة الاحتياطية');
      setPw('');
      setPw2('');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('تعذّر حفظ النسخة', 'error');
    } finally {
      setBusy(false);
    }
  };

  const last = settings.lastBackupAt;
  return (
    <>
      <Header title="النسخ الاحتياطي" back="settings" />
      <main class="content">
        {last ? (
          <div class="note">
            <Icon name="check" />
            <div>
              آخر نسخة: <DateText iso={splitDateTime(last).date} />، الساعة {formatTime(last)}
            </div>
          </div>
        ) : (
          <Note tone="warn" icon="alert">
            لم تحفظ نسخة احتياطية بعد. البيانات على هذا الجوال وحده، فإن ضاع الجوال ضاعت معه.
          </Note>
        )}

        <section class="card form" aria-label="حفظ نسخة احتياطية">
          <div class="card-title" style={{ margin: 0 }}>
            <Icon name="download" />
            حفظ نسخة احتياطية
          </div>
          <div class="card flush">
            <Toggle checked={encrypt} onChange={setEncrypt} label="تشفير بكلمة مرور" hint="موصى به: الملف يحوي بيانات رسمية" />
          </div>
          {encrypt && (
            <>
              <Field label="كلمة مرور النسخة" error={pwError}>
                <input
                  class="input"
                  type="password"
                  autoComplete="new-password"
                  value={pw}
                  onInput={(e) => setPw(e.currentTarget.value)}
                />
              </Field>
              <Field label="تأكيد كلمة المرور">
                <input
                  class="input"
                  type="password"
                  autoComplete="new-password"
                  value={pw2}
                  onInput={(e) => setPw2(e.currentTarget.value)}
                />
              </Field>
            </>
          )}
          <div class="btn-row">
            <button class="btn" disabled={!ready || busy} onClick={() => doExport('save')}>
              <Icon name="download" />
              حفظ الملف
            </button>
            {shareable && (
              <button class="btn secondary" disabled={!ready || busy} onClick={() => doExport('share')}>
                <Icon name="share" />
                مشاركة
              </button>
            )}
          </div>
          <span class="field-hint">
            احفظ الملف في مكان آمن تملكه. {encrypt && 'لا يُفتح الملف إلا بكلمة مروره، ولا سبيل لاسترجاعها إن نُسيت.'}
          </span>
        </section>

        <ImportCard />
      </main>
    </>
  );
}

function ImportCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState('');
  const [parsed, setParsed] = useState<BackupFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setText(null);
    setNeedPw(false);
    setPw('');
    setParsed(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const tryParse = async (t: string, password?: string) => {
    setBusy(true);
    try {
      setParsed(await parseBackup(t, password));
      setError(null);
      setNeedPw(false);
    } catch (e) {
      setError(e instanceof BackupError || e instanceof WrongPasswordError ? e.message : 'تعذّرت قراءة الملف.');
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    reset();
    const t = await f.text();
    setText(t);
    if (isEncryptedText(t)) setNeedPw(true);
    else await tryParse(t);
  };

  const apply = async (mode: 'merge' | 'replace') => {
    if (!parsed) return;
    if (mode === 'replace') {
      const ok = await confirmDialog({
        title: 'استبدال كل البيانات؟',
        message: 'سيُحذف كل ما في التطبيق الآن، ويُكتب مكانه محتوى النسخة. رمز القفل يبقى كما هو.',
        confirmText: 'استبدال',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await restoreBackup(parsed, mode);
      toast(mode === 'replace' ? 'استُعيدت النسخة' : 'دُمجت النسخة مع بياناتك');
      reset();
    } catch {
      toast('تعذّر الاستيراد', 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = parsed ? backupCounts(parsed) : null;
  return (
    <section class="card form" aria-label="استيراد نسخة احتياطية">
      <div class="card-title" style={{ margin: 0 }}>
        <Icon name="upload" />
        استيراد نسخة احتياطية
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        class="sr-only"
        id="import-file"
        onChange={(e) => onFile(e.currentTarget.files?.[0])}
      />
      {!text && (
        <button class="btn secondary" onClick={() => fileRef.current?.click()}>
          اختيار ملف النسخة
        </button>
      )}
      {needPw && (
        <>
          <Field label="كلمة مرور الملف" error={error}>
            <input class="input" type="password" autoComplete="off" value={pw} onInput={(e) => setPw(e.currentTarget.value)} />
          </Field>
          <div class="btn-row">
            <button class="btn" disabled={!pw || busy} onClick={() => text && tryParse(text, pw)}>
              فتح النسخة
            </button>
            <button class="btn secondary" onClick={reset}>
              إلغاء
            </button>
          </div>
        </>
      )}
      {!needPw && error && (
        <>
          <Note tone="danger" icon="alert">
            {error}
          </Note>
          <button class="btn secondary" onClick={reset}>
            اختيار ملف آخر
          </button>
        </>
      )}
      {parsed && counts && (
        <>
          <dl class="kv">
            <dt>تاريخ النسخة</dt>
            <dd>
              <DateText iso={splitDateTime(parsed.exportedAt).date} only="primary" />، الساعة {formatTime(parsed.exportedAt)}
            </dd>
            {(Object.keys(STORE_LABEL) as DataStoreName[])
              .filter((k) => counts[k])
              .map((k) => (
                <Fragment key={k}>
                  <dt>{STORE_LABEL[k]}</dt>
                  <dd>{toArabicDigits(counts[k] ?? 0)}</dd>
                </Fragment>
              ))}
          </dl>
          <Note>الدمج يضيف ما في النسخة إلى بياناتك ويُبقي الأحدث عند التكرار. الاستبدال يحذف بياناتك الحالية أولًا.</Note>
          <div class="btn-row">
            <button class="btn" disabled={busy} onClick={() => apply('merge')}>
              دمج
            </button>
            <button class="btn danger" disabled={busy} onClick={() => apply('replace')}>
              استبدال
            </button>
          </div>
          <button class="btn ghost" onClick={reset}>
            إلغاء
          </button>
        </>
      )}
    </section>
  );
}
