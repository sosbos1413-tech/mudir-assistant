// الوضع الليلي: فاتح أو داكن أو حسب الجهاز. يُحفظ أيضًا في localStorage ليُطبَّق فور الفتح.

import type { Theme } from './types';

const KEY = 'mudir-theme';
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let current: Theme = 'system';

export function initialTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'dark' || t === 'system') return t;
  } catch {
    /* التخزين غير متاح */
  }
  return 'system';
}

function paint() {
  const eff = current === 'system' ? (mq?.matches ? 'dark' : 'light') : current;
  document.documentElement.dataset.theme = eff;
  const color = eff === 'dark' ? '#12201a' : '#0b5d3b';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.setAttribute('content', color);
  });
}

export function applyTheme(theme: Theme) {
  current = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* التخزين غير متاح */
  }
  paint();
}

mq?.addEventListener?.('change', () => {
  if (current === 'system') paint();
});
