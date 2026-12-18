// التنقل عبر علامة # حتى لا يظهر خطأ ٤٠٤ عند إعادة التحميل على GitHub Pages.

import { useEffect, useState } from 'preact/hooks';

export const DEFAULT_ROUTE = 'today';

export function currentPath(): string {
  return location.hash.replace(/^#\/?/, '') || DEFAULT_ROUTE;
}

export function useRoute(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const f = () => {
      setPath(currentPath());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return path;
}

let depth = 0;

/** فتح صفحة فرعية (تُضاف إلى سجل الرجوع). */
export function go(path: string) {
  depth++;
  location.hash = '#/' + path;
}

/** التبويبات لا تبني سجل رجوع. */
export function switchTab(path: string) {
  depth = 0;
  location.replace('#/' + path);
}

/** رجوع: عبر السجل إن فُتحت الصفحة من داخل التطبيق، وإلا إلى الصفحة الأم. */
export function goBack(parent: string) {
  if (depth > 0) {
    depth--;
    history.back();
  } else {
    location.replace('#/' + parent);
  }
}

/** استبدال الصفحة الحالية دون إضافة إلى سجل الرجوع (مثل الانتقال من «مهمة جديدة» إلى صفحتها بعد الحفظ). */
export function replaceRoute(path: string) {
  location.replace('#/' + path);
}
