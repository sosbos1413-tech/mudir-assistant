// يُضاف إلى Service Worker: لمس إشعار التذكير يفتح التطبيق على المهمة أو الموعد.
// لا اتصال بأي جهة خارجية؛ الإشعار يُنشأ على الجهاز نفسه.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const route = typeof data.route === 'string' && /^[a-z0-9/-]+$/i.test(data.route) ? data.route : 'today';
  const url = new URL('./#/' + route, self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.startsWith(self.registration.scope) && 'focus' in w) {
          w.postMessage({ type: 'open-route', route });
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
