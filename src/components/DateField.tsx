// اختيار التاريخ: أزرار سريعة، أو إدخال يوم/شهر/سنة بالهجري أو الميلادي.
// الخانات مرتبة كما يُعرض التاريخ: اليوم في اليمين.

import { useContext, useRef, useState } from 'preact/hooks';
import { addDays, todayISO, type ISODate } from '../lib/dates';
import { onlyDigits, toArabicDigits } from '../lib/digits';
import { gregLong, hijriLong } from '../lib/compound';
import { gregToISO, hijriMonthLength, hijriToISO, toGreg, toHijri } from '../lib/hijri';
import type { PrimaryCal } from '../lib/types';
import { PrefsContext } from '../ui';
import { DateText } from './Compound';
import { Segmented } from './Form';

interface Props {
  label: string;
  value: ISODate | '';
  onChange: (v: ISODate | '') => void;
  /** يسمح بـ«بلا تاريخ» */
  optional?: boolean;
}

type Parts = { d: string; m: string; y: string };

function partsFor(iso: ISODate | '', cal: PrimaryCal): Parts {
  if (!iso) return { d: '', m: '', y: '' };
  const p = cal === 'hijri' ? toHijri(iso) : toGreg(iso);
  return { d: String(p.d), m: String(p.m), y: String(p.y) };
}

export function DateField({ label, value, onChange, optional }: Props) {
  const today = todayISO();
  const quick: { label: string; v: ISODate }[] = [
    { label: 'اليوم', v: today },
    { label: 'غدًا', v: addDays(today, 1) },
    { label: 'بعد غد', v: addDays(today, 2) },
  ];
  const { primaryCal } = useContext(PrefsContext);
  const [custom, setCustom] = useState(!!value && !quick.some((q) => q.v === value));
  const [cal, setCal] = useState<PrimaryCal>(primaryCal);
  const [parts, setParts] = useState<Parts>(() => partsFor(value, primaryCal));
  const [error, setError] = useState<string | null>(null);
  const mRef = useRef<HTMLInputElement>(null);
  const yRef = useRef<HTMLInputElement>(null);

  const resolve = (p: Parts, c: PrimaryCal) => {
    if (!p.d || !p.m || p.y.length < 4) {
      setError(null);
      onChange('');
      return;
    }
    const y = Number(p.y);
    const m = Number(p.m);
    const d = Number(p.d);
    const iso = c === 'hijri' ? hijriToISO(y, m, d) : gregToISO(y, m, d);
    if (iso) {
      setError(null);
      onChange(iso);
    } else {
      let msg = 'التاريخ غير صحيح';
      if (c === 'hijri' && d === 30 && m >= 1 && m <= 12 && y >= 1300 && y <= 1600 && hijriMonthLength(y, m) === 29) {
        msg = 'هذا الشهر الهجري ٢٩ يومًا';
      }
      setError(msg);
      onChange('');
    }
  };

  const setPart = (k: keyof Parts, raw: string) => {
    const max = k === 'y' ? 4 : 2;
    const v = onlyDigits(raw).slice(0, max);
    const next = { ...parts, [k]: v };
    setParts(next);
    resolve(next, cal);
    if (v.length === max) {
      if (k === 'd') mRef.current?.focus();
      if (k === 'm') yRef.current?.focus();
    }
  };

  const switchCal = (c: PrimaryCal) => {
    setCal(c);
    const p = value ? partsFor(value, c) : { d: '', m: '', y: '' };
    setParts(p);
    setError(null);
  };

  const pickQuick = (v: ISODate | '') => {
    setCustom(false);
    setError(null);
    setParts(partsFor(v, cal));
    onChange(v);
  };

  const chips = [
    ...quick.map((q) => ({ value: q.v, label: q.label })),
    { value: 'custom', label: 'تاريخ آخر' },
    ...(optional ? [{ value: 'none', label: 'بلا تاريخ' }] : []),
  ];
  const selected = custom ? 'custom' : value || (optional ? 'none' : '');

  return (
    <div class="field" role="group" aria-label={label}>
      <span class="field-label">{label}</span>
      <Segmented
        label={label}
        value={selected}
        options={chips}
        onChange={(v) => {
          if (v === 'custom') {
            setCustom(true);
            setParts(partsFor(value, cal));
          } else if (v === 'none') pickQuick('');
          else pickQuick(v);
        }}
      />
      {custom && (
        <div class="date-box">
          <Segmented
            label="التقويم"
            block
            value={cal}
            options={[
              { value: 'hijri', label: 'هجري' },
              { value: 'greg', label: 'ميلادي' },
            ]}
            onChange={switchCal}
          />
          <div class="dmy">
            <input
              class="input d"
              inputMode="numeric"
              aria-label="اليوم"
              placeholder="يوم"
              value={toArabicDigits(parts.d)}
              onInput={(e) => setPart('d', e.currentTarget.value)}
            />
            <span class="dmy-sep" aria-hidden="true">/</span>
            <input
              ref={mRef}
              class="input m"
              inputMode="numeric"
              aria-label="الشهر"
              placeholder="شهر"
              value={toArabicDigits(parts.m)}
              onInput={(e) => setPart('m', e.currentTarget.value)}
            />
            <span class="dmy-sep" aria-hidden="true">/</span>
            <input
              ref={yRef}
              class="input y"
              inputMode="numeric"
              aria-label="السنة"
              placeholder="سنة"
              value={toArabicDigits(parts.y)}
              onInput={(e) => setPart('y', e.currentTarget.value)}
            />
          </div>
          {error ? (
            <span class="field-error">{error}</span>
          ) : value ? (
            <span class="field-hint">يوافق {cal === 'hijri' ? gregLong(value) : hijriLong(value)}</span>
          ) : (
            <span class="field-hint">{cal === 'hijri' ? 'مثال: ٢٦ / ٦ / ١٤٤٨' : 'مثال: ١٧ / ١٢ / ٢٠٢٦'}</span>
          )}
        </div>
      )}
      {!custom && value && (
        <span class="field-hint">
          <DateText iso={value} long weekday />
        </span>
      )}
    </div>
  );
}
