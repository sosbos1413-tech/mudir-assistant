// الأرقام تُخزَّن لاتينية (للفرز والحساب) وتُعرض هندية.

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** يحوّل الأرقام اللاتينية في النص إلى أرقام هندية للعرض. */
export function toArabicDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/** يحوّل أي أرقام هندية أو فارسية في النص إلى لاتينية للتخزين. */
export function toLatinDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** يُبقي الأرقام فقط (بعد توحيدها لاتينية). */
export function onlyDigits(input: string): string {
  return toLatinDigits(input).replace(/\D/g, '');
}

/** عدد بفاصل الآلاف «٬» وفاصلة عشرية «٫»، بأرقام هندية. */
export function formatNumber(n: number, fractionDigits = 0): string {
  const fixed = Math.abs(n).toFixed(fractionDigits);
  const [int, frac] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return toArabicDigits((n < 0 ? '-' : '') + grouped + (frac ? '٫' + frac : ''));
}

/** مبلغ بين قوسين: (٢٠٬٠٠٠) ريال */
export function formatMoney(n: number, currency = 'ريال'): string {
  return `(${formatNumber(n, Number.isInteger(n) ? 0 : 2)}) ${currency}`;
}

/** يقرأ عددًا مكتوبًا بأي أرقام، مع فواصل الآلاف أو بدونها. */
export function parseNumber(input: string): number | null {
  const s = toLatinDigits(input.trim()).replace(/[٬,\s]/g, '').replace('٫', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** نسبة مئوية: ٧٥٪ */
export function formatPercent(n: number): string {
  return `${toArabicDigits(Math.round(n))}٪`;
}
