// لوحة الرمز: ترتيب لوحة الهاتف المعتاد (١ ٢ ٣ من اليسار) بأرقام هندية.

import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { toArabicDigits } from '../lib/digits';
import { Icon } from './Icon';

interface Props {
  onDigit: (d: string) => void;
  onDelete: () => void;
  /** زر يسار الصف الأخير (البصمة مثلًا) */
  extra?: ComponentChildren;
  disabled?: boolean;
}

export function PinPad({ onDigit, onDelete, extra, disabled }: Props) {
  // لوحة المفاتيح الفعلية أيضًا (للأجهزة ذات اللوحة)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled) return;
      if (/^[0-9\u0660-\u0669]$/.test(e.key)) {
        const d = e.key.charCodeAt(0) >= 0x0660 ? String(e.key.charCodeAt(0) - 0x0660) : e.key;
        onDigit(d);
      } else if (e.key === 'Backspace') onDelete();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDigit, onDelete, disabled]);

  const key = (d: string) => (
    <button type="button" aria-label={toArabicDigits(d)} disabled={disabled} onClick={() => onDigit(d)}>
      {toArabicDigits(d)}
    </button>
  );
  return (
    <div class="pinpad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(key)}
      {extra ?? <span />}
      {key('0')}
      <button type="button" class="plain" aria-label="حذف" disabled={disabled} onClick={onDelete}>
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5" />
        </svg>
      </button>
    </div>
  );
}

export function PinDots({ length, filled, shake }: { length: number; filled: number; shake?: boolean }) {
  return (
    <div class={'dots' + (shake ? ' shake' : '')} aria-label={`أُدخل ${toArabicDigits(filled)} من ${toArabicDigits(length)}`}>
      {Array.from({ length }, (_, i) => (
        <span key={i} class={i < filled ? 'on' : ''} />
      ))}
    </div>
  );
}

export function BioKey({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" class="plain" aria-label="الفتح بالبصمة أو الوجه" disabled={disabled} onClick={onClick}>
      <Icon name="fingerprint" />
    </button>
  );
}
