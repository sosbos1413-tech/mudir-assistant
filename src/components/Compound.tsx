// عرض الأرقام المركبة والتواريخ دون انقلاب: الجزء الأول (اليوم) في أقصى اليمين.

import { useContext } from 'preact/hooks';
import { compoundText, gregLong, gregSegs, hijriLong, hijriSegs, splitCompound } from '../lib/compound';
import { toArabicDigits } from '../lib/digits';
import { weekdayName, type ISODate } from '../lib/dates';
import { PrefsContext } from '../ui';

/** رقم مركب مثل ٣٠٨/٤٥٥/٤٨. */
export function Compound({ text, suffix = '', class: cls }: { text: string; suffix?: string; class?: string }) {
  const { segs } = splitCompound(text);
  return (
    <bdi
      dir="rtl"
      class={'cmp' + (cls ? ' ' + cls : '')}
      data-first={toArabicDigits(segs[0] ?? '')}
      data-last={toArabicDigits(segs[segs.length - 1] ?? '')}
    >
      {compoundText(text, suffix)}
    </bdi>
  );
}

interface DateTextProps {
  iso: ISODate;
  /** طويل: ٨ رجب ١٤٤٨هـ — وإلا رقمي: ٨/٧/١٤٤٨هـ */
  long?: boolean;
  weekday?: boolean;
  /** إظهار التقويمين (الافتراضي) أو الأساسي وحده */
  only?: 'primary' | 'hijri' | 'greg';
}

/** التاريخ بالهجري والميلادي معًا، والتقويم الأساسي أولًا. */
export function DateText({ iso, long = false, weekday = false, only }: DateTextProps) {
  const { primaryCal } = useContext(PrefsContext);
  const render = (cal: 'hijri' | 'greg', cls: string) => {
    if (long) {
      return (
        <bdi dir="rtl" class={`cmp ${cls}`}>
          {cal === 'hijri' ? hijriLong(iso) : gregLong(iso)}
        </bdi>
      );
    }
    const segs = cal === 'hijri' ? hijriSegs(iso) : gregSegs(iso);
    return <Compound text={segs.join('/')} suffix={cal === 'hijri' ? 'هـ' : 'م'} class={cls} />;
  };
  const first = only === 'hijri' || only === 'greg' ? only : primaryCal;
  const second = first === 'hijri' ? 'greg' : 'hijri';
  return (
    <span class="dt">
      {weekday && <span>{weekdayName(iso)}</span>}
      {render(first, 'dt-1')}
      {!only && render(second, 'dt-2')}
    </span>
  );
}
