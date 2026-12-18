import '@fontsource/tajawal/400.css';
import '@fontsource/tajawal/500.css';
import '@fontsource/tajawal/700.css';
import '@fontsource/tajawal/800.css';
import './styles/app.css';

import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { go } from './lib/router';
import { applyTheme, initialTheme } from './lib/theme';
import { toast, updateBox } from './ui';

applyTheme(initialTheme());
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator) {
  // لمس إشعار تذكير والتطبيق مفتوح: يُنقل إلى المهمة أو الموعد (بعد فتح القفل إن كان مقفلًا)
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data as { type?: string; route?: unknown } | null;
    if (d?.type === 'open-route' && typeof d.route === 'string' && /^[a-z0-9/-]+$/i.test(d.route)) go(d.route);
  });
  const update = registerSW({
    onNeedRefresh() {
      updateBox.set(() => {
        updateBox.set(null);
        update(true);
      });
    },
    onOfflineReady() {
      toast('أصبح التطبيق جاهزًا للعمل دون إنترنت');
    },
  });
}
