const CACHE_NAME = 'aiw-crm-v1';
const SHELL_URLS = ['/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(SHELL_URLS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/') || url.protocol === 'ws:' || url.protocol === 'wss:') return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request).then((r) => r || caches.match('/')))
  );
});

// AIW Tasks push notifications (AI_WATCH_DEPLOYMENT_PLAN.md D4, migration
// 247, ai_backend's app/services/task_push_alerts.py). Subscriptions made
// from this origin are delivered here, independently of ai_ui_react's own
// service worker -- each origin's PushManager subscription is separate.
self.addEventListener('push', (e) => {
  let data = {};
  if (e.data) {
    try {
      data = e.data.json();
    } catch (err) {
      data = { title: 'AIW CRM', body: e.data.text() };
    }
  }
  const title = data.title || 'AIW CRM';
  const innerData = data.data || {};
  const tag = innerData.taskId != null ? `task-${innerData.taskId}` : undefined;
  const options = { body: data.body || '', data: innerData, tag, renotify: !!tag };
  e.waitUntil(
    (async () => {
      if (tag) {
        const existing = await self.registration.getNotifications({ tag });
        existing.forEach((n) => n.close());
      }
      await self.registration.showNotification(title, options);
    })()
  );
});

// Opens the Tasks list on click (see src/pages/Tasks.jsx). taskId isn't
// consumed by that page yet -- a click lands on the list, not the specific
// task. Flagged as a known follow-up in AI_WATCH_DEPLOYMENT_PLAN.md D4.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = '/tasks';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
      return undefined;
    })
  );
});
