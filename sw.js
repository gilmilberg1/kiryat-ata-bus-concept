// Pass-through service worker: enables "install to home screen" without caching stale data.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
// Revalidate our own files on every load so phones never stay on an old version (GitHub Pages sends max-age=600).
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method === "GET" && new URL(r.url).origin === location.origin) e.respondWith(fetch(r.url, { cache: "no-cache" }));
});
// "Time to leave" alerts: tapping the notification brings the app back.
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow("./")));
});
