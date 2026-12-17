import { wipeAll } from './db';

/** مسح بيانات التطبيق كلها من الجهاز ثم إعادة التشغيل على الإعداد الأول. */
export async function wipeEverything(): Promise<void> {
  await wipeAll();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* التخزين غير متاح */
  }
  location.replace(location.pathname);
}
