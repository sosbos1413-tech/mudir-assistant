import '@fontsource/tajawal/400.css';
import '@fontsource/tajawal/500.css';
import '@fontsource/tajawal/700.css';
import '@fontsource/tajawal/800.css';
import './styles/app.css';

import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { applyTheme, initialTheme } from './lib/theme';
import { toast, updateBox } from './ui';

applyTheme(initialTheme());
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator) {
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
