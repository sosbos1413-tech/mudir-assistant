// إشعارات الجوال عبر المتصفح نفسه (Service Worker)، دون أي خادم أو خدمة دفع خارجية.
// لذلك تصل والتطبيق مفتوح أو في الخلفية القريبة فقط؛ وما يلزم وصوله والتطبيق مغلق
// يُضاف إلى تقويم الجوال بملف ics.

export type NotifState = 'unsupported' | NotificationPermission;

export function notifState(): NotifState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export const canNotify = () => notifState() === 'granted';

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export interface NotifyOpts {
  title: string;
  body: string;
  /** يمنع تكرار الإشعار نفسه */
  tag: string;
  /** الصفحة التي تُفتح عند لمس الإشعار */
  route: string;
}

export async function showNotification(o: NotifyOpts): Promise<boolean> {
  if (!canNotify()) return false;
  const opts: NotificationOptions = {
    body: o.body,
    tag: o.tag,
    lang: 'ar',
    dir: 'rtl',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    data: { route: o.route },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(o.title, opts);
      return true;
    }
    const n = new Notification(o.title, opts);
    n.onclick = () => {
      window.focus();
      location.hash = '#/' + o.route;
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

// ——— ما أُرسل إشعاره (على الجهاز، حتى لا يتكرر بعد إعادة الفتح) ———

const KEY = 'mudir-notified';
const KEEP_MS = 3 * 24 * 3600_000;

function load(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

export function wasNotified(key: string): boolean {
  return key in load();
}

export function markNotified(key: string, now = Date.now()) {
  const m = load();
  m[key] = now;
  for (const [k, t] of Object.entries(m)) if (now - t > KEEP_MS) delete m[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // التخزين ممتلئ: أسوأ ما يحدث تكرار إشعار
  }
}
