// Shows the planner's alerts, also when the page is closed. It doesn't keep copies of the page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let n = {}; try { n = e.data.json().notification; } catch {}
  e.waitUntil(self.registration.showNotification(n.title || "FPL planner", {body: n.body || "", icon: "icon-192.png", badge: "badge.png", data: n.navigate}));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = e.notification.data || self.registration.scope;
  e.waitUntil(self.clients.matchAll({type: "window"}).then(async l => { if (!l.length) return self.clients.openWindow(url); await l[0].focus(); return l[0].navigate(url).catch(() => {}); }));
});
