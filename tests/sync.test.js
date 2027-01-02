// node --test tests/sync.test.js      (Node 22.13 or newer)
const test = require("node:test"), assert = require("node:assert"), {DatabaseSync} = require("node:sqlite"), path = require("node:path");
const fs = require("node:fs"), code = fs.readFileSync(path.join(__dirname, "../sync/worker.js"), "utf8");
let copy = 0; const load = () => import("data:text/javascript;base64," + Buffer.from(code + "\n//" + copy++).toString("base64"));      // a fresh worker each time
const SITE = "https://lleo18.github.io", key = c => c.repeat(43), A = key("a"), B = key("b");

/* as much of Cloudflare's D1 as the worker uses */
function d1() {
  const db = new DatabaseSync(":memory:");
  const prepare = (sql, v = []) => ({bind: (...x) => prepare(sql, x), run1() { const s = db.prepare(sql); return {results: s.columns().length ? s.all(...v).map(r => ({...r})) : (s.run(...v), [])}; },
    async run() { return this.run1(); }, async all() { return this.run1(); }, async first(c) { const r = this.run1().results[0]; return r ? c ? r[c] : r : null; }});
  return {prepare: s => prepare(s), async batch(l) { db.exec("BEGIN"); try { const out = l.map(s => s.run1()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } }};
}
async function service() {
  const w = (await load()).default, env = {DB: d1()};
  const ask = async (p, body = {}, k = A, origin = SITE) => { const r = await w.fetch(new Request("https://x.dev/" + p, {method: "POST", headers: {Origin: origin, ...(k ? {Authorization: "Bearer " + k} : {})}, body: JSON.stringify(body)}), env); return {status: r.status, ...(await r.json().catch(() => ({})))}; };
  return {w, env, ask};
}
const piece = (body, age = 0, name = "t:site") => ({name, age, body});
const device = async () => { const p = await crypto.subtle.generateKey({name: "ECDH", namedCurve: "P-256"}, true, ["deriveBits"]), auth = crypto.getRandomValues(new Uint8Array(16)), raw = Buffer.from(await crypto.subtle.exportKey("raw", p.publicKey));
  return {p, auth, raw, sub: {endpoint: "https://web.push.apple.com/" + Math.random(), p256dh: raw.toString("base64url"), auth: Buffer.from(auth).toString("base64url"), team: "site", hours: 3, injuries: true, zone: "Europe/Helsinki"}}; };
/* read an alert the way a phone does (RFC 8291) */
async function unseal(d, body) {
  body = Buffer.from(body); const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), data = body.subarray(86), enc = s => Buffer.from(s);
  const shared = await crypto.subtle.deriveBits({name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, {name: "ECDH", namedCurve: "P-256"}, false, [])}, d.p.privateKey, 256);
  const hk = async (s, k, info, n) => crypto.subtle.deriveBits({name: "HKDF", hash: "SHA-256", salt: s, info}, await crypto.subtle.importKey("raw", k, "HKDF", false, ["deriveBits"]), n * 8);
  const ikm = await hk(d.auth, shared, Buffer.concat([enc("WebPush: info\0"), d.raw, theirs]), 32), k = await crypto.subtle.importKey("raw", await hk(salt, ikm, enc("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
  const text = Buffer.from(await crypto.subtle.decrypt({name: "AES-GCM", iv: await hk(salt, ikm, enc("Content-Encoding: nonce\0"), 12)}, k, data)); assert.equal(text.at(-1), 2); return JSON.parse(text.subarray(0, -1)).notification;
}

test("edits reach the other device, and the newest wins", async () => {
  const {ask} = await service(); let r = await ask("sync", {since: 0, create: true, pieces: [piece({v: "laptop"}, 5000)]});
  assert.deepEqual([r.status, r.rev], [200, 1]);
  r = await ask("sync", {since: 0}); assert.deepEqual(r.pieces, [{name: "t:site", body: {v: "laptop"}}]);
  assert.deepEqual((await ask("sync", {since: 1})).pieces, []);
  r = await ask("sync", {since: 0, pieces: [piece({v: "old edit made offline"}, 9000)]}); assert.deepEqual(r.pieces[0].body, {v: "laptop"});
  await ask("sync", {since: 1, pieces: [piece({v: "phone"}, 10)]}); assert.deepEqual((await ask("sync", {since: 2})).pieces[0].body, {v: "phone"});
  await ask("sync", {since: 3, pieces: [piece(null)]}); assert.deepEqual((await ask("sync", {since: 3})).pieces[0].body, null);
});
test("nobody gets in without the key", async () => {
  const {ask, env} = await service(); await ask("sync", {since: 0, create: true, pieces: [piece({secret: 1})]});
  assert.equal((await ask("sync", {since: 0}, B)).status, 404); assert.equal((await ask("sync", {since: 0}, "4180202")).status, 401); assert.equal((await ask("sync", {since: 0}, null)).status, 401);
  assert.equal((await ask("sync", {since: 0}, A, "https://evil.example")).status, 403);
  await ask("sync", {since: 0, create: true}, B); assert.deepEqual((await ask("sync", {since: 0}, B)).pieces, []);
  const d = await device(); await ask("alerts", d.sub); assert.equal((await ask("test", {endpoint: d.sub.endpoint}, B)).status, 404);
  await ask("alerts", {endpoint: d.sub.endpoint, off: true}, B); assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM subs").first("n"), 1);
  assert.ok(!JSON.stringify((await env.DB.prepare("SELECT * FROM spaces").all()).results).includes(A));
});
test("a code connects one device, once", async () => {
  const {ask, env} = await service(); await ask("sync", {since: 0, create: true}); const {code} = await ask("code", {team: "site"});
  assert.match(code, /^[2-9A-HJKMNP-TV-Z]{8}$/); assert.equal((await ask("join", {code: "AAAAAAAA"}, null)).status, 404);
  const r = await ask("join", {code: code.slice(0, 4).toLowerCase() + " " + code.slice(4)}, null); assert.deepEqual([r.key, r.team], [A, "site"]); assert.equal((await ask("join", {code}, null)).status, 404);
  const late = (await ask("code", {team: null})).code; await env.DB.prepare("UPDATE codes SET until = 1").run(); assert.equal((await ask("join", {code: late}, null)).status, 404);
});
test("bad requests are refused and change nothing", async () => {
  const {ask} = await service(); await ask("sync", {since: 0, create: true});
  for (const p of [piece({}, 0, "t:__proto__"), piece({}, -5), piece("x".repeat(6e4)), {name: "mins", age: 0}]) assert.equal((await ask("sync", {since: 0, pieces: [piece({ok: 1}), p]})).status, 400);
  assert.deepEqual((await ask("sync", {since: 0})).pieces, []); const d = await device();
  for (const x of [{endpoint: "https://evil.example/x"}, {endpoint: "http://fcm.googleapis.com/x"}, {endpoint: "https://fcm.googleapis.com.evil.example/x"}, {hours: 99}, {team: "x"}]) assert.equal((await ask("alerts", {...d.sub, ...x})).status, 400);
  assert.equal((await ask("constructor")).status, 404);
});
test("deleting the shared copy removes everything", async () => {
  const {ask, env} = await service(); await ask("sync", {since: 0, create: true, pieces: [piece({a: 1})], watches: [{team: "site", gw: 20, entry: 1, ids: [1], note: ""}]}); await ask("alerts", (await device()).sub); await ask("code", {team: null}); await ask("forget");
  for (const t of ["spaces", "pieces", "watches", "subs", "codes"]) assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM " + t).first("n"), 0);
  assert.equal((await ask("sync", {since: 0})).status, 404);
});

const sub = x => ({hours: 3, injuries: 1, zone: "Europe/Helsinki", ids: "[1,2]", gw: 20, note: "Your plan: Hill to Silva. Captain Haaland.", told: '{"1":100,"2":100}', reminded: null, ...x}), next = [20, "2027-01-05T18:00:00Z"], at = s => Date.parse(s);
test("what to say and when", async () => {
  const {due} = await load(), news = {1: ["Saka", 25, "Knock - 25% chance of playing"], 9: ["Other", 0, "x"]};
  let r = due(sub(), {now: at("2027-01-04T12:00Z"), next, news}); assert.deepEqual(r.out.map(m => m.title), ["Saka: 25% chance to play"]); assert.equal(r.out[0].body, "Knock - 25% chance of playing. GW20 deadline Tue 20:00."); assert.equal(r.save.told, '{"1":25,"2":100}');
  assert.equal(due(sub({told: r.save.told}), {now: at("2027-01-04T12:10Z"), next, news}).out.length, 0);                                   // told once
  assert.equal(due(sub({told: null}), {now: at("2027-01-04T12:00Z"), next, news}).out.length, 0);                                          // known before alerts were turned on
  assert.deepEqual(due(sub(), {now: at("2027-01-04T01:00Z"), next, news}), {out: [], save: {}});                                           // night in Helsinki: wait for the morning
  assert.deepEqual(due(sub(), {now: at("2027-01-04T12:00Z"), next, news: null}), {out: [], save: {}});                                     // FPL is closed
  assert.equal(due(sub({told: '{"1":0,"2":100}'}), {now: at("2027-01-04T12:00Z"), next, news}).out.length, 0);                             // better is no warning
  r = due(sub({told: '{"1":25,"2":100}'}), {now: at("2027-01-05T15:00Z"), next, news}); assert.equal(r.out[0].title, "GW20 deadline in 3 hours"); assert.equal(r.out[0].body, "Tue 20:00. Your plan: Hill to Silva. Captain Haaland. Chance to play: Saka 25%."); assert.equal(r.save.reminded, 20);
  assert.equal(due(sub({told: '{"1":25,"2":100}', reminded: 20}), {now: at("2027-01-05T15:10Z"), next, news}).out.length, 0);
  assert.ok(!due(sub({gw: 19}), {now: at("2027-01-05T17:30Z"), next, news}).out[0].body.includes("Hill"));                                 // an old plan is not repeated
  assert.equal(due(sub({gw: null, ids: null, note: null, told: null}), {now: at("2027-01-05T17:30Z"), next, news}).out[0].title, "GW20 deadline in 30 minutes");
});
test("the timer sends alerts a phone can read, once, and forgets phones that said stop", async () => {
  const {w, env, ask} = await service(), d = await device(), gone = await device(), real = globalThis.fetch, got = [], soon = new Date(Date.now() + 2 * 36e5).toISOString(); let status = 201, fpl = 503;
  await ask("sync", {since: 0, create: true, watches: [{team: "site", gw: 19, entry: 5, ids: [1], note: "old"}]}); await ask("alerts", d.sub);
  globalThis.fetch = async (u, o) => { u = String(u); if (u.endsWith("alerts.json")) return Response.json({deadlines: [[20, soon]], news: {7: ["Saka", 0, "Knee injury"]}});
    if (u.includes("/picks/")) return fpl === 200 ? Response.json({picks: [{element: 7}], active_chip: null}) : new Response("closed", {status: fpl}); got.push([u, o]); return new Response(null, {status: u === gone.sub.endpoint ? 410 : status}); };
  const run = () => w.scheduled({}, env);
  try {
    status = 500; await assert.rejects(run(), /500/); assert.match(await (await w.fetch(new Request("https://x.dev/"), env)).text(), /Database: OK\n3. Timer: runs, but/); got.length = 0; status = 201;
    await run(); assert.equal(got.length, 1); const [u, o] = got[0]; assert.equal(u, d.sub.endpoint);      // what failed is tried again
    const n = await unseal(d, o.body); assert.equal(n.title, "GW20 deadline in 2 hours"); assert.equal(n.navigate, SITE + "/fpl-planner/#team"); assert.ok(!n.body.includes("old"));
    const [, t, k] = o.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/), [h, c, s] = t.split("."), pub = await crypto.subtle.importKey("raw", Buffer.from(k, "base64url"), {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
    assert.ok(await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, pub, Buffer.from(s, "base64url"), Buffer.from(h + "." + c))); assert.equal(JSON.parse(Buffer.from(c, "base64url")).aud, "https://web.push.apple.com");
    await run(); assert.equal(got.length, 1);
    fpl = 200; await run(); assert.deepEqual({...(await env.DB.prepare("SELECT gw, ids FROM watches").first())}, {gw: 20, ids: "[7]"}); assert.equal(got.length, 1);      // the squad after the deadline
    await ask("alerts", gone.sub); await run(); assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM subs").first("n"), 1);
    assert.match(await (await w.fetch(new Request("https://x.dev/"), env)).text(), /Timer: OK/);
  } finally { globalThis.fetch = real; }
});

test("the planner's owner hears when updates stop or a change is on hold, friends don't", async () => {
  const {trouble, due} = await load(), held = {commit: "abc", title: "New colours", why: "a test failed"}, now = at("2027-01-04T12:00Z"), zone = "Europe/Helsinki", ask = x => trouble(zone, {now, next, updated: "2027-01-04T11:42:00Z", ...x});
  assert.deepEqual(ask({}), []); assert.deepEqual(ask({updated: undefined}), []); assert.deepEqual(ask({updated: "2027-01-04T09:00:00Z"}), []);      // 3 hours is still fine the day before
  let r = ask({updated: "2027-01-04T08:42:00Z"}); assert.equal(r[0].title, "The planner has stopped updating"); assert.match(r[0].body, /^The last update was Mon 10:42, .+ GW20 deadline Tue 20:00\./);
  assert.equal(ask({now: at("2027-01-05T12:00Z"), updated: "2027-01-05T09:20:00Z"}).length, 1);                                  // sooner on a deadline day
  assert.deepEqual(ask({now: at("2027-01-04T01:00Z"), updated: "2027-01-03T20:00:00Z", held}), []);                              // not at night
  r = ask({held}); assert.deepEqual(r.map(m => m.what), ["held abc"]); assert.match(r[0].body, /“New colours” isn't online, because a test failed\./);
  assert.match(due(sub({injuries: 0}), {now: at("2027-01-05T15:00Z"), next, news: {}, updated: "2027-01-05T08:41:00Z"}).out[0].body, /The planner last updated Tue 10:41/);

  const {w, env, ask: call} = await service(), mine = await device(), own = await device(), friend = await device(), real = globalThis.fetch, got = [], H = 36e5, soon = new Date(Date.now() + 2 * H).toISOString(); let file = {updated: new Date(Date.now() - 4 * H).toISOString(), owner: 77, code: {commit: "a", held}};
  await call("sync", {since: 0, create: true}); await call("alerts", {...mine.sub, hours: 0}); await call("alerts", {...own.sub, hours: 0, team: "e77"}); await call("alerts", {...friend.sub, hours: 0, team: "e5"});
  globalThis.fetch = async u => { u = String(u); if (u.endsWith("alerts.json")) return file ? Response.json({deadlines: [[20, soon]], news: {}, ...file}) : new Response("gone", {status: 404}); got.push(u); return new Response(null, {status: 201}); };
  const run = () => w.scheduled({}, env), count = d => got.filter(u => u === d.sub.endpoint).length, page = async () => (await w.fetch(new Request("https://x.dev/"), env)).text();
  try {
    await run(); assert.deepEqual([mine, own, friend].map(count), [2, 2, 0]); await run(); assert.equal(got.length, 4); assert.match(await page(), /4\. Planner: STOPPED UPDATING/);      // once each
    file = {...file, updated: new Date().toISOString()}; await run(); assert.equal(got.length, 4); assert.match(await page(), /4\. Planner: OK, last updated 0 minutes ago/);
    file = {updated: new Date(Date.now() - 3 * H).toISOString(), owner: 77}; await run(); assert.equal(got.length, 6);                // it stopped again
    await env.DB.prepare("DELETE FROM warned").run(); file = null; await assert.rejects(run(), /answered 404/); assert.equal(got.length, 8);      // the whole site is gone
    await call("alerts", {...friend.sub, team: "e5"}); await assert.rejects(run(), /answered 404/); assert.equal(count(friend), 1);                    // reminders still come
  } finally { globalThis.fetch = real; }
});
