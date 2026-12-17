// شاشة القفل والإعداد الأول.

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { BioKey, PinDots, PinPad } from '../components/PinPad';
import { Icon } from '../components/Icon';
import { saveSettings } from '../lib/db';
import { toArabicDigits } from '../lib/digits';
import { bioAvailable, bioRegister, bioVerify, checkPin, lockoutRemainingMs, PIN_MAX, PIN_MIN, setPin } from '../lib/lock';
import { arCount } from '../lib/text';
import type { Settings } from '../lib/types';
import { wipeEverything } from '../lib/wipe';
import { confirmDialog, sessionBox, toast } from '../ui';

function useShake(): [boolean, () => void] {
  const [shake, setShake] = useState(false);
  return [
    shake,
    () => {
      setShake(true);
      setTimeout(() => setShake(false), 400);
    },
  ];
}

/** إدخال الرمز مع حماية من النقرات المتلاحقة قبل إعادة الرسم. */
function usePinInput(maxLen: number, onFull?: (pin: string) => void) {
  const ref = useRef('');
  const [pin, setPinState] = useState('');
  const set = (v: string) => {
    ref.current = v;
    setPinState(v);
  };
  const onDigit = useCallback(
    (d: string) => {
      if (ref.current.length >= maxLen) return;
      const next = ref.current + d;
      set(next);
      if (next.length === maxLen) onFull?.(next);
    },
    [maxLen, onFull],
  );
  const onDelete = useCallback(() => set(ref.current.slice(0, -1)), []);
  return { pin, set, onDigit, onDelete };
}

async function forgotPin() {
  const ok = await confirmDialog({
    title: 'نسيت الرمز؟',
    message:
      'لا يمكن استرجاع الرمز، لأنه لا يُحفظ إلا مُجزَّأً على هذا الجوال.\nالحل الوحيد: مسح بيانات التطبيق كلها والبدء من جديد، ثم استيراد آخر نسخة احتياطية حفظتها.',
    confirmText: 'مسح والبدء من جديد',
    danger: true,
  });
  if (!ok) return;
  const sure = await confirmDialog({
    title: 'تأكيد المسح',
    message: 'ستُحذف كل المهام والمواعيد والبيانات من هذا الجوال نهائيًا.',
    confirmText: 'نعم، امسح كل شيء',
    danger: true,
  });
  if (sure) await wipeEverything();
}

function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return arCount(s, 'ثانية واحدة', 'ثانيتين', 'ثوانٍ', 'ثانية');
  const m = Math.ceil(s / 60);
  return arCount(m, 'دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة');
}

export function LockScreen({ settings }: { settings: Settings }) {
  const len = settings.pinLength ?? PIN_MIN;
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, doShake] = useShake();
  const [now, setNow] = useState(Date.now());
  const wait = lockoutRemainingMs(settings, now);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]);

  const submit = async (p: string) => {
    setBusy(true);
    const r = await checkPin(p);
    setBusy(false);
    input.set('');
    if (r.ok) {
      sessionBox.set('unlocked');
      return;
    }
    setNow(Date.now());
    doShake();
    if (r.waitMs) setMsg('');
    else if (r.attemptsLeft && r.attemptsLeft <= 3) {
      setMsg(`رمز غير صحيح. ${arCount(r.attemptsLeft, 'بقيت محاولة واحدة', 'بقيت محاولتان', 'محاولات باقية', 'محاولة باقية')}`);
    } else setMsg('رمز غير صحيح');
  };
  const input = usePinInput(len, submit);

  const tryBio = async (auto = false) => {
    if (!settings.bioCredId || lockoutRemainingMs(settings) > 0) return;
    try {
      if (await bioVerify(settings.bioCredId)) sessionBox.set('unlocked');
      else if (!auto) setMsg('تعذّر التحقق، استخدم الرمز');
    } catch (e) {
      const name = (e as Error).name;
      if (!auto && name !== 'NotAllowedError' && name !== 'AbortError') setMsg('تعذّر استخدام البصمة، استخدم الرمز');
    }
  };

  // محاولة البصمة تلقائيًا عند ظهور الشاشة
  useEffect(() => {
    if (!settings.bioCredId) return;
    if (document.visibilityState === 'visible') {
      tryBio(true);
      return;
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVis);
        tryBio(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locked = wait > 0;
  return (
    <main class="lock">
      <div class="lock-top">
        <div class="app-mark" aria-hidden="true">
          م
        </div>
        <h1>مساعد المدير العام</h1>
        <p>{locked ? 'محاولات خاطئة كثيرة' : 'أدخل رمز الدخول'}</p>
      </div>
      <PinDots length={len} filled={input.pin.length} shake={shake} />
      <div class="lock-msg" role="alert">
        {locked ? `حاول بعد ${formatWait(wait)}` : msg}
      </div>
      <PinPad
        onDigit={input.onDigit}
        onDelete={input.onDelete}
        disabled={busy || locked}
        extra={settings.bioCredId ? <BioKey onClick={() => tryBio()} disabled={locked} /> : undefined}
      />
      <button type="button" class="link" onClick={forgotPin}>
        نسيت الرمز؟
      </button>
    </main>
  );
}

type Step = 'welcome' | 'pin' | 'confirm' | 'bio';

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('welcome');
  const [first, setFirst] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, doShake] = useShake();
  const [bioOk, setBioOk] = useState(false);

  useEffect(() => {
    bioAvailable().then(setBioOk);
  }, []);

  const choose = usePinInput(PIN_MAX, (p) => {
    setFirst(p);
    choose.set('');
    setStep('confirm');
  });

  const confirm = usePinInput(first.length || PIN_MAX, async (p) => {
    if (p !== first) {
      doShake();
      setMsg('الرمزان غير متطابقين، اختر الرمز من جديد');
      confirm.set('');
      setFirst('');
      setStep('pin');
      return;
    }
    setBusy(true);
    await setPin(p);
    setBusy(false);
    confirm.set('');
    if (bioOk) setStep('bio');
    else onDone();
  });

  const enableBio = async () => {
    setBusy(true);
    try {
      const id = await bioRegister();
      await saveSettings({ bioCredId: id });
      toast('فُعّل الفتح بالبصمة أو الوجه');
    } catch {
      toast('لم يُفعَّل. يمكنك تفعيله لاحقًا من الإعدادات', 'error');
    }
    setBusy(false);
    onDone();
  };

  if (step === 'welcome') {
    return (
      <main class="lock">
        <div class="lock-top">
          <div class="app-mark" aria-hidden="true">
            م
          </div>
          <h1>مساعد المدير العام</h1>
          <p>مدير مكتبك على جوالك</p>
        </div>
        <div class="welcome-points">
          <div>
            <Icon name="shield" />
            <span>بياناتك تبقى على هذا الجوال وحده، ولا تُرسل إلى أي جهة.</span>
          </div>
          <div>
            <Icon name="lock" />
            <span>يُقفل التطبيق برمز تختاره، وبالبصمة أو الوجه إن شئت.</span>
          </div>
          <div>
            <Icon name="database" />
            <span>احفظ نسخة احتياطية بانتظام، فلا نسخة من بياناتك خارج الجوال غيرها.</span>
          </div>
        </div>
        <div class="lock-actions">
          <button class="btn light" onClick={() => setStep('pin')}>
            ابدأ
          </button>
        </div>
      </main>
    );
  }

  if (step === 'bio') {
    return (
      <main class="lock">
        <div class="lock-top">
          <div class="app-mark" aria-hidden="true">
            <Icon name="fingerprint" />
          </div>
          <h1>الفتح بالبصمة أو الوجه؟</h1>
          <p>أسرع من كتابة الرمز في كل مرة، ويبقى الرمز بديلًا دائمًا.</p>
        </div>
        <div class="lock-actions">
          <button class="btn light" disabled={busy} onClick={enableBio}>
            تفعيل
          </button>
          <button class="link" disabled={busy} onClick={onDone}>
            ليس الآن
          </button>
        </div>
      </main>
    );
  }

  const isChoose = step === 'pin';
  const cur = isChoose ? choose : confirm;
  const dots = isChoose ? Math.max(PIN_MIN, choose.pin.length) : first.length;
  return (
    <main class="lock">
      <div class="lock-top">
        <div class="app-mark" aria-hidden="true">
          <Icon name="lock" />
        </div>
        <h1>{isChoose ? 'اختر رمز الدخول' : 'أعد إدخال الرمز'}</h1>
        <p>
          {isChoose
            ? `من ${toArabicDigits(PIN_MIN)} إلى ${toArabicDigits(PIN_MAX)} أرقام، تفتح به التطبيق`
            : 'للتأكد من أنك كتبته كما تريد'}
        </p>
      </div>
      <PinDots length={dots} filled={cur.pin.length} shake={shake} />
      <div class="lock-msg" role="alert">
        {msg}
      </div>
      <PinPad onDigit={(d) => (setMsg(''), cur.onDigit(d))} onDelete={cur.onDelete} disabled={busy} />
      <div class="lock-actions">
        {isChoose ? (
          <button
            class="btn light"
            disabled={choose.pin.length < PIN_MIN}
            onClick={() => {
              setFirst(choose.pin);
              choose.set('');
              setStep('confirm');
            }}
          >
            التالي
          </button>
        ) : (
          <button
            class="link"
            onClick={() => {
              confirm.set('');
              setFirst('');
              setStep('pin');
            }}
          >
            تغيير الرمز
          </button>
        )}
      </div>
    </main>
  );
}
