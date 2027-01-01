"use strict";
/* Keeps your plans the same on all your devices, and turns on alerts. Talks to sync/worker.js. Only what you change yourself is sent:
   teams with their plans ("t:site", "t:e123"), your own minutes ("mins") and the players you keep ("keep"). The newest edit of each wins. */
const FPLSync = (A = {}) => {
  const store = A.store || {}, {esc, render} = A, url = A.url;
  const PARTS = ["name", "entry", "draft", "stamp", "fix", "fixOf", "team", "newer"];
  const pack = name => { if (name === "mins") return store.mins; if (name === "keep") return store.ui.keep;
    const t = store.teams[name.slice(2)]; return t ? Object.fromEntries(PARTS.filter(k => t[k] !== undefined).map(k => [k, t[k]])) : null; };
  const later = (mine, other) => !other || mine?.gw > other.gw ? mine : other;      // a squad FPL has shown here already is not lost
  function put(name, body) {
    if (name === "mins") store.mins = body || {}; else if (name === "keep") store.ui.keep = body || [];
    else { const k = name.slice(2), old = store.teams[k] || {}; if (body === null) delete store.teams[k];
      else { const t = {...body, team: later(old.team, body.team), newer: later(old.newer, body.newer), ...(old.league ? {league: old.league} : {})}; store.teams[k] = JSON.parse(JSON.stringify(t)); } }
  }
  const names = () => ["mins", "keep", ...Object.keys(store.teams).map(k => "t:" + k)];

  let busy = false, soon = 0, good = 0, failed = false, code = "", note = "", working = false;
  const on = () => !!(url && store.sync), me = () => store.sync;
  const say = {"wrong or old code": "That code doesn't work. It may be older than 15 minutes or already used. Make a new one on your other device.", "too many devices": "Alerts are already on for ten devices."};
  async function call(path, body, key = me()?.key, extra = {}) {
    const r = await fetch(url + path, {method: "POST", headers: {"Content-Type": "application/json", ...(key ? {Authorization: "Bearer " + key} : {})}, body: JSON.stringify(body), ...extra});
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(d.error || "error"), {status: r.status}); return d; }

  /* send your changes and get the others' */
  async function run(extra) {
    if (!on() || busy) return; const s = me(); busy = true; A.save();
    const sent = {...s.dirty}, all = s.since === 0 && !s.create, w = A.watch(), text = JSON.stringify(w), pieces = Object.keys(sent).map(name => ({name, age: Math.max(0, Date.now() - sent[name]), body: pack(name)}));
    try {
      const d = await call("sync", {since: s.since, create: !!s.create, pieces, watches: w && text !== s.watched ? [w] : []}, s.key, extra); if (me() !== s) return;
      let changed = false; for (const n in sent) if (s.dirty[n] === sent[n]) delete s.dirty[n];
      for (const p of d.pieces) if (!s.dirty[p.name] && JSON.stringify(p.body) !== JSON.stringify(pack(p.name))) { put(p.name, p.body); changed = true; }
      if (all) { const have = d.pieces.map(p => p.name); for (const n of names()) if (!have.includes(n)) s.dirty[n] = Date.now(); }      // just connected: what the others don't have yet
      s.since = d.rev; if (w) s.watched = text; delete s.create; good = Date.now(); const was = failed; failed = false;
      if (changed) A.changed(); else { A.save(); if ((was || all) && A.open()) render(); }
    } catch (e) {
      if (me() !== s) return; failed = true;
      if (e.status === 404) { store.sync = null; note = "The shared copy of your plans was deleted on another device. What you have here is still here."; A.save(); render(); }
      else if (A.open()) render();
    } finally { busy = false; if (on() && Object.keys(me().dirty).length && !failed) plan(); }
  }
  const plan = () => { clearTimeout(soon); soon = setTimeout(run, 1500); };
  const touch = (...l) => { if (on()) { for (const n of l) me().dirty[n] = Date.now(); plan(); } };

  async function start() {
    const dirty = {}; for (const n of names()) dirty[n] = Date.now();
    store.sync = {key: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), since: 0, create: true, dirty};
    await run(); if (failed) { store.sync = null; A.save(); throw Error("off"); } }
  async function join(text) {
    const d = await call("join", {code: text}, null);
    store.sync = {key: d.key, since: 0, dirty: {}}; await run();
    if (d.team && (store.teams[d.team] || d.team === "site")) A.go(d.team); }

  /* ---------- alerts on this device ---------- */
  const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const can = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const mine = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const tell = (sub, a) => { const j = sub.toJSON(); return call("alerts", {endpoint: j.endpoint, p256dh: j.keys.p256dh.replace(/=+$/, ""), auth: j.keys.auth.replace(/=+$/, ""), team: a.team, hours: a.hours, injuries: a.injuries, zone: Intl.DateTimeFormat().resolvedOptions().timeZone}); };
  async function subscribe(a) {
    await navigator.serviceWorker.register("sw.js"); const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: bytes((await call("key", {}, null)).key)});
    await tell(sub, a); }
  async function alertsOn() {
    if (await Notification.requestPermission() !== "granted") return;      // the page then says how to allow them
    if (!on()) await start(); const a = {hours: 3, injuries: true, ...store.alerts, team: store.active};
    await run(); await subscribe(a); store.alerts = a; }
  async function alertsOff() { store.alerts = null; A.save(); const sub = await mine(); if (sub) { await call("alerts", {endpoint: sub.endpoint, off: true}).catch(() => {}); await sub.unsubscribe(); } }
  async function change(k, v) { const a = {...store.alerts, [k]: v}; await subscribe(a); store.alerts = a; }

  /* ---------- the page ---------- */
  const acts = {
    start, join: () => join(document.querySelector("#sync-code").value), retry: () => run(),
    async code() { code = (await call("code", {team: store.active})).code; },
    async stop() { if (store.alerts) await alertsOff(); store.sync = null; code = ""; },
    async forget() { await call("forget", {}); if (store.alerts) await alertsOff(); store.sync = null; code = ""; note = "Deleted. Your plans stay on each device, but no longer follow each other."; },
    on: alertsOn, off: alertsOff, here: () => change("team", store.active),
    async test() { await call("test", {endpoint: (await mine())?.endpoint}); note = "Sent. It should arrive in a few seconds."; },
  };
  function click(d) { if (!d.sync) return false; go(acts[d.sync]); return true; }
  function input(el) { if (el.id === "al-hours") go(() => change("hours", +el.value)); else if (el.id === "al-inj") go(() => change("injuries", el.checked)); else return el.id === "sync-code"; return true; }
  async function go(fn) {
    if (working) return; working = true; note = "";
    try { await fn(); } catch (e) { note = say[e.message] || (e.status === 404 && "Alerts are off on this device. Turn them on again.") || "That didn't work, because the service that keeps your plans didn't answer. Try again in a moment."; }
    working = false; A.save(); render(); }
  const btn = (k, t, go) => `<button data-sync="${k}"${go ? ` class="go"` : ""}>${t}</button>`;
  const codeBox = () => !url || on() ? "" : `<h3>Connect to your other device</h3><p class="muted">On the other device, open My team, then Sync and alerts, and ask for a code. If both devices have a plan for the same team, the other device's plan is used.</p>
   <div class="row" style="margin-top:10px"><input id="sync-code" aria-label="Code from your other device" placeholder="Code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" style="flex:0 1 200px">${btn("join", "Connect")}</div>`;
  const noteBox = () => note ? `<p class="hint" role="alert" style="margin-top:14px">${esc(note)}</p>` : "";
  const time = t => new Date(t).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});
  function alertsBox() {
    const a = store.alerts, head = `<h3 style="margin-top:36px">Alerts on this device</h3>`, what = `<p class="muted">A reminder before each deadline with your planned transfers and captain, and a warning when one of your players gets injured or suspended.</p>`;
    if (!can()) return head + what + (ios() && !installed() ? `<p style="margin-top:10px">On an iPhone, alerts work only from the Home Screen:</p><ol><li>${on() ? "Get a code above, so that your plans come along." : "Turn on the same plan above and get a code, if you have a plan here."}</li><li>In Safari, tap Share and then “Add to Home Screen”.</li><li>Open FPL planner from the Home Screen, go to My team, then Sync and alerts, and enter the code there.</li><li>Turn on alerts.</li></ol>` : `<p class="hint" style="margin-top:10px">This browser can't show alerts. Try Chrome, Edge or Firefox, or update your phone.</p>`);
    if (Notification.permission === "denied") return head + what + `<p class="hint" style="margin-top:10px">Alerts from this page are blocked. Allow notifications for it in your ${ios() ? "phone's Settings under Notifications" : "browser's site settings"}, then open this page again.</p>`;
    if (!a) return head + what + `<div class="row" style="margin-top:12px">${store.active ? btn("on", "Turn on alerts", true) : "Add your team first."}</div>`;
    return head + `<p>On for <b>${esc(A.name(a.team))}</b>. Injury news is checked about once an hour. At night it waits until 8 in the morning, unless the deadline is close.</p>
     <div class="filters"><label class="field">Deadline reminder<select id="al-hours">${[[24, "A day before"], [6, "6 hours before"], [3, "3 hours before"], [1, "1 hour before"], [0, "No reminder"]].map(([v, t]) => `<option value="${v}"${v === a.hours ? " selected" : ""}>${t}</option>`).join("")}</select></label>
     <label class="row"><input type="checkbox" id="al-inj" style="min-height:24px;width:24px"${a.injuries ? " checked" : ""}> Injury warnings</label></div>
     <div class="row">${btn("test", "Send a test alert")}${store.active && store.active !== a.team ? btn("here", `Switch to ${esc(A.name(store.active))}`) : ""}${btn("off", "Turn off")}</div>`;
  }
  const view = () => `<div class="wrap setup"><h2>Sync and alerts</h2>${noteBox()}<h3 style="margin-top:20px">The same plan on all your devices</h3>` + (on()
    ? `<p>${failed ? "Your latest changes are saved here but haven't reached your other devices yet." : `On. ${good ? `Checked at ${time(good)}. ` : ""}Your transfers, line-ups, chips and own minutes follow you to every connected device.`}</p>
       ${code ? `<p class="sync-code" aria-label="Your code">${code.slice(0, 4)} ${code.slice(4)}</p><p>On the other device, open the planner, go to My team, then Sync and alerts, and type this code. It works once, within 15 minutes. Don't share it: whoever uses it can see and change your plans.</p>` : ""}
       <div class="row" style="margin-top:12px">${failed ? btn("retry", "Try again", true) : ""}${btn("code", code ? "New code" : "Connect another device", !code && !failed)}${btn("stop", "Stop on this device")}${btn("forget", "Delete the shared copy")}</div>`
    : `<p class="muted">Plans are saved only in this browser now. Turn this on and they follow you to your phone and laptop. No account or email needed. A copy is kept online, and only devices you connect with a code can open it.</p>
       <div class="row" style="margin-top:12px">${btn("start", "Turn on", true)}</div>${codeBox()}`) + alertsBox() + `</div>`;

  function begin() {
    if (!url) return; const awake = () => { if (document.hidden) { if (on() && Object.keys(me().dirty).length) { clearTimeout(soon); run({keepalive: true}); } } else run(); };
    run(); setInterval(() => !document.hidden && run(), 6e4); document.addEventListener("visibilitychange", awake);
    if (store.alerts && on() && can() && Notification.permission === "granted") subscribe(store.alerts).catch(() => {});      // browsers sometimes change the address alerts go to
  }
  return {pack, put, run, touch, start, join, click, input, view, codeBox, noteBox, begin, on};
};
if (typeof module !== "undefined") module.exports = FPLSync;
