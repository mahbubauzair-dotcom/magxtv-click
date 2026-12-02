// MAGXTV service worker — Web Push receive + notification click routing.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "MAGXTV", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "MAGXTV";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "Live sports updates from MAGXTV.CLICK",
      tag: data.tag || undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        if (client.url.indexOf(self.location.origin) === 0 && "focus" in client) {
          try {
            await client.navigate(url);
          } catch (e) {
            // same page — just focus
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })()
  );
});
