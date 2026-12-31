// The service worker. It only shows notifications and opens the app from
// them. It keeps no pages: everything here is personal.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Browsers insist on showing something.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "ThreadLink", {
      body: message.body,
      tag: message.tag,
      // A second note on a link takes the place of the first, but not in silence.
      renotify: Boolean(message.tag),
      icon: "/icons/192.png",
      badge: "/icons/badge.png",
      data: { page: message.page },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data?.page));
});

async function open(page) {
  // Only ever a page of this app.
  let url = new URL("/", self.location.origin);
  try {
    const wanted = typeof page === "string" && new URL(page, self.location.origin);
    if (wanted && wanted.origin === self.location.origin) url = wanted;
  } catch {
    // The start page, then.
  }
  const windows = await self.clients.matchAll({ type: "window" });
  for (const client of windows) {
    try {
      await client.focus();
      await client.navigate(url.href);
      return;
    } catch {
      // Not one that can be used.
    }
  }
  await self.clients.openWindow(url.href);
}
