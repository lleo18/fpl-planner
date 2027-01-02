// Keeps plans the same on all your devices, and sends phone alerts. Runs on Cloudflare Workers.
// Needs a D1 database bound as DB and a Cron Trigger every 10 minutes. It makes its own tables and alert keys.
// Every set of devices has a long random key that only those devices know. Here only a fingerprint of it is kept,
// so neither an FPL team ID nor a look at the database opens anyone's plan. Open the address in a browser to check it.
const SITE = "https://lleo18.github.io/fpl-planner/", FPL = "https://fantasy.premierleague.com/api/";
const SITES = [/^https:\/\/lleo18\.github\.io$/, /^http:\/\/localhost(:\d+)?$/];
const PUSH = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];      // the only places alerts are sent to
const PIECE = /^(mins|keep|t:(site|e\d{1,9}|m\d{1,15}))$/, TEAM = /^(site|e\d{1,9}|m\d{1,15})$/;
const HOUR = 36e5, CODE_LIFE = HOUR / 4, LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const MOST = 5;       // alerts per run, because the free plan gives each run little computing time. The rest go out in the next one.
const TABLES = [
  "CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS pieces (space TEXT, name TEXT, rev INTEGER, at INTEGER, body TEXT, PRIMARY KEY (space, name))",
  "CREATE TABLE IF NOT EXISTS watches (space TEXT, team TEXT, gw INTEGER, entry INTEGER, ids TEXT, note TEXT, PRIMARY KEY (space, team))",
  "CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, space TEXT, team TEXT, p256dh TEXT, auth TEXT, hours INTEGER, injuries INTEGER, zone TEXT, told TEXT, reminded INTEGER)",
  "CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, key TEXT, team TEXT, until INTEGER)",
  "CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE IF NOT EXISTS warned (endpoint TEXT, what TEXT, at INTEGER, PRIMARY KEY (endpoint, what))",
];
let ready = null;
const tables = env => ready ??= env.DB.batch(TABLES.map(t => env.DB.prepare(t))).catch(e => { ready = null; throw e; });

/* ---------- small tools ---------- */
const bytes = s => new TextEncoder().encode(s), join = (...l) => { const out = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of l) { out.set(x, i); i += x.length; } return out; };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const fingerprint = async key => b64(await crypto.subtle.digest("SHA-256", bytes(key)));
const whole = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
class Refuse extends Error { constructor(status, why) { super(why); this.status = status; } }
const need = (ok, why = "bad request", status = 400) => { if (!ok) throw new Refuse(status, why); };

/* ---------- alerts: encryption (RFC 8291) and the sender's signature (RFC 8292) ---------- */
const EC = {name: "ECDSA", namedCurve: "P-256"}, DH = {name: "ECDH", namedCurve: "P-256"};
async function keys(env) {
  const read = () => env.DB.prepare("SELECT value FROM settings WHERE name = 'keys'").first("value");
  let text = await read();
  if (!text) {      // first use: make the pair that proves alerts come from here
    const pair = await crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
    const made = {open: b64(await crypto.subtle.exportKey("raw", pair.publicKey)), secret: await crypto.subtle.exportKey("jwk", pair.privateKey)};
    await env.DB.prepare("INSERT OR IGNORE INTO settings VALUES ('keys', ?)").bind(JSON.stringify(made)).run();
    text = await read();
  }
  return JSON.parse(text);
}
async function signature(env, origin) {
  const k = await keys(env), part = x => b64(bytes(JSON.stringify(x)));
  const text = part({typ: "JWT", alg: "ES256"}) + "." + part({aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE});
  const key = await crypto.subtle.importKey("jwk", k.secret, EC, false, ["sign"]);
  return `vapid t=${text}.${b64(await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, bytes(text)))}, k=${k.open}`;
}
async function derive(salt, secret, info, size) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({name: "HKDF", hash: "SHA-256", salt, info}, key, size * 8));
}
async function seal(text, sub) {
  const theirs = unb64(sub.p256dh), pair = await crypto.subtle.generateKey(DH, true, ["deriveBits"]), ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, DH, false, [])}, pair.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16)), ikm = await derive(unb64(sub.auth), shared, join(bytes("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", await derive(salt, ikm, bytes("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const body = await crypto.subtle.encrypt({name: "AES-GCM", iv: await derive(salt, ikm, bytes("Content-Encoding: nonce\0"), 12)}, key, join(bytes(text), new Uint8Array([2])));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body));
}
/* The message follows Apple's "declarative" form, which iPhones can show by themselves. Everywhere else web/sw.js shows it. */
async function send(env, sub, {title, body, page, life = 12 * 3600}, signed = {}) {
  const origin = new URL(sub.endpoint).origin;
  const reply = await fetch(sub.endpoint, {method: "POST", body: await seal(JSON.stringify({web_push: 8030, notification: {title, body, navigate: SITE + page}}), sub),
    headers: {"Authorization": await (signed[origin] ??= signature(env, origin)), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": String(life), "Urgency": "high"}});
  if (reply.status === 404 || reply.status === 410) await env.DB.prepare("DELETE FROM subs WHERE endpoint = ?").bind(sub.endpoint).run();      // alerts were turned off on that device
  return reply.status;
}

/* ---------- what the planner asks for ---------- */
const asks = {
  /* Send what you changed and get what changed elsewhere. For each piece the newest edit wins. Edits carry their age, so a wrong clock doesn't matter. */
  async sync(env, space, {since, create, pieces = [], watches = []}) {
    need(whole(since, 0, 1e12) && Array.isArray(pieces) && pieces.length <= 40 && Array.isArray(watches) && watches.length <= 20);
    const now = Date.now(), db = env.DB, run = [];
    if (create) await db.prepare("INSERT OR IGNORE INTO spaces VALUES (?, 0, ?)").bind(space, now).run();
    need(await db.prepare("SELECT 1 FROM spaces WHERE id = ?").bind(space).first(), "unknown key", 404);
    run.push(db.prepare("UPDATE spaces SET seen = ?1 WHERE id = ?2 AND seen < ?1 - 864e5").bind(now, space));
    if (pieces.length) run.push(db.prepare("UPDATE spaces SET rev = rev + 1 WHERE id = ?").bind(space));
    for (const p of pieces) {
      need(PIECE.test(p?.name) && p.age >= 0 && p.age < 1e12); const body = p.body === null ? null : JSON.stringify(p.body); need(body !== undefined && (body?.length ?? 0) < 5e4);
      run.push(db.prepare("INSERT INTO pieces SELECT ?1, ?2, rev, ?3, ?4 FROM spaces WHERE id = ?1 ON CONFLICT (space, name) DO UPDATE SET rev = excluded.rev, at = excluded.at, body = excluded.body WHERE excluded.at >= pieces.at").bind(space, p.name, Math.round(now - p.age), body));
      if (body === null) run.push(db.prepare("DELETE FROM watches WHERE space = ? AND team = ?").bind(space, p.name.slice(2)));
    }
    for (const w of watches) {
      need(TEAM.test(w?.team) && whole(w.gw, 1, 38) && (w.entry === null || whole(w.entry, 1, 1e9)) && Array.isArray(w.ids) && w.ids.length <= 20 && w.ids.every(i => whole(i, 1, 1e5)) && typeof w.note === "string");
      run.push(db.prepare("INSERT OR REPLACE INTO watches VALUES (?, ?, ?, ?, ?, ?)").bind(space, w.team, w.gw, w.entry, JSON.stringify(w.ids), w.note.slice(0, 300)));
    }
    run.push(db.prepare("SELECT name, body FROM pieces WHERE space = ? AND rev > ?").bind(space, since), db.prepare("SELECT rev FROM spaces WHERE id = ?").bind(space));
    const done = await db.batch(run);      // all of it or none of it
    return {rev: done.at(-1).results[0]?.rev ?? 0, pieces: done.at(-2).results.map(p => ({name: p.name, body: p.body === null ? null : JSON.parse(p.body)}))};
  },

  /* a short code for connecting another device: works once, for 15 minutes */
  async code(env, space, {team}, key) {
    need(team === null || TEAM.test(team)); need(await env.DB.prepare("SELECT 1 FROM spaces WHERE id = ?").bind(space).first(), "unknown key", 404);
    const code = [...crypto.getRandomValues(new Uint32Array(8))].map(n => LETTERS[n % LETTERS.length]).join("");
    await env.DB.batch([env.DB.prepare("DELETE FROM codes WHERE key = ? OR until < ?").bind(key, Date.now()), env.DB.prepare("INSERT INTO codes VALUES (?, ?, ?, ?)").bind(code, key, team, Date.now() + CODE_LIFE)]);
    return {code};
  },

  /* turn alerts on for a device, or change them. hours: how long before the deadline, 0 = no reminder */
  async alerts(env, space, {endpoint, off, p256dh, auth, team, hours, injuries, zone}) {
    need(typeof endpoint === "string" && endpoint.length < 1000);
    if (off) { await env.DB.prepare("DELETE FROM subs WHERE endpoint = ? AND space = ?").bind(endpoint, space).run(); return {}; }
    let url; try { url = new URL(endpoint); } catch { need(false); }
    need(url.protocol === "https:" && !url.port && PUSH.some(p => p.test(url.hostname)), "unknown alert service");
    need(/^[\w-]{87}$/.test(p256dh) && /^[\w-]{22}$/.test(auth) && TEAM.test(team) && whole(hours, 0, 48) && typeof injuries === "boolean");
    try { new Intl.DateTimeFormat("en-GB", {timeZone: zone}); need(typeof zone === "string"); } catch { zone = "Europe/London"; }
    need(await env.DB.prepare("SELECT 1 FROM spaces WHERE id = ?").bind(space).first(), "unknown key", 404);
    need(await env.DB.prepare("SELECT COUNT(*) AS n FROM subs WHERE space = ? AND endpoint <> ?").bind(space, endpoint).first("n") < 10, "too many devices");
    await env.DB.prepare(`INSERT INTO subs VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL) ON CONFLICT (endpoint) DO UPDATE SET space = excluded.space, p256dh = excluded.p256dh, auth = excluded.auth, hours = excluded.hours,
      injuries = excluded.injuries, zone = excluded.zone, told = CASE WHEN team = excluded.team AND injuries = excluded.injuries THEN told END, team = excluded.team`).bind(endpoint, space, team, p256dh, auth, hours, +injuries, zone).run();
    return {};
  },

  async test(env, space, {endpoint}) {
    const sub = await env.DB.prepare("SELECT * FROM subs WHERE endpoint = ? AND space = ?").bind(String(endpoint), space).first(); need(sub, "alerts are off", 404);
    const status = await send(env, sub, {title: "Alerts work", body: "You'll get your FPL reminders and injury news here.", page: "#team", life: 300});
    need(status < 300, "the alert service answered " + status, 502); return {};
  },

  async forget(env, space, _, key) {
    await env.DB.batch([...["pieces", "watches", "subs"].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE space = ?`).bind(space)), env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(space), env.DB.prepare("DELETE FROM codes WHERE key = ?").bind(key)]);
    return {};
  },
};
/* these two need no key */
const open = {
  key: async env => ({key: (await keys(env)).open}),
  async join(env, {code}) {
    const row = await env.DB.prepare("DELETE FROM codes WHERE code = ? AND until > ? RETURNING key, team").bind(String(code).toUpperCase().replace(/[^0-9A-Z]/g, ""), Date.now()).first();
    need(row, "wrong or old code", 404); return row;
  },
};

/* ---------- the timer ---------- */
const clock = (t, zone) => new Date(t).toLocaleString("en-GB", {timeZone: zone, hourCycle: "h23", weekday: "short", hour: "2-digit", minute: "2-digit"});
const night = (now, at, zone) => { const hour = +new Date(now).toLocaleString("en-GB", {timeZone: zone, hourCycle: "h23", hour: "2-digit"}); return (hour < 8 || hour >= 23) && now < at - 3 * HOUR; };
/* The planner updates every hour and one missed update is nothing to worry about. Near a deadline the warning comes sooner. */
const late = (now, at, updated) => !!updated && now - Date.parse(updated) > (at - now < 12 * HOUR ? 2.5 : 3.2) * HOUR;
/* What is wrong with the planner itself, for its owner. what: a name for the problem, so that each is told once */
export function trouble(zone, {now, next, updated, held}) {
  const at = Date.parse(next[1]), out = []; if (night(now, at, zone)) return out;
  if (late(now, at, updated)) out.push({what: "late " + updated, title: "The planner has stopped updating", page: "#week",
    body: `The last update was ${clock(updated, zone)}, so predictions and injuries may be old. GW${next[0]} deadline ${clock(at, zone)}. Ask Claude to check the hourly updates.`});
  if (held) out.push({what: "held " + held.commit, title: "A change to the planner is on hold", page: "#week",
    body: `“${held.title}” isn't online, because ${held.why}. The earlier version is online and keeps updating. Ask Claude to fix the change.`});
  return out;
}
/* What to tell one device now. news: {FPL number: [name, chance to play in %, news]} for players with a flag */
export function due(sub, {now, next, news, updated}) {
  const [gw, time] = next, at = Date.parse(time), out = [], save = {}, when = clock(at, sub.zone);
  const ids = JSON.parse(sub.ids || "[]"), chance = i => news[i]?.[1] ?? 100;
  if (sub.hours && sub.reminded !== gw && now >= at - sub.hours * HOUR) {
    const left = (at - now) / HOUR, n = Math.round(left), flags = news ? ids.filter(i => chance(i) < 100).map(i => `${news[i][0]} ${chance(i)}%`) : [];
    out.push({title: `GW${gw} deadline ${left < .9 ? `in ${Math.max(1, Math.round(left * 60))} minutes` : `in ${n} ${n === 1 ? "hour" : "hours"}`}`, page: "#team", life: Math.max(60, Math.round((at - now) / 1000)),
      body: [`${when}.`, sub.gw === gw && sub.note, flags.length && `Chance to play: ${flags.join(", ")}.`, late(now, at, updated) && `The planner last updated ${clock(updated, sub.zone)}, so check the latest injuries in FPL.`].filter(Boolean).join(" ")});
    save.reminded = gw;
  }
  if (sub.injuries && news && ids.length && !night(now, at, sub.zone)) {
    const old = JSON.parse(sub.told || "{}"), told = Object.fromEntries(ids.map(i => [i, chance(i)])), worse = ids.filter(i => i in old && told[i] < old[i]);      // a player seen for the first time is no news
    const say = i => told[i] ? `${told[i]}% chance to play` : "out", text = JSON.stringify(told);
    if (worse.length === 1) { const i = worse[0]; out.push({title: `${news[i][0]}: ${say(i)}`, body: `${news[i][2]}. GW${gw} deadline ${when}.`, page: "#team"}); }
    if (worse.length > 1) out.push({title: `News on ${worse.length} of your players`, body: `${worse.map(i => `${news[i][0]}: ${say(i)}`).join(". ")}. GW${gw} deadline ${when}.`, page: "#team"});
    if (text !== sub.told) save.told = text;
  }
  return {out, save};
}
/* after a deadline, take the new squad from FPL for those who haven't opened the planner since */
async function newSquads(env, gw) {
  const {results} = await env.DB.prepare("SELECT DISTINCT w.space, w.team, w.entry FROM watches w JOIN subs s ON s.space = w.space AND s.team = w.team WHERE w.gw < ? AND w.entry IS NOT NULL ORDER BY random() LIMIT 5").bind(gw).all();
  for (const w of results) {
    const reply = await fetch(`${FPL}entry/${w.entry}/event/${gw - 1}/picks/`, {headers: {"User-Agent": "Mozilla/5.0 (fpl-tool)"}}), d = reply.ok ? await reply.json().catch(() => null) : null;
    if (!d?.picks) continue;      // FPL is still updating
    const ids = d.active_chip === "freehit" ? null : JSON.stringify(d.picks.map(p => p.element));      // a free hit squad goes back
    await env.DB.prepare("UPDATE watches SET gw = ?1, note = '', ids = COALESCE(?2, ids) WHERE space = ?3 AND team = ?4 AND gw < ?1").bind(gw, ids, w.space, w.team).run();
  }
}
/* The planner's own file. When it can't be read, the deadlines and the time of the last update are remembered from last time. */
async function planner(env) {
  const seen = await env.DB.prepare("SELECT value FROM settings WHERE name = 'seen'").first("value");
  try {
    const reply = await fetch(SITE + "alerts.json"); if (!reply.ok) throw Error("it answered " + reply.status);
    const {deadlines, news, updated = null, owner = null, code} = await reply.json(), text = JSON.stringify({deadlines, updated, owner});
    if (text !== seen) await env.DB.prepare("INSERT OR REPLACE INTO settings VALUES ('seen', ?)").bind(text).run();
    return {deadlines, news, updated, owner, held: code?.held};
  } catch (e) {
    const down = "The planner's alerts.json can't be read: " + e.message; if (!seen) throw Error(down);
    return {...JSON.parse(seen), news: null, down};
  }
}
async function timer(env) {
  const p = await planner(env), now = Date.now(), next = p.deadlines.find(d => Date.parse(d[1]) > now); if (!next) return;      // between seasons
  const facts = {now, next, news: p.news, updated: p.updated, held: p.held};
  await newSquads(env, next[0]);
  const warned = new Set((await env.DB.prepare("SELECT endpoint, what FROM warned").all()).results.map(r => r.endpoint + " " + r.what));
  const {results} = await env.DB.prepare("SELECT s.*, w.gw, w.ids, w.note, w.entry FROM subs s LEFT JOIN watches w ON w.space = s.space AND w.team = s.team ORDER BY random()").all();
  const signed = {}, failed = []; let sent = 0;
  for (const sub of results) {
    const {out, save} = due(sub, facts); if (sent + out.length > MOST) continue;
    let ok = true;
    for (const m of out) { sent++; const status = await send(env, sub, m, signed).catch(e => e.message); if (!(status < 300)) { ok = false; if (status !== 404 && status !== 410) failed.push(status); } }
    if (ok && Object.keys(save).length) await env.DB.prepare("UPDATE subs SET told = ?, reminded = ? WHERE endpoint = ?").bind(save.told ?? sub.told, save.reminded ?? sub.reminded, sub.endpoint).run();
    if (!ok || !(sub.team === "site" || p.owner && (sub.team === "e" + p.owner || sub.entry === p.owner))) continue;      // friends can't fix the planner
    for (const m of trouble(sub.zone, facts)) {
      if (sent >= MOST || warned.has(sub.endpoint + " " + m.what)) continue;
      sent++; const status = await send(env, sub, m, signed).catch(e => e.message);
      if (status < 300) await env.DB.prepare("INSERT OR IGNORE INTO warned VALUES (?, ?, ?)").bind(sub.endpoint, m.what, now).run(); else if (status !== 404 && status !== 410) failed.push(status);
    }
  }
  if (failed.length) throw Error("An alert service answered " + failed.join(", "));
  if (p.down) throw Error(p.down);
}

/* ---------- opened in a browser: is everything set up? ---------- */
async function check(env) {
  const say = t => new Response(t, {headers: {"Content-Type": "text/plain; charset=utf-8"}});
  if (!env.DB) return say("1. Code: OK\n2. Database: NOT CONNECTED. Add a D1 binding with the variable name DB.\n3. Timer: fix the database first.");
  try { await tables(env); } catch (e) { return say("1. Code: OK\n2. Database: connected, but it didn't answer: " + e.message); }
  const r = JSON.parse(await env.DB.prepare("SELECT value FROM settings WHERE name = 'ran'").first("value") || "null"), ago = r && Math.round((Date.now() - r.at) / 6e4);
  const seen = JSON.parse(await env.DB.prepare("SELECT value FROM settings WHERE name = 'seen'").first("value") || "null"), old = seen?.updated && Math.round((Date.now() - Date.parse(seen.updated)) / 6e4);
  return say(`1. Code: OK\n2. Database: OK\n3. Timer: ${!r ? "hasn't run yet. If you just added it, open this page again in 15 minutes." : ago > 30 ? `STOPPED. It last ran ${ago} minutes ago.` : r.error ? `runs, but the last run had a problem: ${r.error}` : "OK"}\n4. Planner: ${old == null ? "no update seen yet." : `${old > 192 ? "STOPPED UPDATING. Last" : "OK, last"} updated ${old} minutes ago.`}`);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "", path = new URL(request.url).pathname.slice(1);
    if (request.method === "GET" && !path) return check(env);
    if (!SITES.some(site => site.test(origin))) return new Response("Only for the FPL planner", {status: 403});
    const headers = {"Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "POST", "Access-Control-Max-Age": "86400", "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"};
    if (request.method === "OPTIONS") return new Response(null, {headers});
    const answer = (x, status = 200) => new Response(JSON.stringify(x), {status, headers});
    try {
      need(request.method === "POST" && (Object.hasOwn(asks, path) || Object.hasOwn(open, path)), "not found", 404);
      const text = await request.text(); need(text.length < 3e5, "too big", 413);
      let body; try { body = JSON.parse(text || "{}"); } catch {} need(body && typeof body === "object");
      await tables(env);
      if (Object.hasOwn(open, path)) return answer(await open[path](env, body));
      const key = (request.headers.get("Authorization") || "").replace(/^Bearer /, ""); need(/^[\w-]{43}$/.test(key), "no key", 401);
      return answer(await asks[path](env, await fingerprint(key), body, key));
    } catch (e) {
      if (!(e instanceof Refuse)) console.error(e);
      return answer({error: e instanceof Refuse ? e.message : "something went wrong"}, e.status || 500);
    }
  },
  async scheduled(event, env) {
    await tables(env); let error = null;
    try { await timer(env); } catch (e) { error = e.message; }
    const now = Date.now(), old = now - 400 * 24 * HOUR, gone = "(SELECT id FROM spaces WHERE seen < ?)";
    const clean = new Date(now).getUTCHours() === 4 && new Date(now).getUTCMinutes() < 10;      // once a day: forget devices not seen for over a year
    await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO settings VALUES ('ran', ?)").bind(JSON.stringify({at: now, error})),
      ...(clean ? [...["pieces", "watches", "subs"].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE space IN ${gone}`).bind(old)), env.DB.prepare("DELETE FROM spaces WHERE seen < ?").bind(old), env.DB.prepare("DELETE FROM codes WHERE until < ?").bind(now), env.DB.prepare("DELETE FROM warned WHERE at < ?").bind(now - 60 * 24 * HOUR)] : [])]);
    if (error) throw Error(error);
  },
};
