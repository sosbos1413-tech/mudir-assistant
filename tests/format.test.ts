import { describe, expect, it } from 'vitest';
import { formatMoney, formatNumber, formatPercent, parseNumber, toArabicDigits, toLatinDigits } from '../src/lib/digits';
import { addDays, diffDays, endOfWeek, formatDuration, formatTime, relativeDayLabel, startOfWeek, weekdayName } from '../src/lib/dates';
import { gregToISO, hijriMonthLength, hijriToISO, toHijri } from '../src/lib/hijri';
import { compoundText, gregLong, hijriLong, hijriNumeric, RLM, splitCompound } from '../src/lib/compound';

describe('الأرقام', () => {
  it('تحويل الأرقام في الاتجاهين', () => {
    expect(toArabicDigits('2026-12-17')).toBe('٢٠٢٦-١٢-١٧');
    expect(toLatinDigits('٣٠٨/٤٥٥/٤٨')).toBe('308/455/48');
    expect(toLatinDigits('۱۲۳')).toBe('123');
  });
  it('فاصل الآلاف والمبالغ', () => {
    expect(formatNumber(20000)).toBe('٢٠٬٠٠٠');
    expect(formatNumber(1234567)).toBe('١٬٢٣٤٬٥٦٧');
    expect(formatNumber(999)).toBe('٩٩٩');
    expect(formatMoney(20000)).toBe('(٢٠٬٠٠٠) ريال');
    expect(formatMoney(1500.5)).toBe('(١٬٥٠٠٫٥٠) ريال');
    expect(formatPercent(75.4)).toBe('٧٥٪');
  });
  it('قراءة عدد مكتوب بأي أرقام', () => {
    expect(parseNumber('٢٠٬٠٠٠')).toBe(20000);
    expect(parseNumber('20,000')).toBe(20000);
    expect(parseNumber('abc')).toBeNull();
  });
});

describe('التاريخ الهجري (أم القرى)', () => {
  it('١٧ ديسمبر ٢٠٢٦م = ٨ رجب ١٤٤٨هـ', () => {
    expect(toHijri('2026-12-17')).toEqual({ y: 1448, m: 7, d: 8 });
    expect(hijriLong('2026-12-17')).toBe('٨ رجب ١٤٤٨هـ');
    expect(gregLong('2026-12-17')).toBe('١٧ ديسمبر ٢٠٢٦م');
  });
  it('التحويل من الهجري إلى الميلادي وعكسه لعامين كاملين', () => {
    let iso = '2025-06-01';
    for (let i = 0; i < 730; i++) {
      const h = toHijri(iso);
      expect(hijriToISO(h.y, h.m, h.d)).toBe(iso);
      iso = addDays(iso, 1);
    }
  });
  it('تواريخ بعيدة عن نقطة المرجع', () => {
    for (const iso of ['1990-03-15', '2010-11-30', '2045-07-04']) {
      const h = toHijri(iso);
      expect(hijriToISO(h.y, h.m, h.d)).toBe(iso);
    }
  });
  it('اليوم الثلاثون في شهر من ٢٩ يومًا غير موجود', () => {
    for (let m = 1; m <= 12; m++) {
      const len = hijriMonthLength(1448, m);
      expect([29, 30]).toContain(len);
      if (len === 29) expect(hijriToISO(1448, m, 30)).toBeNull();
    }
    expect(hijriToISO(1448, 13, 1)).toBeNull();
  });
  it('التحقق من التاريخ الميلادي', () => {
    expect(gregToISO(2026, 2, 29)).toBeNull();
    expect(gregToISO(2028, 2, 29)).toBe('2028-02-29');
  });
});

describe('الأرقام المركبة', () => {
  it('علامة RLM قبل كل فاصل والأرقام هندية', () => {
    expect(compoundText('308/455/48')).toBe(`٣٠٨${RLM}/٤٥٥${RLM}/٤٨`);
    expect(hijriNumeric('2026-12-17')).toBe(`٨${RLM}/٧${RLM}/١٤٤٨هـ`);
    expect(splitCompound('12-7')).toEqual({ segs: ['12', '7'], seps: ['-'] });
  });
});

describe('أدوات التاريخ', () => {
  it('الأسبوع يبدأ الأحد', () => {
    expect(startOfWeek('2026-12-17')).toBe('2026-12-13');
    expect(endOfWeek('2026-12-17')).toBe('2026-12-19');
    expect(weekdayName('2026-12-13')).toBe('الأحد');
  });
  it('الأيام النسبية', () => {
    expect(relativeDayLabel('2026-12-18', '2026-12-17')).toBe('غدًا');
    expect(relativeDayLabel('2026-12-16', '2026-12-17')).toBe('أمس');
    expect(relativeDayLabel('2026-12-25', '2026-12-17')).toBeNull();
    expect(diffDays('2026-12-17', '2027-01-01')).toBe(15);
  });
  it('الوقت والمدة', () => {
    expect(formatTime(new Date(2026, 11, 17, 9, 30).toISOString())).toBe('٩:٣٠ ص');
    expect(formatDuration(30)).toBe('نصف ساعة');
    expect(formatDuration(120)).toBe('ساعتان');
    expect(formatDuration(90)).toBe('ساعة ونصف');
    expect(formatDuration(150)).toBe('ساعتان ونصف');
    expect(formatDuration(75)).toBe('ساعة و١٥ دقيقة');
  });
});
