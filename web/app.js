"use strict";
{
/* ---------- data ---------- */
const D = window.FPL, $ = s => document.querySelector(s), main = $("#main"), dlg = $("#dlg");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const P = new Map(D.players.map(p => [p.id, p])), POS = ["GKP", "DEF", "MID", "FWD"];
const POSN = {GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward"};
const NEED = {GKP: 2, DEF: 5, MID: 5, FWD: 3}, MIN = {GKP: 1, DEF: 3, MID: 2, FWD: 1};
for (const p of D.players) {
  p.x = {}; for (const g of p.g) (p.x[g[0]] ??= []).push(g);
  p.key = (p.n + " " + p.f + " " + p.t + " " + D.teams[p.t]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
const pts = (p, gw) => (p.x[gw] || []).reduce((a, g) => a + g[3], 0);
const sum = (p, gws) => gws.reduce((a, g) => a + pts(p, g), 0);
/* chance of a 10+ score in at least one of these gameweeks, and average chance of a blank */
const HAUL = 5 + D.parts.length, BLANK = HAUL + 1, pct = x => Math.round(x * 100) + "%";
const haul = (p, gws) => 1 - gws.reduce((a, g) => a * (p.x[g] || []).reduce((b, x) => b * (1 - x[HAUL]), 1), 1);
const blank = (p, gws) => { const v = gws.flatMap(g => p.x[g] || []).map(x => x[BLANK]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 1; };
for (const p of D.players) p.luck = p.p === "MID" || p.p === "FWD" ? p.last.reduce((a, x) => a + x[6] - x[5], 0) : 0;
const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const f1 = x => (Math.round(x * 10) / 10).toFixed(1), money = x => "£" + f1(x) + "m";

/* club shirt colours: body, sleeves, stripes */
const KIT = {ARS:["#d8141c","#fff"],AVL:["#6d1a36","#9cc7ea"],BHA:["#1259b5","#fff","#fff"],BOU:["#c8102e","#111","#111"],BRE:["#d8141c","#fff","#fff"],CHE:["#1b3fae","#1b3fae"],COV:["#79c3ec","#fff"],CRY:["#1d4ba0","#c4122e","#c4122e"],EVE:["#1c4597","#fff"],FUL:["#fff","#111"],HUL:["#f29100","#111","#111"],IPS:["#1f4fa8","#fff"],LEE:["#fff","#f2c500"],LIV:["#b30d20","#b30d20"],MCI:["#8cc3e8","#fff"],MUN:["#cc1522","#111"],NEW:["#fff","#111","#111"],NFO:["#d3121b","#fff"],SUN:["#d8141c","#d8141c","#fff"],TOT:["#fff","#14224a"]};
const shirt = p => { let [a, b, s] = KIT[p.t] || ["#888", "#555"]; if (p.p === "GKP") [a, b, s] = ["#f1d02c", "#28302c"];
  return `<svg viewBox="0 0 46 44" aria-hidden="true"><path d="M15 3 3 9 1 21l8 2 1-4v23h26V19l1 4 8-2L43 9 31 3q-8 6-16 0Z" fill="${b}"/><path d="M14 4v38h18V4q-9 5-18 0Z" fill="${a}"/>${s ? `<path d="M17 6h3v36h-3zM26 6h3v36h-3z" fill="${s}"/>` : ""}<path d="M15 3 3 9 1 21l8 2 1-4v23h26V19l1 4 8-2L43 9 31 3q-8 6-16 0Z" fill="none" stroke="#0004"/></svg>`; };

/* ---------- saved state ---------- */
const KEY = "fpl-planner-1", load = () => { try { return JSON.parse(localStorage[KEY]) || {}; } catch { return {}; } };
const stampOf = t => t.gw + t.squad.map(p => p.player).join();
const store = load(); store.teams ??= {};
if (store.stamp !== undefined) { store.teams.site = {draft: store.draft, stamp: store.stamp}; store.active = "site"; delete store.draft; delete store.stamp; }
const save = () => { try { store.ui = ui; if (T) Object.assign(store.teams[store.active], {draft, stamp}); localStorage[KEY] = JSON.stringify(store); } catch {} };
let T = null, stamp = "", draft = null, orig = [], sell = new Map(), paid = new Map();
const fresh = () => ({w: FPLPlan.key(T.chip) && T.gw === G[0] ? {[G[0]]: {moves: [], chip: FPLPlan.key(T.chip)}} : {}});
const G = D.gws;
const ui = Object.assign({from: G[0], weeks: 5, pos: "ALL", q: "", max: 16, sort: "pts", afford: false, lpos: "ALL", lq: "", lsort: "pts", lmax: 16, lown: 100, a: G[0], b: G[Math.min(3, G.length - 1)], hor: 3, moves: 1, own: 100, dmax: 20, keep: [], cmp: [], fx: "xg", tmine: false}, store.ui);
if (!G.includes(ui.from)) ui.from = G[0];
if (!G.includes(ui.a) || !G.includes(ui.b)) { ui.a = G[0]; ui.b = G[Math.min(3, G.length - 1)]; }
ui.cmp = ui.cmp.filter(i => P.has(i)); ui.keep = ui.keep.filter(i => P.has(i));
/* minutes you corrected yourself: {player: {gameweek: minutes per match}}. Dropped once the gameweek has begun */
store.mins ??= {};
for (const i of Object.keys(store.mins)) { for (const g of Object.keys(store.mins[i])) if (!G.includes(+g)) delete store.mins[i][g]; if (!Object.keys(store.mins[i]).length) delete store.mins[i]; else if (P.has(+i)) FPLMinutes.apply(P.get(+i), store.mins[i]); }
const corrected = () => Object.keys(store.mins).map(Number).filter(i => P.get(i)?.fixed);
function setMins(i, fix) { const p = P.get(i); if (Object.keys(fix).length) store.mins[i] = fix; else delete store.mins[i]; FPLMinutes.apply(p, fix); minsChanged(); Sync.touch("mins"); save(); render(); info(i, true); }
/* plans and line-ups worked out with the old minutes no longer hold */
function minsChanged() { solving?.terminate(); solving = null; solveNote = chipNote = ""; best4.clear(); sync(); }
let sel = null, swapping = false, shown = 40, undo = [];
/* A team's latest squad from FPL. The page's own team can be fetched here too, when FPL shows it before the next refresh. */
const base = k => { const t = store.teams[k] || {}; return k !== "site" ? t.team : D.team && t.newer?.gw > D.team.gw ? t.newer : D.team; };
const late = () => !!store.active && !!entryOf(store.active) && base(store.active)?.gw < G[0];
/* Switch to one of the saved teams. "site" is the one that comes with the page. Your own corrections (fix) last until
   FPL shows a newer squad. A team added by hand moves on to the next gameweek by itself. */
function use(k) {
  const t = store.teams[k] ??= {};
  if (k !== "site" && t.team && !t.entry && t.team.gw < G[0]) {
    t.team.free_transfers = Math.min(5, t.team.free_transfers + G[0] - t.team.gw); t.team.gw = G[0]; t.team.chip = null; t.stamp = stampOf(t.team); }
  const live = base(k); if (!live) { T = draft = null; store.active = null; return; }
  T = t.fix && t.fixOf === stampOf(live) ? t.fix : live; store.active = k; stamp = stampOf(T);
  for (const p of T.squad) if (!P.has(p.player)) P.set(p.player, unknown(p.player, p.pos, p.sell));
  orig = T.squad.map(p => p.player); paid = new Map(T.squad.map(p => [p.player, p.paid]));
  sell = new Map(T.squad.map(p => [p.player, p.paid != null && P.get(p.player).e ? FPLTeam.sellPrice(p.paid, P.get(p.player).c) : p.sell]));      // follows price changes since the squad was fetched
  draft = bring(t.draft, t.stamp === stamp); undo = []; lost = []; sel = null; swapping = false; L = null; solving?.terminate(); solving = null; solveNote = ""; sync(); save();
}
/* Your saved plan. When FPL shows a newer squad, the gameweeks still to come stay planned. */
function bring(old, same) {
  const d = fresh();
  if (old?.ids && same) { const spare = old.ids.filter(i => !orig.includes(i)), moves = orig.filter(i => !old.ids.includes(i)).map(o => [o, spare.splice(Math.max(0, spare.findIndex(n => P.get(n)?.p === P.get(o).p)), 1)[0]]);      // from before weeks were planned separately
    d.w[G[0]] = {...d.w[G[0]], moves, line: old.ids, cap: old.cap, vice: old.vice}; }
  if (old?.w) { for (const g of G) if (old.w[g]) d.w[g] = {...old.w[g], ...(!same && d.w[g]?.chip ? {chip: d.w[g].chip} : {})}; for (const g of G) if (d.w[g]?.chip && !chipsFor(g, d.w).includes(d.w[g].chip)) d.w[g].chip = null; }
  return d;
}
const chipsFor = (gw, w = draft.w) => FPLPlan.chipsLeft(gw, T.played, w);
/* squad, money and free transfers in every gameweek, from your real squad and the plan */
const env = {pos: i => P.get(i)?.p, price: i => P.get(i).c, line: (ids, gw) => lineup(ids, gw)}, ptsOf = (i, gw) => P.has(i) ? pts(P.get(i), gw) : 0;
const real = () => ({ids: orig, cap: T.squad.find(p => p.captain)?.player, vice: T.squad.find(p => p.vice)?.player, bank: T.bank, free: T.free_transfers, sell});
let sims = {}, lost = [];
function sync() { sims = T ? FPLPlan.run(real(), draft.w, G, env) : {}; const l = T ? FPLPlan.prune(draft.w, sims) : []; if (l.length) lost = l; }
const cur = () => sims[ui.from], first = () => sims[G[0]], score = w => FPLPlan.points(w, ptsOf);
const week = (gw = ui.from) => { const w = draft.w[gw] ??= {moves: []}; w.moves ??= []; return w; };
const setLine = fn => { const c = cur(), w = Object.assign(week(), {line: [...c.ids], cap: c.cap, vice: c.vice}); fn(w); };
const transfer = (gw, out, inn) => { const w = week(gw); w.moves = FPLPlan.add(w.moves, out, inn); };
/* a player FPL has but our data doesn't know yet */
const unknown = (id, pos = "MID", c = 4) => ({id, n: "New player", f: "", t: "?", p: pos, c, o: 0, s: "u", news: "Not in our data yet", tot: 0, st: 0, mins: 0, xg: 0, xa: 0, g: [], vs: [], last: [], x: {}, luck: 0, key: ""});
/* keep the changes you tried as your real squad, for transfers FPL doesn't show yet */
function correct(team) { const t = store.teams[store.active]; if (store.active === "site" || t.entry) { t.fix = team; t.fixOf = stampOf(base(store.active)); } else t.team = team; const w = {...draft?.w}; delete w[G[0]]; t.draft = {w}; use(store.active); touched(); }
const siteName = D.owner || "This site's team", nameOf = k => k === "site" ? siteName : store.teams[k]?.name || "My team";
const entryOf = k => k === "site" ? D.entry : store.teams[k]?.entry;
const worth = p => sell.get(p.id) ?? p.c;
const touched = () => Sync.touch("t:" + store.active);      // you changed this team or its plan yourself
const change = fn => { undo.push(JSON.stringify(draft)); lost = []; fn(); sync(); sel = null; swapping = false; touched(); save(); render(); };

/* ---------- squad logic ---------- */
function bestXI(ids, gw, chip = draft?.w[gw]?.chip) {              // best legal line-up and captain for one gameweek
  const by = {GKP: [], DEF: [], MID: [], FWD: []};
  for (const i of ids) { const p = P.get(i); by[p.p].push([pts(p, gw), i]); }
  let xi = [], rest = [];
  for (const k of POS) { by[k].sort((a, b) => b[0] - a[0]); xi.push(...by[k].slice(0, MIN[k])); if (k !== "GKP") rest.push(...by[k].slice(MIN[k])); }
  xi.push(...rest.sort((a, b) => b[0] - a[0]).slice(0, 4));
  let total = 0, top = [-1]; for (const x of xi) { total += x[0]; if (x[0] > top[0]) top = x; }
  return {xi: xi.map(x => x[1]), cap: top[1], total: total + top[0] * (chip === "3xc" ? 2 : 1) + (chip === "bboost" ? ids.reduce((a, i) => a + pts(P.get(i), gw), 0) - total : 0)};
}
const value = (ids, gws) => gws.reduce((a, g) => a + bestXI(ids, g).total, 0);
/* best eleven first, then the bench with the goalkeeper in front, plus captain and vice */
function lineup(ids, gw) { const by = (x, y) => pts(P.get(y), gw) - pts(P.get(x), gw), b = bestXI(ids, gw), rest = ids.filter(i => !b.xi.includes(i)).sort((x, y) => (P.get(y).p === "GKP") - (P.get(x).p === "GKP") || by(x, y));
  return {ids: [...b.xi, ...rest], cap: b.cap, vice: b.xi.filter(i => i !== b.cap).sort(by)[0]}; }
const legalXI = ids => { const n = {}; ids.slice(0, 11).forEach(i => n[P.get(i).p] = (n[P.get(i).p] || 0) + 1); return n.GKP === 1 && n.DEF >= 3 && n.MID >= 2 && n.FWD >= 1; };
const clubOK = ids => { const n = {}; return ids.every(i => (n[P.get(i).t] = (n[P.get(i).t] || 0) + 1) <= 3); };
/* the gameweeks shown on My team: ui.weeks of them from ui.from, or fewer where the predictions end */
const span = () => G.slice(G.indexOf(ui.from), G.indexOf(ui.from) + ui.weeks);

/* ---------- pieces ---------- */
const heat = x => `background:color-mix(in oklab,var(--heat) ${Math.round(Math.max(0, Math.min(1, (x - 2.2) / 4.4)) ** 1.5 * 84 + 4)}%,var(--card))`;
const cell = (p, gw, mins) => { const g = p.x[gw]; if (!g) return `<span class="cell" title="Gameweek ${gw}: no match">–<small>blank</small></span>`;
  const v = pts(p, gw), m = Math.round(g.reduce((a, x) => a + x[4], 0));
  const own = store.mins[p.id]?.[gw] !== undefined; return `<span class="cell${own ? " own" : ""}" style="${heat(v)}" title="Gameweek ${gw}: ${f1(v)} points, ${m} minutes ${own ? "by your own estimate" : "expected"}">${f1(v)}<small>${g.map(x => esc(x[1]) + ` <span>(${x[2] ? "H" : "A"})</span>`).join("<br>")}</small>${mins ? `<small>${m} min</small>` : ""}</span>`; };
const cells = (p, gws) => `<span class="cells">${gws.map(g => cell(p, g)).join("")}</span>`;
const opts = (list, v) => list.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? " selected" : ""}>${esc(t)}</option>`).join("");
const posBtns = (k) => `<div class="row" role="group" aria-label="Position">${["ALL", ...POS].map(x => `<button data-set="${k}" data-v="${x}" aria-pressed="${ui[k] === x}">${x === "ALL" ? "All" : x}</button>`).join("")}</div>`;
const prices = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 12, 14].map(x => [x, "Up to £" + f1(x) + "m"]).concat([[16, "Any price"]]);
const owns = [[100, "Any ownership"], [20, "Under 20% owned"], [10, "Under 10% owned"], [5, "Under 5% owned"]];
/* the tag is for a differential worth having: one of the five best in his position over the next 4 gameweeks, owned by few */
const BEST = 5, best4 = new Map(), tagged = p => { if (!best4.has(p.p)) best4.set(p.p, new Set(D.players.filter(q => q.p === p.p && q.s !== "u").sort((a, b) => sum(b, G.slice(0, 4)) - sum(a, G.slice(0, 4))).slice(0, BEST).map(q => q.id))); return p.o < ui.dmax && best4.get(p.p).has(p.id); };
const diff = p => trend(p) + (tagged(p) ? `<span class="diff">differential</span> ` : "") + (p.luck >= 1.5 ? `<span class="diff">unlucky lately</span>` : p.luck <= -1.5 ? `<span class="diff">hot finishing</span>` : "");

/* ---------- price changes ---------- */
const price = p => FPLPrices.forecast(p, D.prices), night = d => d.toLocaleString("en-GB", {weekday: "short", hour: "2-digit", minute: "2-digit"});
const trend = p => { const f = price(p); return f ? `<span class="${f.dir > 0 ? "up" : "down"}">${f.at ? `${f.dir > 0 ? "▲ rise" : "▼ fall"} ${night(f.at)}` : `close to a ${f.dir > 0 ? "rise" : "fall"}`}</span> ` : ""; };
const sellMove = (p, dir) => FPLPrices.sellChange(p.c, worth(p), paid.get(p.id), dir, FPLTeam.sellPrice);
/* a warning when waiting would make this transfer too expensive. left: money in the bank after it. later: it is planned for a later gameweek */
function lateLine(out, inn, left, later) {
  const moves = [...out.map(p => [p, 1]), ...inn.map(p => [p, -1])].map(([p, k]) => { const f = price(p); return {p, f, by: f ? k * (orig.includes(p.id) ? sellMove(p, f.dir) ?? 0 : f.dir / 10) : 0}; }), s = FPLPrices.short(left, moves);
  if (!s) return ""; const why = moves.filter(m => m.f?.at && m.by < 0 && m.f.at <= s.at).map(m => `${esc(m.p.n)} is expected to ${m.f.dir > 0 ? "rise" : "fall"}`).join(" and ");
  return `<span class="late">⚠ ${later ? `By then you'd be` : `Do this before ${night(s.at)}. After that you'd be`} ${money(s.by)} short, because ${why}.</span>`;
}
/* the same for one planned gameweek */
const warn = w => w.moves.length && w.bank > -.05 ? lateLine(w.moves.map(m => P.get(m[0])), w.moves.map(m => P.get(m[1])), w.bank, w.gw > G[0]) : "";
/* your own players and the ones you may buy. On My team it shows only when there is something to say. */
function priceBox(targets, always) {
  const c = always ? first() : cur(), ins = G.flatMap(g => sims[g].moves.map(m => m[1])), row = (p, f, text) => `<li><b>${esc(p.n)}</b> ${f.at ? `is expected to ${f.dir > 0 ? "rise" : "fall"} ${night(f.at)}.` : `is close to a ${f.dir > 0 ? "rise" : "fall"}.`} <span class="muted">${text}</span></li>`;
  const order = (a, b) => (a[1].at ? +a[1].at : 9e15) - (b[1].at ? +b[1].at : 9e15), list = ids => [...new Set(ids)].map(i => P.get(i)).filter(Boolean).map(p => [p, price(p)]).filter(x => x[1]).sort(order);
  const own = list(orig).map(([p, f]) => { const s = sellMove(p, f.dir), t = f.dir > 0 ? "goes up" : "drops"; return row(p, f, s === null ? `Your selling price may change too.` : s ? `Your selling price ${f.at ? t : `then ${t}`} by £0.1m.` : "Your selling price stays the same."); });
  const buy = list([...ins, ...targets].filter(i => !orig.includes(i))).slice(0, 8).map(([p, f]) => row(p, f, f.dir > 0 ? `Costs ${money(p.c)} now.` : "Waiting could save £0.1m.")), late = warn(c);
  if (!always && !own.length && !buy.length) return "";
  const paused = !D.prices || D.prices.paused;
  return `<div class="prices"><h3>Price changes</h3>${!D.prices?.nights?.length ? `<p class="muted small">FPL shows no price information right now.</p>` : `${own.length ? `<ul>${own.join("")}</ul>` : always ? `<p>None of your players is close to a change.</p>` : ""}${buy.length ? `<h3 style="margin-top:12px">${always ? "Players you might buy" : "Players you are trying"}</h3><ul>${buy.join("")}</ul>` : ""}${late ? `<p style="margin-top:8px">${late}</p>` : ""}<p class="muted small" style="margin-top:8px">${paused ? "FPL's forecast is paused, so this covers only the next night, from each player's progress so far," : "From FPL's own forecast for the next three nights,"} as of ${fmt(new Date(D.updated))}. It can still change.</p>`}</div>`;
}

/* ---------- my team ---------- */
function card(i, k, gws) { const p = P.get(i), hurt = p.s !== "a", c = cur();
  const b = i === c.cap ? (c.chip === "3xc" ? "3×C" : "C") : i === c.vice ? "V" : "";
  const dim = swapping && i !== sel && !canSwap(sel, i);
  return `<button class="pl${sel === i ? " sel" : ""}${hurt ? " hurt" : ""}${dim ? " dim" : ""}" data-pl="${i}" aria-label="${esc(p.n)}, ${f1(pts(p, ui.from))} points${b ? ", " + b : ""}${hurt ? ", " + esc(p.news) : ""}">${c.moves.some(m => m[1] === i) ? `<span class="new">New</span>` : ""}${b ? `<span class="badge">${b}</span>` : ""}${shirt(p)}<span class="tag"><span class="nm"><span>${hurt ? "⚠ " : ""}${esc(p.n)}</span><i>${f1(c.worth(i))}</i></span>${cells(p, gws)}</span></button>`; }
function canSwap(a, b) { const ids = [...cur().ids], x = ids.indexOf(a), y = ids.indexOf(b); if ((x < 11) === (y < 11) && x < 11) return false; [ids[x], ids[y]] = [ids[y], ids[x]]; return legalXI(ids); }
const nm = i => esc(P.get(i)?.n ?? "?"), names = l => l.map(nm).join(", ").replace(/, ([^,]*)$/, " and $1");
const count = n => n === 1 ? "1 transfer" : n + " transfers";
/* the gameweeks side by side: points, transfers and chip in each */
function strip() {
  return `<div class="weeks" role="group" aria-label="Gameweek to plan">${G.map(g => { const w = sims[g], over = w.bank < -.05;
    return `<button data-gw="${g}" aria-pressed="${g === ui.from}"><small>GW${g}</small><b>${f1(score(w))}</b><small${over ? ` class="over"` : ""}>${over ? "Over budget" : w.chip ? FPLPlan.CHIPS[w.chip] : w.moves.length ? `${count(w.moves.length)}${w.hits ? `, −${4 * w.hits}` : ""}` : "–"}</small></button>`; }).join("")}</div>`;
}
const CHIPSAY = {wildcard: "Wildcard: every transfer this gameweek is free, and the new squad stays.", freehit: "Free hit: this squad plays one gameweek, then your old one comes back."};
function chipBox() { const c = cur(), gain = {"3xc": ptsOf(c.cap, c.gw), bboost: c.ids.slice(11).reduce((a, i) => a + ptsOf(i, c.gw), 0)}, left = chipsFor(c.gw);
  return `<label class="field chip">Chip in GW${c.gw}<select id="chip" ${left.length ? "" : "disabled"}>${opts([["", left.length ? "None" : "None left"], ...left.map(k => [k, FPLPlan.CHIPS[k] + (gain[k] !== undefined ? ` (+${f1(gain[k])})` : "")])], c.chip || "")}</select></label>`; }
const planned = () => G.some(g => sims[g].moves.length || sims[g].chip);
function teamView() {
  if (!T) return welcome();
  const gws = span(), c = cur(), xi = c.ids.slice(0, 11), total = score(c), best = score({...c, ...lineup(c.all, c.gw)}), n = gws.length, s = sel && P.get(sel), clubs = clubOK(c.all), any = FPLPlan.unlimited(c.chip);
  const none = planned() && FPLPlan.run(real(), draft.w[G[0]]?.line ? {[G[0]]: {line: draft.w[G[0]].line, cap: draft.w[G[0]].cap, vice: draft.w[G[0]].vice}} : {}, G, env), all = l => G.reduce((a, g) => a + score(l[g]), 0);
  return `<div class="band"><div class="team${n > 3 ? " tight" : ""}${n > 5 ? " long" : ""}" style="--n:${n};--c:${n > 5 ? Math.ceil(n / 2) : n};--cs:${n === 4 ? 2 : Math.min(n, 3)}"><section class="left">${strip()}
   ${none ? `<p class="small" style="margin:-4px 0 12px">Your plan for GW${G[0]}–${G.at(-1)}: <b>${f1(all(sims))} points</b>, ${f1(Math.abs(all(sims) - all(none)))} ${all(sims) >= all(none) ? "more" : "fewer"} than with no transfers or chips.</p>` : ""}
   <div class="bar"><div class="fig"><b>${f1(total)}</b>points, GW${c.gw}</div><div class="fig"><b>${money(c.bank).replace("£-", "−£")}</b>in the bank</div>
   <div class="fig"><b>${any ? c.moves.length : `${c.moves.length} / ${c.free}`}</b>${any ? "transfers, all free" : "free transfers"}${c.hits ? `, −${4 * c.hits} points` : ""}</div>
   ${chipBox()}<label class="field chip">Show<select id="weeks" data-ui="weeks">${opts(G.map((_, i) => [i + 1, i ? `${i + 1} gameweeks` : "1 gameweek"]), Math.min(ui.weeks, G.length))}</select></label></div>
   ${CHIPSAY[c.chip] ? `<p class="small" style="margin-bottom:10px">${CHIPSAY[c.chip]}</p>` : ""}
   ${c.moves.length ? `<ul class="made" aria-label="Transfers in GW${c.gw}">${c.moves.map(([o, i]) => `<li><span>${nm(o)} → <b>${nm(i)}</b></span><button data-drops="${o}" aria-label="Cancel ${nm(o)} to ${nm(i)}">×</button></li>`).join("")}</ul>` : ""}
   ${lost.length ? `<p class="hint" role="status"><span>Taken out because they no longer fit your squad: ${lost.map(([g, o, i]) => `${nm(o)} → ${nm(i)} in GW${g}`).join(", ")}.</span></p>` : ""}
   ${c.bank < -.05 ? `<p class="hint" role="status"><span>GW${c.gw} is ${money(-c.bank)} over budget. Sell someone dearer or buy someone cheaper.</span></p>` : ""}${clubs ? "" : `<p class="hint" role="status"><span>GW${c.gw} has more than three players from one club.</span></p>`}
   ${swapping ? `<p class="hint"><span>Pick who swaps with ${esc(s.n)}</span><button data-act="cancel">Cancel</button></p>` : s ? `<p class="hint"><span>Replacing ${esc(s.n)} in GW${c.gw}: choose a player from the list</span><button data-act="cancel">Cancel</button></p>` : ""}
   ${late() ? lateBox() : ""}
   ${priceBox([])}
   <div class="field-of-play">${POS.map(k => `<div class="line">${xi.filter(i => P.get(i).p === k).map(i => card(i, k, gws)).join("")}</div>`).join("")}</div>
   <div class="bench"><div class="small" style="padding-left:6px">Bench${c.chip === "bboost" ? ", counted with bench boost" : ""}</div><div class="line">${c.ids.slice(11).map(i => card(i, "", gws)).join("")}</div></div>
   <div class="row" style="margin-top:12px"><button data-act="best" ${best - total < 0.05 ? "disabled" : ""}>Pick best line-up${best - total >= 0.05 ? ` (+${f1(best - total)})` : ""}</button><button data-act="undo" ${undo.length ? "" : "disabled"}>Undo</button><button data-act="reset" ${planned() || Object.values(draft.w).some(w => w.line) ? "" : "disabled"}>Clear the whole plan</button>${c.gw === G[0] && c.moves.length && c.chip !== "freehit" && c.bank > -.05 ? `<button data-act="keepreal">I made these transfers</button>` : ""}<button data-act="edit">Edit squad, bank and transfers</button></div>
   <p class="small" style="margin-top:12px">Choose a gameweek at the top, then tap a player for details, captaincy or a transfer. A transfer carries on into the gameweeks after it, and later line-ups are picked for you until you change them. This is a sandbox: nothing here changes your real FPL team. Squad from ${esc(T.source)}. FPL shows a squad only after each deadline, so if you have made transfers since, try them here and press “I made these transfers”.</p>
  </section>${picker()}</div></div>`;
}
/* The list of players to buy. While you replace someone it covers the whole screen on a phone, see .choosing in index.html. */
const choosing = () => !!(T && sel && !swapping && view() === "team");
function picker() {
  const gws = span(), n = gws.length, s = choosing() && P.get(sel), c = cur(), i = G.indexOf(ui.from), top = s && c.bank + c.worth(s.id);
  return `<section class="right${s ? " choosing" : ""}"><div class="pane"><div class="top"><h2>${s ? "Replace " + esc(s.n) : "Player picker"}</h2>${s ? `<button data-act="cancel" id="back">Cancel</button>` : ""}</div>
   ${s ? `<p class="muted small">${top > 0 ? `You can spend up to ${money(top)}` : "There is no money for anyone"} in GW${c.gw}.</p>` : ""}
   <div class="filters">${s ? "" : posBtns("pos")}
    <label class="field">Gameweeks<select id="weeks2" data-ui="weeks">${opts(G.slice(i).map((g, k) => [k + 1, `GW${ui.from}${k ? "–" + g : ""}`]), n)}</select></label>
    <label class="field">Sort by<select id="sort" data-ui="sort">${opts([["pts", "Predicted points"], ["val", "Points per £m"], ["dif", "Differential score"], ["haul", "Chance of a 10+ score"], ["c", "Price"]], ui.sort)}</select></label>
    <label class="field">Price<select id="max" data-ui="max">${opts(prices, ui.max)}</select></label>
    <label class="field find">Search<input type="search" id="q" data-ui="q" value="${esc(ui.q)}" placeholder="Player or club"></label>
    ${s ? "" : `<label class="row"><input type="checkbox" id="afford" data-ui="afford" style="min-height:22px;width:22px" ${ui.afford ? "checked" : ""}>Affordable only</label>`}</div>
   <div id="picks">${picks()}</div></div></section>`;
}
const sorter = (k, gws) => ({pts: p => sum(p, gws), val: p => sum(p, gws) / p.c, dif: p => sum(p, gws) * (1 - p.o / 100), haul: p => haul(p, gws), c: p => p.c, o: p => p.o, tot: p => p.tot}[k]);
const pickRow = (p, gws, cost, own) => { const tag = own ? "div" : "button"; return `<${tag} class="pick${own ? " own" : ""}"${own ? "" : ` data-pick="${p.id}"`}><span><b>${p.s !== "a" ? "⚠ " : ""}${esc(p.n)}</b><small>${esc(p.t)} · ${own || `${p.p} · ${f1(p.o)}% ${trend(p)}`}</small></span><span class="num">${f1(cost)}</span>${cells(p, gws)}<span class="num">${f1(sum(p, gws))}</span></${tag}>`; };
function picks() {
  const gws = span(), s = !swapping && sel && P.get(sel), q = plain(ui.q), key = sorter(ui.sort, gws), c = cur(), bank = c.bank;
  const pos = s ? s.p : ui.pos, room = s ? bank + c.worth(s.id) : bank + Math.max(...c.all.filter(i => pos === "ALL" || P.get(i).p === pos).map(c.worth));
  const list = D.players.filter(p => p.s !== "u" && (pos === "ALL" || p.p === pos) && p.c <= ui.max && p.key.includes(q) && !c.all.includes(p.id) && (!(ui.afford || s) || c.worth(p.id) <= room + 1e-6)).sort((a, b) => key(b) - key(a)).slice(0, 30);
  return `<div class="pick head small muted" style="border:0"><span>Player</span><span class="num small">£m</span><span style="text-align:center">GW${gws[0]}${gws.length > 1 ? "–" + gws.at(-1) : ""}</span><span style="text-align:right">Total</span></div>${gws.length < Math.min(ui.weeks, G.length) ? `<p class="small muted">Predictions end at GW${G.at(-1)}.</p>` : ""}${s ? pickRow(s, gws, c.worth(s.id), "now in your squad") : ""}` + (list.map(p => pickRow(p, gws, p.c)).join("") || `<p>No player fits these filters.</p>`);
}
/* on a phone the list covers the page, so the phone's own back button should close it */
const narrow = matchMedia("(max-width:900px)"); let leaving = false;
function backButton() { const open = choosing() && narrow.matches;
  if (open && !history.state?.pick) { history.pushState({pick: 1}, ""); $("#back").focus({preventScroll: true}); }
  else if (!open && history.state?.pick && !leaving) { leaving = true; history.back(); } }
addEventListener("popstate", () => { leaving = false; if (!history.state?.pick && choosing() && narrow.matches) { sel = null; render(); } });

/* ---------- transfers ---------- */
function suggest() {
  const gws = G.slice(0, ui.hor), S = first(), ids = S.all, base = value(ids, gws), bank = S.bank, keep = new Set(ui.keep);
  const used = S.moves.length, hitFor = n => FPLPlan.unlimited(S.chip) ? 0 : (Math.max(0, used + n - S.free) - Math.max(0, used - S.free)) * 4;
  const price = p => S.worth(p.id), tot = new Map(D.players.map(p => [p.id, sum(p, gws)]));
  const cand = {}; for (const k of POS) { const all = D.players.filter(p => p.p === k && !ids.includes(p.id) && p.o <= ui.own && p.s !== "u" && tot.get(p.id) > 0);
    const top = [...all].sort((a, b) => tot.get(b.id) - tot.get(a.id)).slice(0, 40), cheap = [...all].sort((a, b) => tot.get(b.id) / b.c - tot.get(a.id) / a.c).slice(0, 12); cand[k] = [...new Set([...top, ...cheap])]; }
  const outs = ids.filter(i => !keep.has(i)).map(i => P.get(i)); let res = [];
  if (ui.moves === 1) for (const o of outs) for (const n of cand[o.p]) { if (price(n) <= bank + price(o) + 1e-6) res.push({o: [o], n: [n], r: tot.get(n.id) - tot.get(o.id)}); }
  else for (let a = 0; a < outs.length; a++) for (let b = a + 1; b < outs.length; b++) { const A = outs[a], B = outs[b], room = bank + price(A) + price(B) + 1e-6;
    for (const x of cand[A.p].slice(0, 26)) for (const y of cand[B.p].slice(0, 26)) { if (x === y || (A.p === B.p && x.id > y.id && cand[A.p].indexOf(y) < 26) || price(x) + price(y) > room) continue; res.push({o: [A, B], n: [x, y], r: tot.get(x.id) + tot.get(y.id) - tot.get(A.id) - tot.get(B.id)}); } }
  res.sort((a, b) => b.r - a.r); res = res.slice(0, ui.moves === 1 ? 700 : 2500);
  for (const m of res) { const o = m.o.map(p => p.id), after = ids.filter(i => !o.includes(i)).concat(m.n.map(p => p.id)); m.gain = clubOK(after) ? value(after, gws) - base - hitFor(ui.moves) : -99; m.left = bank + m.o.reduce((a, p) => a + price(p), 0) - m.n.reduce((a, p) => a + price(p), 0); }
  res = res.filter(m => m.gain > 0.05).sort((a, b) => b.gain - a.gain);
  const seen = {}, out = [];             // variety: the same incoming player at most twice
  for (const m of res) { const k = m.n.map(p => p.id).sort().join(); if ((seen[k] = (seen[k] || 0) + 1) > 2) continue; out.push(m); if (out.length === 12) break; }
  return {out, hit: hitFor(ui.moves)};
}
let moves = [];
/* single transfers sorted into the four kinds of decision */
function groups() {
  const S = first(), ids = S.all, bank = S.bank, keep = new Set(ui.keep), price = p => S.worth(p.id);
  const near = G.slice(0, 2), mid = G.slice(0, 4), far = G.slice(0, 8), base = [near, mid, far].map(w => value(ids, w)), all = [];
  const hit = FPLPlan.unlimited(S.chip) ? 0 : (Math.max(0, S.moves.length + 1 - S.free) - Math.max(0, S.moves.length - S.free)) * 4;
  const mins = p => { const v = far.flatMap(g => p.x[g] || []).map(x => x[4]); return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); };
  for (const o of ids.filter(i => !keep.has(i)).map(i => P.get(i))) for (const n of D.players) {
    if (n.p !== o.p || ids.includes(n.id) || n.s === "u" || price(n) > bank + price(o) + 1e-6) continue;
    if (sum(n, far) <= sum(o, far) && sum(n, near) <= sum(o, near)) continue;
    const after = ids.map(i => i === o.id ? n.id : i); if (!clubOK(after)) continue;
    const [a, b, c] = [near, mid, far].map((w, k) => value(after, w) - base[k] - hit);
    all.push({o: [o], n: [n], near: a, mid: b, far: c, left: bank + price(o) - price(n), safe: n.s === "a" && mins(n) >= 65});
  }
  const used = new Set(), take = (list, key, max = 3) => { const inn = new Set(), out = []; for (const m of list.sort((a, b) => key(b) - key(a))) {
    const id = m.o[0].id + ">" + m.n[0].id; if (used.has(id) || inn.has(m.n[0].id)) continue; used.add(id); inn.add(m.n[0].id); out.push(m); if (out.length === max) break; } return out; };
  const g = {};
  g.sure = take(all.filter(m => m.safe && m.near >= .5 && m.mid >= 2 && m.far >= 4), m => m.mid + m.far);
  g.diff = take(all.filter(m => m.n[0].o < ui.dmax && m.mid >= .5), m => m.mid * (.5 + haul(m.n[0], mid)) * (1 - m.n[0].o / 100));
  g.hold = take(all.filter(m => m.safe && m.far >= 2), m => m.far);
  g.punt = take(all.filter(m => m.near >= .3 && haul(m.n[0], near) >= .15), m => m.near + 8 * (haul(m.n[0], near) - haul(m.o[0], near)));
  return g;
}
const KIND = [["sure", "No-brainers", "Better now, over 4 gameweeks and over 8, with a fit regular starter.", "Nothing clears the bar right now. Saving the transfer is fine.", "far", 8],
  ["diff", "Differentials", "Owned by few managers, so a good week gains ground on almost everyone.", "No low-owned player improves your team right now.", "mid", 4],
  ["hold", "Long-term holds", "Most points over the next 8 gameweeks from someone who plays every week.", "Your squad already holds up well for 8 gameweeks.", "far", 8],
  ["punt", "Short-term punts", "Good chance of a big score in the next 2 gameweeks. Expect to sell again.", "No punt worth a transfer in the next 2 gameweeks.", "near", 2]];
const side = (l, inn) => l.map(p => `<b>${esc(p.n)}</b><small>${esc(p.t)} · ${f1(p.c)} · ${f1(p.o)}% ${inn ? diff(p) : ""}</small>`).join("");
function kinds() {
  const g = groups(); moves = [...KIND.flatMap(k => g[k[0]]), ...moves];
  return `<div class="filters" style="margin-top:0"><label class="field">Differential means<select id="dmax" data-ui="dmax">${opts([[5, "Under 5% owned"], [10, "Under 10% owned"], [20, "Under 20% owned"]], ui.dmax)}</select></label></div>` + KIND.map(([k, title, why, none, w, n]) => `<div class="kind"><h2>${title}</h2><p class="muted">${why}</p>${g[k].map(m => `<div class="move"><div class="swap"><div>${side(m.o)}</div><span aria-label="to">→</span><div>${side(m.n, 1)}</div></div><div class="gain">+${f1(m[w])}<small>over ${n} GWs</small></div><button data-move="${moves.indexOf(m)}">Try it</button><p class="muted small why">${pct(haul(m.n[0], G.slice(0, n)))} chance of a 10+ score in ${n} GWs (${esc(m.o[0].n)} ${pct(haul(m.o[0], G.slice(0, n)))}). Blank risk per match ${pct(blank(m.n[0], G.slice(0, n)))}. ${money(m.left)} left. ${lateLine(m.o, m.n, m.left)}</p></div>`).join("") || `<p class="none">${none}</p>`}</div>`).join("");
}
function transfersView() {
  if (!T) return teamView();
  const r = suggest(); moves = r.out;
  return `<div class="wrap" style="padding-top:24px"><p>Ideas one at a time for GW${G[0]}, counting what you already planned for it. For one answer that weighs them together, open <a href="#week" style="color:inherit;font-weight:600">Home</a>.</p></div><div class="wrap two"><section>${kinds()}<h2 style="margin-top:36px">Search all transfers</h2><p class="muted">Gain in predicted line-up points, captain included, over the gameweeks you choose.</p>
   <div class="filters"><label class="field">Look ahead<select id="hor" data-ui="hor">${opts([1, 2, 3, 4, 5, 6, 8].map(x => [x, x === 1 ? "1 gameweek" : x + " gameweeks"]), ui.hor)}</select></label>
   <label class="field">Transfers<select id="moves" data-ui="moves">${opts([[1, "One"], [2, "Two at once"]], ui.moves)}</select></label>
   <label class="field">Bring in<select id="own" data-ui="own">${opts(owns, ui.own)}</select></label></div>
   ${r.hit ? `<p>These cost ${r.hit} points as a hit, already taken off the gain.</p>` : ""}
   ${r.out.map((m, i) => `<div class="move"><div class="swap"><div>${side(m.o)}</div><span aria-label="to">→</span><div>${side(m.n, 1)}</div></div><div class="gain">+${f1(m.gain)}<small>${money(m.left)} left</small></div><button data-move="${moves.indexOf(m)}">Try it</button>${(l => l && `<p class="small why">${l}</p>`)(lateLine(m.o, m.n, m.left))}</div>`).join("") || `<p>No transfer improves your team with these settings.</p>`}
   </section><section>${priceBox(moves.flatMap(m => m.n.map(p => p.id)), true)}<h2>Good chances, few goals</h2><p class="muted">High-upside players whose last 8 matches had at least 1.5 more expected goals than goals. Tap one for details.</p>
   <table style="margin:8px 0 32px"><thead><tr><th>Player</th><th>Goals / xG</th><th>4 GWs</th><th>10+ chance</th></tr></thead><tbody>${D.players.filter(p => p.luck >= 1.5 && p.s === "a").sort((a, b) => haul(b, G.slice(0, 4)) - haul(a, G.slice(0, 4))).slice(0, 6).map(p => `<tr><td><button class="link" data-info="${p.id}">${esc(p.n)}<small>${esc(p.t)} · £${f1(p.c)}m · ${f1(p.o)}%${first().all.includes(p.id) ? " · yours" : ""}</small></button></td><td>${p.last.reduce((a, x) => a + x[5], 0)} / ${f1(p.last.reduce((a, x) => a + x[6], 0))}</td><td>${f1(sum(p, G.slice(0, 4)))}</td><td>${pct(haul(p, G.slice(0, 4)))}</td></tr>`).join("")}</tbody></table>
   ${keepBox()}</section></div>`;
}
const keepBox = () => `<section class="keeps"><h2>Keep these players</h2><p class="muted" style="margin-bottom:10px">Tap anyone you don't want to sell.</p><div class="row keep">${orig.map(i => `<button data-keep="${i}" aria-pressed="${ui.keep.includes(i)}">${nm(i)}</button>`).join("")}</div></section>`;

/* ---------- this week, the front page ---------- */
const deadline = new Date(D.deadline), fmt = x => x.toLocaleString("en-GB", {weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"});
/* The plan is solved in the background, on the visitor's own computer or phone. The site's own team comes solved. */
let solving = null, solveNote = "", chipNote = "";
const chipsIn = () => G.map(g => draft.w[g]?.chip || null), kept = () => ui.keep.filter(i => orig.includes(i));
const sig = () => JSON.stringify([D.updated, stamp, T.bank, T.free_transfers, kept(), chipsIn(), ...(corrected().length ? [store.mins] : [])]);
function answer() {
  const own = store.teams[store.active].solved; if (own?.sig === sig()) return own;
  const plain = FPLPlan.key(T.chip) && T.gw === G[0] ? FPLPlan.key(T.chip) : null, same = chipsIn().every((c, i) => c === (i ? null : plain));
  return T === D.team && D.plan && !kept().length && !corrected().length && same && (!plain || plain === "3xc") ? {weeks: D.plan, rivals: D.rivals || {}} : null;
}
function problem(n) {
  const gws = G.slice(0, n), mine = new Set(orig), tot = new Map(D.players.map(p => [p.id, sum(p, gws)])), pool = new Set(orig);
  for (const k of POS) { const l = D.players.filter(p => p.p === k && p.s !== "u"), take = (f, c) => l.sort(f).slice(0, c).forEach(p => pool.add(p.id));
    take((a, b) => tot.get(b.id) - tot.get(a.id), 18); take((a, b) => tot.get(b.id) / b.c - tot.get(a.id) / a.c, 6); take((a, b) => a.c - b.c || tot.get(b.id) - tot.get(a.id), 2); }
  const players = [...pool].map(i => P.get(i)).map(p => ({id: p.id, pos: p.p, team: p.t, price: p.c, sell: worth(p), mine: mine.has(p.id), keep: mine.has(p.id) && ui.keep.includes(p.id), x: gws.map(g => pts(p, g)), like: FPLTeam.popular(p.o)}));
  return {players, weeks: n, bank: T.bank, free: T.free_transfers, chips: chipsIn().slice(0, n), most: Math.max(2, T.free_transfers)};
}
function work(data, got) {
  const key = store.active, from = sig(), stop = note => { solving?.terminate(); solving = null; if (note) solveNote = note; if (view() === "week") render(); };
  try { solving = new Worker("planner-worker.js"); } catch { solveNote = "The planner needs the online version of this page."; return; }
  solving.onerror = () => stop("The planner couldn't start in this browser.");
  solving.onmessage = e => { if (key !== store.active || from !== sig()) return stop(); const r = e.data;
    if (r.status === "Error" || r.status === "Infeasible") return stop(r.status === "Infeasible" ? "No plan fits. Check your bank, squad, keep list and chips." : "The planner didn't finish. Try again.");
    got(r, from); save(); if (!r.more) return stop(); if (view() === "week") render(); };
  solving.postMessage(data);
}
function solve() {
  if (solving) return; solveNote = ""; const last = chipsIn().reduce((a, c, i) => c ? i : a, 0), n = Math.min(G.length, Math.max(5, last + 1));
  work(problem(n), (r, from) => { if (r.weeks) store.teams[store.active].solved = {sig: from, weeks: r.weeks.map((w, k) => ({...w, gw: G[k]})), rivals: r.rivals, more: r.more}; else solveNote = "The planner didn't finish. Try again."; });
}
function autoSolve() { if (T && !answer() && !solving && !solveNote && !late()) { solve(); render(); } }
/* the solver's answer as a plan for the pitch, with line-ups */
function asPlan(a) { const w = FPLPlan.fromSolver(a.weeks.map(x => ({...x, chip: draft.w[x.gw]?.chip})), env.pos), run = () => FPLPlan.run(real(), w, G, env), l = lineup(run()[G[0]].all, G[0]);
  Object.assign(w[G[0]], {line: l.ids, cap: l.cap, vice: l.vice}); return {w, sims: run()}; }
function usePlan() { const a = answer(); if (!a) return; const {w} = asPlan(a); change(() => { draft = {w}; }); ui.from = G[0]; location.hash = "team"; }
function compareChips() { const a = answer(); if (!a || solving) return; const from = sig();
  const left = FPLPlan.chipsLeft(G[0], T.played, {}).filter(FPLPlan.unlimited); chipNote = "busy";
  work({...problem(G.length), chips: [], compare: left, base: a.weeks.map(x => ({out: x.out, buy: x.buy}))}, r => { chipNote = ""; if (r.chips) store.teams[store.active].chips = {sig: from, ...r.chips}; }); }
const pairs = x => { const spare = [...x.buy]; return x.out.map(o => `${nm(o)} → ${nm(spare.splice(Math.max(0, spare.findIndex(n => env.pos(n) === env.pos(o))), 1)[0])}`).join(", "); };
/* the captain's shirt for the front page, with the predicted points as its number */
function colours(p) {
  const [a, b, stripe] = KIT[p.t] || ["#888", "#555"], v = a.length === 4 ? a.replace(/\w/g, "$&$&") : a, [r, g, bl] = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)), pale = r * .3 + g * .59 + bl * .11 > 140, ink = pale ? "#14202b" : "#fff";
  const disc = ["ARS", "BRE", "LIV", "NFO", "SUN"].includes(p.t) ? "#14202b" : ["AVL", "BOU", "HUL", "MUN"].includes(p.t) ? "#fff" : "#e2341d"; return {a, b, stripe, ink, disc}; }
function bigShirt(p, points) {
  const {a, b, stripe, ink, disc} = colours(p), body = "M196 74q104 62 208 0l44 21v525H152V95Z", edge = `fill="none" stroke="#14202b" stroke-opacity=".3" stroke-width="3"`, num = f1(points);
  return `<svg class="back" viewBox="0 0 600 560" preserveAspectRatio="xMidYMin slice" role="img" aria-label="${esc(p.n)}'s shirt with ${num}, the predicted points, on the back"><circle cx="300" cy="300" r="292" fill="${disc}"/><path d="M196 74 62 138 26 300l98 26 28-80V95zM404 74l134 64 36 162-98 26-28-80V95z" fill="${b}"/><path d="M196 74 62 138 26 300l98 26 28-80M404 74l134 64 36 162-98 26-28-80" ${edge}/>
   <path d="${body}" fill="${a}"/>${stripe ? `<path d="M164 90h20v470h-20zM416 90h20v470h-20z" fill="${stripe}"/>` : ""}<path d="M390 620 420 240 448 95v525zM152 620V240l22 380z" fill="#14202b" opacity=".16"/><path d="${body}" ${edge}/><path d="M196 74q104 62 208 0l-14-7q-90 46-180 0z" fill="#14202b"/>
   <g transform="rotate(15 86 275)"><rect x="33" y="258" width="102" height="33" fill="#ffc81f" stroke="#14202b" stroke-width="4"/><text x="84" y="285" text-anchor="middle" font-weight="900" font-size="28" fill="#14202b">C</text></g>
   <g text-anchor="middle" fill="${ink}"><text x="300" y="205" font-weight="800" font-size="${Math.min(50, Math.round((stripe ? 205 : 262) / (p.n.length * .72)))}">${esc(p.n.toUpperCase())}</text><text x="300" y="400" font-weight="900" font-size="${num.length > 3 ? (stripe ? 105 : 125) : stripe ? 145 : 180}" letter-spacing="-8">${num}</text></g></svg>`;
}
/* news about your players, for the red box: injuries, doubts and price changes */
function pressBox(w) {
  const doubt = w.all.filter(i => P.get(i).s !== "a").map(i => `${nm(i)}: ${esc(P.get(i).news || "may not play")}`), late = warn(w);
  const change = w.all.map(i => P.get(i)).map(p => [p, price(p)]).filter(x => x[1]).sort((a, b) => (+a[1].at || 9e15) - (+b[1].at || 9e15)).slice(0, 4).map(([p, f]) => f.at ? `${esc(p.n)} is expected to ${f.dir > 0 ? "rise" : "fall"} in price ${night(f.at)}.` : `${esc(p.n)} is close to a price ${f.dir > 0 ? "rise" : "fall"}.`);
  const list = [...(late ? [late] : []), ...doubt, ...change]; return list.length ? `<section class="press"><h2>Stop press</h2><ul>${list.map(x => `<li>${x}</li>`).join("")}</ul></section>` : "";
}
const man = (i, gw, cap, vice) => { const p = P.get(i); return `<button class="man" data-info="${i}">${shirt(p)}<span>${esc(p.n)}${i === cap ? ` <i aria-label="captain">C</i>` : i === vice ? ` <i aria-label="vice-captain">V</i>` : ""}</span><small>${(p.x[gw] || []).map(x => `${esc(x[1])} (${x[2] ? "H" : "A"})`).join(", ") || "no match"}</small><b>${f1(ptsOf(i, gw))}</b></button>`; };
function weekView() {
  if (!T) return welcome();
  const a = answer(), when = `<p class="when">Gameweek ${G[0]}, ${esc(nameOf(store.active))}<br>Deadline ${fmt(deadline)}<small>Updated ${fmt(new Date(D.updated))}${D.live ? "" : ", with prices and injuries from the daily copy"}${Date.now() - new Date(D.updated) > 3 * 36e5 ? ". <b>The hourly update is late</b>, so check the latest injuries in FPL" : ""}</small></p>`;
  const cover = (text, art = "") => `<section class="cover${art ? "" : " plain"}"><div class="wrap"><div class="say">${when}${text}</div>${art}</div></section>${late() || corrected().length ? `<div class="wrap" style="padding-top:12px">${late() ? lateBox() : ""}${ownMins()}</div>` : ""}`;
  if (!a) return cover(solving ? `<p class="answer" role="status">Working out your week…</p><p class="lead">This can take a minute on a phone. You can use the other pages meanwhile.</p>` : `<p class="answer">No answer yet</p><p class="lead">${solveNote || "Your plan is worked out once your latest squad is here."}</p><button class="go" data-act="solve" style="margin-top:16px">${late() ? "Plan with the old squad" : "Try again"}</button>`) + (solving ? "" : `<div class="wrap" style="padding-top:36px">${keepBox()}</div>`);
  const S = asPlan(a).sims, gws = a.weeks.map(x => x.gw), w = S[G[0]], R = a.rivals || {}, close = Math.min(R.wait?.behind ?? 99, R.other?.behind ?? 99), any = FPLPlan.unlimited(w.chip);
  const X = D.expert?.tips?.gw === G[0] ? [...(D.expert.spoken || []), ...D.expert.tips.tips] : [], voices = (i, k) => new Set(X.filter(t => t.player === i && t.kind === k).map(t => t.channel || t.who)).size;
  const caps = [...w.ids.slice(0, 11)].sort((x, y) => ptsOf(y, G[0]) - ptsOf(x, G[0])).slice(0, 3), lead = ptsOf(caps[0], G[0]) - ptsOf(caps[1], G[0]), next = Math.min(5, w.free + 1);
  const n = gws.length, total = s => gws.reduce((t, g) => t + score(s[g]), 0), mine = planned() && total(sims), best = total(S);
  const C = chipPlan(S, gws, a), play = w.chip ? null : Object.keys(C.advice).find(k => C.advice[k].say === "play"), pt = (x, lead = "about ") => x < .1 ? "less than 0.1 points" : `${lead}${f1(x)} points`;
  const say = `${play ? `Play your ${FPLPlan.CHIPS[play].toLowerCase()}. ` : ""}${w.chip ? FPLPlan.CHIPS[w.chip] + ". " : ""}${w.moves.length > 3 ? `Make ${w.moves.length} transfers` : w.moves.length ? `Buy ${names(w.moves.map(m => m[1]))}` : "Save your transfer"}. Captain ${nm(w.cap)}.`;
  const why = w.moves.length ? `The plan with the most predicted points over the next ${n} gameweeks, all counted together. It leans a little towards players many managers own, which gained points in tests on past seasons. A bench player gets only a small part of that.` : `${R.skipped ? `The best move is ${pairs(R.skipped)}, but ${(R.skipped.pts ?? R.skipped.gain) < .05 ? "it adds no predicted points" : `it adds only ${pt(R.skipped.pts ?? R.skipped.gain)}`} over ${n} gameweeks.` : "Nothing beats keeping the transfer for later."} You would have ${next} free next gameweek.`, chipLine = w.chip || play || !C.left.length ? "" : C.unknown ? "" : ` Keep your chips this week.`;
  const behind = x => x.pts === undefined ? `about ${f1(Math.max(0, x.behind))} points behind` : x.pts < .05 ? `level or better in predicted points, but its players are less popular` : `${pt(x.pts)} behind`;
  const edge = w.moves.length && !any ? (R.wait || R.other ? `<b>${close < 1 ? "A close call." : close < 3 ? "A small edge." : "A clear choice."}</b> ${R.wait ? `Saving your transfers is ${behind(R.wait)}. ` : ""}${R.other ? `Without ${w.moves.length > 1 ? "these players" : "him"}, the best idea this week is ${R.other.buy.length ? pairs(R.other) : "saving the transfer"}, ${behind(R.other)}.` : ""}` : solving ? "Checking how close the call is…" : "") : "";
  return cover(`<p class="answer${say.length > 46 ? " long" : ""}" role="heading" aria-level="2">${say}</p><p class="lead">${why}${chipLine}</p><p class="exp">${f1(score(w))} points predicted for your team</p><button class="go" data-act="usePlan">Put this plan on the pitch</button>${mine !== false ? `<p class="small" style="margin-top:10px">Your own plan on the pitch: ${f1(mine)} points over these ${n} gameweeks. This one: ${f1(best)}. Using it replaces yours, and Undo brings yours back.</p>` : ""}`, bigShirt(P.get(w.cap), ptsOf(w.cap, G[0]))) + `<div class="wrap home"><div>
   ${w.moves.length ? `<section><h2>Transfers</h2><div style="margin-top:10px">${w.moves.map(([o, i]) => `<div class="move"><div class="swap"><div>${side([P.get(o)])}</div><span aria-label="to">→</span><div>${side([P.get(i)], 1)}</div></div><div class="gain">${(x => (x < 0 ? "−" : "+") + f1(Math.abs(x)))(sum(P.get(i), gws) - sum(P.get(o), gws))}<small>this swap, ${n} GWs</small></div>${voices(i, "buy") || voices(o, "sell") ? `<p class="muted small why">${[[i, "buy", "buying"], [o, "sell", "selling"]].filter(([p, k]) => voices(p, k)).map(([p, k, t]) => `${voices(p, k)} expert ${voices(p, k) === 1 ? "source suggests" : "sources suggest"} ${t} ${nm(p)}`).join(". ")}.</p>` : ""}</div>`).join("")}</div>${edge ? `<p style="margin-top:8px">${edge}</p>` : ""}</section>` : ""}
   <section><h2 style="margin-bottom:14px">Your line-up</h2>${[...POS.map(k => [POSN[k] + (k === "GKP" ? "" : "s"), w.ids.slice(0, 11).filter(i => env.pos(i) === k)]), ["Bench", w.ids.slice(11)]].map(([t, l]) => `<div class="sheet"><h3>${t}</h3><div>${l.map(i => man(i, G[0], w.cap, w.vice)).join("")}</div></div>`).join("")}</section>${keepBox()}</div>
  <div>${pressBox(w)}<section><h2>Captain</h2><div class="caps">${caps.map((i, k) => `<span>${k ? nm(i) : `<strong>${nm(i)}</strong>`}<span class="muted small">${voices(i, "captain") ? `, backed by ${voices(i, "captain")} expert ${voices(i, "captain") === 1 ? "source" : "sources"}` : ""}</span></span><b>${f1(ptsOf(i, G[0]))}</b><span class="muted small">${pct(haul(P.get(i), [G[0]]))} for 10+</span>`).join("")}</div>${lead < .5 ? `<p class="muted small" style="margin-top:6px">${nm(caps[0])} and ${nm(caps[1])} are close enough to choose by feel.</p>` : ""}</section>
   <section><h2>Coming gameweeks</h2><p class="muted small" style="margin-top:4px">A rough guide, worked out again as news comes in.</p>${gws.slice(1).map(g => S[g]).map(x => `<div class="week"><b>GW${x.gw}</b><div>${x.chip ? `<b>${FPLPlan.CHIPS[x.chip]}</b><br>` : ""}${x.moves.length > 5 ? `${x.moves.length} transfers` : x.moves.length ? x.moves.map(m => `${nm(m[0])} → <b>${nm(m[1])}</b>`).join("<br>") : "Save the transfer"}<br><span class="muted small">Captain ${nm(x.cap)}, ${money(x.bank)} in the bank${x.hits ? `, −${4 * x.hits} hit` : ""}</span>${warn(x) ? `<p class="small">${warn(x)}</p>` : ""}</div><b>${f1(score(x))}</b></div>`).join("")}</section>
   <section>${chipsPanel(C)}</section>${solveNote ? `<p class="small" role="status">${solveNote}</p>` : ""}</div></div>`;
}
/* What each chip would add to this squad in the weeks in sight, and whether to play it (FPLPlan.chipAdvice). Wildcard and free hit
   need the solver: the site's own team has them ready, others wait for a tap. Later weeks count only if the squad has a double then. */
const twice = (ids, g) => ids.filter(i => (P.get(i).x[g] || []).length > 1);
function chipPlan(S, gws, a) {
  const left = FPLPlan.chipsLeft(G[0], T.played, {}), c = store.teams[store.active].chips, known = c?.sig === sig() ? c : a.weeks === D.plan && D.chips || {};
  const see = G.filter(g => gws.includes(g) || twice(S[g].all, g).length), set = {}; for (const g of G) if (S[g].chip) set[S[g].chip] = g;
  const all = {bboost: see.map(g => [g, S[g].ids.slice(11).reduce((t, i) => t + ptsOf(i, g), 0)]), "3xc": see.map(g => [g, ptsOf(S[g].cap, g)]), ...Object.fromEntries(["wildcard", "freehit"].map(k => [k, known[k]?.map(([i, v]) => [G[i], v])]))};
  const rows = Object.fromEntries(left.map(k => [k, all[k]])), open = Object.fromEntries(left.filter(k => !set[k] && rows[k]).map(k => [k, rows[k]]));
  return {S, left, set, rows, advice: FPLPlan.chipAdvice(open, G[0], Object.values(set)), unknown: left.some(k => !rows[k] && !set[k])};
}
function chipsPanel({S, left, set, rows, advice, unknown}) {
  if (!left.length) return "";
  const what = {bboost: g => `your bench is predicted`, "3xc": g => `${nm(S[g].cap)} is predicted`, freehit: () => "a one-week squad would add", wildcard: () => "a new squad would add"}, n1 = x => f1(Math.max(0, x));
  const why = (k, v) => { const now = rows[k].find(x => x[0] === G[0]), best = rows[k].reduce((t, x) => x[1] > t[1] ? x : t), then = v.gw && v.gw !== G[0] && now ? `, against ${n1(now[1])} now` : "";
    const x = v.say === "hold" ? best : [v.gw, v.gain], bit = `In GW${x[0]} ${what[k](x[0])} ${n1(x[1])} points${k === "wildcard" ? " over five gameweeks" : ""}`;
    return v.say === "play" ? `${bit}, ${v.ends ? "the best of the gameweeks left for it" : "the most of the gameweeks in sight"}.` : v.say === "wait" ? `${bit}${then}.${now && v.gain - now[1] < 1 ? " That is close, so playing it now is fine too." : ""}` : `${bit}. ${x[1] >= FPLPlan.BAR ? "Another chip fits that gameweek better" : "That is the most in sight, but too little to use the chip"}.`; };
  const row = k => { const v = advice[k], title = set[k] ? `In your plan for GW${set[k]}` : !v ? "Not worked out yet" : v.say === "play" ? `Play it in GW${G[0]}` : v.say === "wait" ? `Wait for GW${v.gw}` : "Keep it";
    return `<div class="chips"><b>${FPLPlan.CHIPS[k]}</b><div><b>${title}</b>${v ? `<p class="small">${why(k, v)}</p>` : ""}${v?.say === "play" ? `<button data-chip="${k}" style="margin-top:6px">Add it to my plan</button>` : ""}</div></div>`; };
  const two = G.map(g => [g, twice(S[g].all, g)]).filter(x => x[1].length);
  return `<h2>Your chips</h2>${left.map(row).join("")}
   ${unknown ? `<button data-act="chipweeks" style="margin-top:12px" ${solving ? "disabled" : ""}>${chipNote === "busy" && solving ? "Working it out, up to a few minutes…" : "Work out wildcard and free hit"}</button>` : ""}
   <p class="muted small" style="margin-top:10px">${two.length ? two.map(([g, l]) => `In GW${g}, ${l.length > 3 ? `${l.length} of your players` : names(l)} play${l.length > 1 ? "" : "s"} twice.`).join(" ") : `None of your players has two matches in a gameweek up to GW${G.at(-1)}.`} The advice comes from your own squad and fixtures, and is worked out again when matches are moved or your squad changes.</p>
   <details class="small" style="margin-top:6px"><summary>How is this decided?</summary><p style="margin-top:6px">A chip is worth playing in its best gameweek in sight, if it adds at least ${FPLPlan.BAR} points for your squad. Near the end of the season the best gameweek left is enough. In replays of six past seasons this level did about as well as any other we tried, but seasons differ a lot, so treat it as a guide.</p></details>`;
}

/* ---------- players ---------- */
const range = () => G.filter(g => g >= Math.min(ui.a, ui.b) && g <= Math.max(ui.a, ui.b));
function playersView() {
  return `<div class="wrap" style="padding-top:24px"><h2>Predictions</h2><div class="filters many">
   <label class="field find">Search<input type="search" id="lq" data-ui="lq" value="${esc(ui.lq)}" placeholder="Player or club"></label>${posBtns("lpos")}
   <label class="field">From<select id="a" data-ui="a">${opts(G.map(g => [g, "GW" + g]), ui.a)}</select></label><label class="field">To<select id="b" data-ui="b">${opts(G.map(g => [g, "GW" + g]), ui.b)}</select></label>
   <label class="field">Price<select id="lmax" data-ui="lmax">${opts(prices, ui.lmax)}</select></label><label class="field">Ownership<select id="lown" data-ui="lown">${opts(owns, ui.lown)}</select></label>
   <label class="field">Sort by<select id="lsort" data-ui="lsort">${opts([["pts", "Predicted points"], ["val", "Points per £m"], ["dif", "Differential score"], ["haul", "Chance of a 10+ score"], ["o", "Ownership"], ["c", "Price"], ["tot", "Points so far"]], ui.lsort)}</select></label></div>
   <details class="small muted" style="margin-bottom:12px"><summary style="cursor:pointer;padding:6px 0">What the numbers mean</summary><p style="max-width:90ch">A player tagged “differential” is one of the ${BEST} best in his position over the next 4 gameweeks and owned by under ${ui.dmax}%. Differential score is predicted points × the share of managers who don't own the player. Minutes are what the model expects on average, including the chance of not playing. To correct a player's minutes, open the player. The 10+ chance is for at least one such score in the gameweeks shown.</p></details>
   ${ownMins()}
   <div id="list">${list()}</div></div>${tray()}`;
}
function list() {
  const gws = range(), q = plain(ui.lq), key = sorter(ui.lsort, gws);
  const all = D.players.filter(p => p.s !== "u" && (ui.lpos === "ALL" || p.p === ui.lpos) && p.c <= ui.lmax && p.o <= ui.lown && p.key.includes(q)).sort((a, b) => key(b) - key(a));
  return `<div class="scroll"><table class="tbl stack" style="--w:${gws.length > 5 ? Math.ceil(gws.length / 2) : gws.length}"><thead><tr><th>Player</th><th>Price</th><th>Owned</th><th class="hide-s">So far</th><th>Predicted</th><th>10+ chance</th>${gws.map(g => `<th style="text-align:center">GW${g}</th>`).join("")}<th>Compare</th></tr></thead><tbody>${all.slice(0, shown).map(p => `<tr><td><button class="link" data-info="${p.id}">${p.s !== "a" ? "⚠ " : ""}${esc(p.n)}<small>${esc(p.t)} · ${p.p} ${diff(p)}</small></button></td><td data-l="Price">${f1(p.c)}</td><td data-l="Owned">${f1(p.o)}%</td><td class="hide-s">${p.tot}</td><td class="big">${f1(sum(p, gws))}</td><td data-l="10+ chance">${pct(haul(p, gws))}</td>${gws.map(g => `<td class="h" data-l="GW${g}">${cell(p, g, 1)}</td>`).join("")}<td><input type="checkbox" id="c${p.id}" data-cmp="${p.id}" aria-label="Compare ${esc(p.n)}" style="width:24px;min-height:24px" ${ui.cmp.includes(p.id) ? "checked" : ""}></td></tr>`).join("")}</tbody></table></div>${all.length ? "" : "<p>No player fits these filters.</p>"}${all.length > shown ? `<button data-act="more" style="margin-top:14px">Show more (${all.length - shown} left)</button>` : ""}`;
}
const tray = () => ui.cmp.length ? `<div class="cmp"><div class="wrap"><span>${ui.cmp.map(i => esc(P.get(i).n)).join(", ")}</span><button data-act="compare" ${ui.cmp.length < 2 ? "disabled" : ""}>${ui.cmp.length < 2 ? "Pick one more" : "Compare"}</button><button data-act="clearcmp">Clear</button></div></div>` : "";
const partSum = (p, gws) => D.parts.map((_, i) => gws.reduce((a, g) => a + (p.x[g] || []).reduce((b, x) => b + x[5 + i], 0), 0));
function compare() {
  const ps = ui.cmp.map(i => P.get(i)), gws = range(), parts = ps.map(p => partSum(p, gws)), top = Math.max(...parts.flat());
  const row = (t, f) => `<tr><td style="font:500 15px Archivo,sans-serif">${t}</td>${ps.map((p, i) => `<td>${f(p, i)}</td>`).join("")}</tr>`;
  dlg.innerHTML = `<div class="det"><button class="x" data-act="close">Close</button><h2>Comparison, GW${gws[0]}–${gws.at(-1)}</h2><div class="scroll"><table><thead><tr><th></th>${ps.map(p => `<th style="color:var(--ink);font-weight:600;font-size:16px">${esc(p.n)}<br><span class="muted small">${esc(p.t)} · ${p.p}</span></th>`).join("")}</tr></thead><tbody>
   ${row("Predicted points", p => `<b style="font-size:24px">${f1(sum(p, gws))}</b>`)}${row("Price", p => money(p.c))}${row("Points per £m", p => (sum(p, gws) / p.c).toFixed(2))}${row("Chance of a 10+ score", p => pct(haul(p, gws)))}${row("Blank risk per match", p => pct(blank(p, gws)))}${row("Owned by", p => f1(p.o) + "%")}${row("Points so far", p => p.tot)}${row("xG + xA so far", p => f1(p.xg + p.xa))}
   ${D.parts.map((n, k) => parts.some(x => Math.abs(x[k]) >= .05) ? row("From " + n, (p, i) => `${f1(parts[i][k])}<span class="bk" style="display:block;height:8px"><i class="${parts[i][k] < 0 ? "neg" : ""}" style="width:${Math.abs(parts[i][k]) / top * 100}%"></i></span>`) : "").join("")}
   ${gws.map(g => row("GW" + g, p => cell(p, g))).join("")}</tbody></table></div></div>`; dlg.showModal();
}

/* ---------- player details ---------- */
const ownMins = () => corrected().length ? `<p class="hint" style="margin-top:12px"><span>Using your own minutes for ${corrected().map(i => `<button class="name" data-info="${i}">${esc(P.get(i).n)}</button>`).join(", ")}.</span><button data-act="clearmins">Clear all</button></p>` : "";
/* expected minutes, which you can change when you know more than the planner does */
function minutesBox(p, gw) {
  const k = p.g.findIndex(g => g[0] === gw), z = p.z?.[k], fix = store.mins[p.id] || {}; if (!p.z?.length) return "";
  const first = g => p.g[p.g.findIndex(x => x[0] === g)], was = g => (p.g0 || p.g)[p.g.findIndex(x => x[0] === g)][4];
  return `<h3>Minutes</h3><p class="muted">${z ? `The planner gives a ${z[0]}% chance to start in GW${gw}. ` : ""}If you know better, change the minutes per match here and every page follows.</p>
   <div class="mins">${G.filter(g => p.x[g]).map(g => `<label class="field">GW${g}<input id="min${g}" data-min="${g}" data-id="${p.id}" inputmode="numeric" autocomplete="off" class="${fix[g] !== undefined ? "own" : ""}" value="${first(g)[4]}">${fix[g] !== undefined ? `<small>was ${was(g)}</small>` : ""}</label>`).join("")}</div>
   <div class="row" style="margin-top:10px">${z ? `<button id="mout" data-mins="out" data-id="${p.id}">Out in GW${gw}</button><button id="mstart" data-mins="start" data-id="${p.id}">Starts in GW${gw}</button>` : ""}<button id="mall" data-mins="all" data-id="${p.id}">Starts every week</button>${p.fixed ? `<button data-mins="back" data-id="${p.id}">Back to the planner's minutes</button>` : ""}</div>`;
}
function quickMins(how, id) {
  const p = P.get(id), gw = ui.from, fix = {...store.mins[id]}, full = g => Math.round(p.z[p.g.findIndex(x => x[0] === g)][1]);
  if (how === "out") fix[gw] = 0; if (how === "start") fix[gw] = full(gw); if (how === "all") for (const g of G) if (p.x[g]) fix[g] = full(g);
  setMins(id, how === "back" ? {} : fix);
}
const verdict = v => v[1] < 3 ? "too few matches" : v[5] > .4 ? "strong record" : v[5] < -.4 ? "weak record" : "about usual";
function info(id, stay) {
  const p = P.get(id), gw = ui.from, c = T && cur(), i = c ? c.ids.indexOf(id) : -1, ps = partSum(p, [gw]), top = Math.max(...ps.map(Math.abs), .1), next = G.slice(0, 6), opp = [...new Set(next.flatMap(g => (p.x[g] || []).map(x => x[1])))], vs = opp.map(o => p.vs.find(v => v[0] === o)).filter(Boolean);
  const at = stay ? dlg.scrollTop : 0, focus = stay && dlg.contains(document.activeElement) ? document.activeElement.id : "";
  dlg.innerHTML = `<div class="det"><button class="x" data-act="close">Close</button><h2>${esc(p.n)}</h2><p class="muted">${esc(D.teams[p.t])}, ${POSN[p.p].toLowerCase()}. ${money(p.c)}, owned by ${f1(p.o)}%, ${p.tot} points from ${p.st} starts. ${diff(p)}</p>
   ${p.news ? `<p class="hint" style="margin-top:10px">⚠ ${esc(p.news)}</p>` : ""}
   ${i >= 0 ? `<div class="row" style="margin-top:14px"><button class="go" data-do="out" data-id="${id}">Transfer out in GW${gw}</button><button data-do="swap" data-id="${id}">${i < 11 ? "Move to bench" : "Bring into line-up"}</button>${i < 11 ? `<button data-do="cap" data-id="${id}" ${c.cap === id ? "disabled" : ""}>Captain</button><button data-do="vice" data-id="${id}" ${c.vice === id ? "disabled" : ""}>Vice</button>` : ""}</div>` : ""}
   <h3>Next ${next.length} gameweeks: ${f1(sum(p, next))} points</h3>${cells(p, next)}
   ${minutesBox(p, gw)}
   <h3>Upside and risk</h3><div class="row" style="gap:12px 32px">${[[pct(haul(p, [gw])), `10+ points in GW${gw}`], [pct(haul(p, G.slice(0, 4))), "10+ at least once in 4 GWs"], [pct(blank(p, [gw])), `blank in GW${gw} (2 or fewer)`]].map(x => `<div class="fig"><b>${x[0]}</b>${x[1]}</div>`).join("")}</div>
   ${Math.abs(p.luck) >= 1.5 ? `<p class="muted small" style="margin-top:8px">${p.luck > 0 ? "Unlucky lately: he gets the chances but hasn't finished them. Players like this usually go back to scoring at the rate of their chances, not above it." : "Hot finishing: he has scored more than his chances were worth. Such runs rarely last, but the chances themselves usually do."}</p>` : ""}
   <h3>Where the ${f1(pts(p, gw))} points in GW${gw} come from</h3><div class="bars">${D.parts.map((n, k) => Math.abs(ps[k]) >= .05 ? `<span>${n[0].toUpperCase() + n.slice(1)}</span><span class="bk"><i class="${ps[k] < 0 ? "neg" : ""}" style="width:${Math.abs(ps[k]) / top * 100}%"></i></span><span>${f1(ps[k])}</span>` : "").join("")}</div>
   <h3>Record against upcoming opponents</h3>${vs.length ? `<table><thead><tr><th>Opponent</th><th>Matches</th><th>Points avg</th><th>Goals</th><th>Assists</th></tr></thead><tbody>${vs.map(v => `<tr><td style="font:500 16px Archivo,sans-serif">${esc(D.teams[v[0]] || v[0])}<br><span class="diff">${verdict(v)}</span></td><td>${v[1]}</td><td>${f1(v[2])}</td><td>${v[3]}</td><td>${v[4]}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">No matches of 45+ minutes against them since 2022.</p>`}
   <p class="muted small" style="margin-top:6px">Matches since 2022/23 with 45 minutes or more. Shown for interest: it doesn't change the prediction.</p>
   ${p.last.length ? `<h3>Last ${p.last.length} matches</h3><table><thead><tr><th>Match</th><th>Minutes</th><th>Goals</th><th>xG</th><th>Assists</th><th>Points</th></tr></thead><tbody>${[...p.last].reverse().map(x => `<tr><td style="font:500 16px Archivo,sans-serif">GW${x[0]} ${esc(x[1])} ${x[2] ? "(H)" : "(A)"}</td><td>${x[4]}</td><td>${x[5]}</td><td>${x[6].toFixed(2)}</td><td>${x[7]}</td><td>${x[3]}</td></tr>`).join("")}</tbody></table><p class="muted small" style="margin-top:6px">Together ${p.last.reduce((a, x) => a + x[5], 0)} goals from chances worth ${f1(p.last.reduce((a, x) => a + x[6], 0))} (xG). The prediction follows the chances, because in tests they told more about the next match than the goals did.</p>` : ""}</div>`;
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = at; if (focus) document.getElementById(focus)?.focus();
}

/* ---------- expert tips ---------- */
const TIP = {buy: "Buy", captain: "Captain", hold: "Hold", sell: "Sell", avoid: "Avoid"}, SURE = {manager: "Manager said", reported: "Reported", rumour: "Unconfirmed"};
const day = s => new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", {day: "numeric", month: "short"});
const link = (url, text) => /^https:\/\//.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);
function tipsView() {
  /* a gameweek's tips go at its deadline, even before the page's next hourly update */
  const E = D.expert || {}, open = new Date() < deadline, X = open && E.tips?.gw === G[0] ? E.tips : null, spoken = open ? E.spoken || [] : [], gw = open ? G[0] : G[0] + 1, mine = i => !ui.tmine || (first()?.all || []).includes(i), yours = i => first()?.all.includes(i) ? " · yours" : "", gws = G.slice(0, 4);
  const by = new Map(); for (const t of [...spoken, ...(X?.tips || [])]) if (P.has(t.player) && mine(t.player)) by.set(t.player, [...(by.get(t.player) || []), t]);
  const voices = l => new Set(l.map(t => t.channel || t.who)).size, rows = [...by].sort((a, b) => voices(b[1]) - voices(a[1]) || sum(P.get(b[0]), gws) - sum(P.get(a[0]), gws));
  const news = (X?.news || []).filter(n => P.has(n.player) && mine(n.player)), top = E.top, sources = X ? new Set([...X.tips, ...X.news].map(n => n.url)).size : 0;
  /* until the written team news comes, FPL's own flags for the players most people own */
  const due = new Date(deadline - 864e5), flags = X ? [] : D.players.filter(p => p.s !== "a" && p.s !== "u" && p.news && mine(p.id)).sort((a, b) => b.o - a.o).slice(0, 15);
  const tip = t => `<li><b>${TIP[t.kind]}:</b> ${esc(t.text)} <span class="src">${link(t.url, t.who)}, ${day(t.date)}</span></li>`;
  const name = i => { const p = P.get(i); return `<button class="link" data-info="${i}">${p.s !== "a" ? "⚠ " : ""}${esc(p.n)}<small>${esc(p.t)} · ${p.p} · ${f1(p.o)}% owned${yours(i)}</small></button>`; };
  return `<div class="wrap" style="padding-top:24px"><h2>Expert tips for GW${gw}</h2>
   ${X ? `<p class="muted">Updated ${fmt(new Date(X.updated))} from ${sources} sources, in our own words. New tips come a day before and an hour before each deadline.</p>
   ${X.brief?.length ? `<ul class="brief">${X.brief.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}` : `<p class="muted" style="max-width:68ch">${!open ? `The GW${G[0]} deadline has passed, so its tips are gone. Tips for GW${gw} start to appear after the page's next hourly update.` : `Written tips for GW${gw} come ${new Date() < due ? `a day before the deadline, around ${fmt(due)}` : "soon"}. Until then this page shows what updates every hour: tips from new videos, FPL's injury news and the top managers' squads.`}</p>`}
   ${T ? `<div class="filters"><label class="row"><input type="checkbox" id="tmine" data-ui="tmine" style="min-height:22px;width:22px" ${ui.tmine ? "checked" : ""}>Only my players</label></div>` : ""}</div>
  <div class="wrap two" style="padding-top:0"><section><h2 style="margin-bottom:8px">What they say</h2>${spoken.length ? `<p class="muted" style="margin-bottom:8px">Tips with a time come from what is said in the video, picked out by Google's Gemini. It can mishear, so tap the time to check.</p>` : ""}${rows.map(([i, l]) => `<div class="who"><div class="top">${name(i)}<span>${Object.keys(TIP).map(k => [k, voices(l.filter(t => t.kind === k))]).filter(x => x[1]).map(([k, n]) => `<span class="diff">${TIP[k]} ${n}</span>`).join(" ")}</span><div class="gain">${f1(sum(P.get(i), gws))}<small>our points, ${gws.length} GWs</small></div></div>
    <ul>${l.slice(0, 5).map(tip).join("")}</ul>${l.length > 5 ? `<details><summary>${l.length - 5} more</summary><ul>${l.slice(5).map(tip).join("")}</ul></details>` : ""}</div>`).join("") || `<p class="none">${ui.tmine ? "Nobody mentions your players right now." : `No tips for GW${gw} yet.`}</p>`}</section>
  <section><h2>${X ? "Team news and leaks" : "Injuries and bans"}</h2><p class="muted">${X ? "“Manager said” is a press conference quote. “Unconfirmed” is a leak or rumour." : "From FPL, the most owned players first."}</p>${flags.map(p => `<div class="who"><div class="top">${name(p.id)}</div><p style="margin-top:4px">${esc(p.news)}</p></div>`).join("")}${news.map(n => `<div class="who"><div class="top">${name(n.player)}<span class="diff">${SURE[n.sure]}</span></div><p style="margin-top:4px">${esc(n.text)} <span class="src">${esc(n.who)}, ${link(n.url, n.via || "source")}, ${day(n.date)}</span></p></div>`).join("") || (flags.length ? "" : `<p class="none">No team news${ui.tmine ? " about your players" : ""} right now.</p>`)}
   ${top ? `<h2 style="margin-top:32px">The top ${top.n} managers</h2><p class="muted">Squads of the highest-ranked managers in the world in GW${top.gw}. FPL hides newer moves until the next deadline.</p><div class="scroll"><table style="margin-top:8px"><thead><tr><th>Player</th><th>Top ${top.n}</th><th>Everyone</th><th>Captained</th><th>Bought</th></tr></thead><tbody>${top.players.filter(r => P.has(r[0]) && mine(r[0])).slice(0, 15).map(([i, o, c, b]) => `<tr><td><button class="link" data-info="${i}">${esc(P.get(i).n)}<small>${esc(P.get(i).t)}${yours(i)}</small></button></td><td class="big">${pct(o / top.n)}</td><td>${pct(P.get(i).o / 100)}</td><td>${c || "–"}</td><td>${b || "–"}</td></tr>`).join("")}</tbody></table></div>` : ""}
   ${E.videos?.length ? `<h2 style="margin-top:32px">New videos</h2>${E.videos.map(v => `<div class="week" style="display:block">${link(v.url, v.title).replace("<a ", '<a style="color:inherit;font-weight:600" ')}<p class="src">${esc(v.channel)}, ${day(v.date)}</p></div>`).join("")}` : ""}</section></div>`;
}

/* ---------- fixtures and accuracy ---------- */
function opponents() {
  const word = x => x > 0 ? `${x}% more` : x < 0 ? `${-x}% fewer` : "average", rel = x => Math.round((x - 1) * 100);
  const good = ([a, d]) => { const att = d >= 1.05, def = a <= .95; return att && def ? "attackers and defenders" : att ? "attackers" : def ? "defenders" : a >= 1.05 && d <= .95 ? "avoid" : "neither in particular"; };
  return `<h2 style="margin-top:44px">Who each club is good to face for</h2><p class="muted" style="max-width:68ch">Attack and defence are rated separately from chances and goals, with recent matches counting more. Your attackers want an opponent who concedes a lot; your defenders and keeper want one who scores little.</p>
   <div class="scroll"><table class="tbl foes" style="margin-top:10px;max-width:860px"><thead><tr><th>Opponent</th><th>Goals they concede</th><th>Goals they score</th><th>Good to face for</th></tr></thead><tbody>${Object.entries(D.strength).sort((a, b) => b[1][1] - a[1][1]).map(([t, s]) => `<tr><td style="font:600 16px Archivo,sans-serif">${esc(D.teams[t])}</td><td>${word(rel(s[1]))}</td><td>${word(rel(s[0]))}</td><td style="font:500 15px Archivo,sans-serif">${good(s)}</td></tr>`).join("")}</tbody></table></div>`;
}
function fixturesView() {
  const k = ui.fx === "xg" ? 3 : 4, F = D.fixtures, avg = t => { const v = F[t].map(x => x[k]); return v.reduce((a, b) => a + b, 0); };
  const h = x => k === 3 ? (x - .7) / 1.7 : (x - .1) / .42;
  return `<div class="wrap" style="padding-top:24px"><h2>Whose fixtures to target</h2><p class="muted">Best run at the top, darker is better.</p><div class="filters row"><button data-set="fx" data-v="xg" aria-pressed="${k === 3}">Goals expected (attackers)</button><button data-set="fx" data-v="cs" aria-pressed="${k === 4}">Clean sheet chance (defenders)</button></div>
  <div class="scroll"><table class="tbl runs"><thead><tr><th>Club</th>${G.map(g => `<th style="text-align:center"><span class="gw">GW</span>${g}</th>`).join("")}</tr></thead><tbody>${Object.keys(F).sort((a, b) => avg(b) - avg(a)).map(t => `<tr><td style="font:600 17px Archivo,sans-serif"><span class="full">${esc(D.teams[t])}</span><abbr title="${esc(D.teams[t])}">${esc(t)}</abbr></td>${G.map(g => { const m = F[t].filter(x => x[0] === g); return `<td class="h">${m.map(x => `<span class="cell" style="background:color-mix(in oklab,var(--heat) ${Math.round(Math.max(0, Math.min(1, h(x[k]))) * 78 + 4)}%,var(--card))">${k === 3 ? f1(x[3]) : Math.round(x[4] * 100) + "%"}<small>${esc(x[1])} <span>${x[2] ? "(H)" : "(A)"}</span></small></span>`).join("") || `<span class="cell">–<small>blank</small></span>`}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>${opponents()}</div>`;
}
function accuracyView() {
  const t = Object.entries(D.test), m = t[0][1], top = Math.max(...t.map(x => x[1].top20));
  return `<div class="wrap season" style="padding-top:24px">${seasonView()}<h2 style="margin-top:44px">The model's top 20 picks averaged ${f1(m.top20)} points a week</h2><p class="muted" style="max-width:68ch;margin:6px 0 20px">Tested on this season's finished gameweeks from GW4 on. Each week the model saw only what was known before the deadline.</p>
  <div class="bars" style="max-width:760px">${t.map(([n, x]) => `<span>${esc(n[0].toUpperCase() + n.slice(1))}</span><span class="bk"><i style="width:${x.top20 / top * 100}%"></i></span><span>${f1(x.top20)}</span>`).join("")}</div>
  <h3 style="margin-top:32px">All measures</h3><div class="scroll"><table style="max-width:760px"><thead><tr><th>Method</th><th>Top 20 average</th><th>Average miss</th><th>Ranking quality</th></tr></thead><tbody>${t.map(([n, x]) => `<tr><td style="font:500 16px Archivo,sans-serif">${esc(n[0].toUpperCase() + n.slice(1))}</td><td>${x.top20.toFixed(2)}</td><td>${x.mae.toFixed(2)} points</td><td>${x.rank.toFixed(2)}</td></tr>`).join("")}</tbody></table></div>
  <p class="muted" style="max-width:68ch;margin-top:16px">Ranking quality is 1 for a perfect order and 0 for guessing. Single matches are mostly luck, so even good models stay low: trust totals over several weeks more than one number, and check line-up news before the deadline.</p>
  <p class="muted small" style="max-width:68ch;margin-top:16px">Data: <a href="https://github.com/olbauday/FPL-Core-Insights" style="color:inherit">FPL Core Insights</a> and <a href="https://github.com/vaastav/Fantasy-Premier-League" style="color:inherit">vaastav's FPL history</a>. Not connected to the Premier League.</p></div>`;
}

/* ---------- adding and editing teams ---------- */
const RELAY = window.FPL_RELAY || "", byE = new Map(D.players.map(p => [p.e, p]));
const num = s => +(String(s).match(/entry\/(\d+)/) || String(s).match(/leagues\/(\d+)/) || String(s).trim().match(/^(\d+)$/) || [])[1] || 0;
async function ask(paths) { const out = [];
  for (let i = 0; i < paths.length; i += 20) { const r = await fetch(RELAY + "?" + paths.slice(i, i + 20).map(p => "path=" + encodeURIComponent(p)).join("&")); if (!r.ok) throw Error(r.status); out.push(...await r.json()); }
  return out; }
const bad = x => !x || x.error, down = "FPL isn't answering right now. It often closes for a while around a deadline. Try again in a few minutes.";
const squadOf = (d, price) => d.ids.map(i => ({player: i, pos: P.get(i).p, sell: price(i), captain: i === d.cap, vice: i === d.vice}));
let note = "", busy = false, closed = false, again = 0;
const lateBox = () => `<p class="hint" role="status" style="margin-top:10px"><span>This squad is from before the GW${base(store.active).gw} deadline, so your latest transfers are missing. ${busy ? "Getting the new one…" : closed ? "FPL is closed while it updates, often for an hour or more after a deadline. Your new squad will appear here once FPL opens." : "Your new squad will appear here once FPL shows it."}</span>${RELAY ? `<button data-act="refetch" style="flex:none;white-space:nowrap" ${busy ? "disabled" : ""}>Try now</button>` : ""}</p>`;
/* after a deadline, keep asking for the new squad while the page is open */
function catchUp() { clearTimeout(again); if (!RELAY || !late()) return; if (!document.hidden && !busy) fetchTeam(entryOf(store.active), true); again = setTimeout(catchUp, 3e5); }
async function fetchTeam(text, quiet) {
  const id = num(text); note = ""; if (!id) { note = "That doesn't look like a team ID. It is a number, such as 1234567."; return render(); }
  const site = id === D.entry && !!D.team, k = site ? "site" : "e" + id;
  if (site && base("site").gw >= G[0]) { use("site"); location.hash = "team"; return render(); }
  busy = true; if (!quiet || view() === "team") render(); const last = G[0] - 1;
  try {
    const [who, history, transfers, picks, before] = await ask([`entry/${id}/`, `entry/${id}/history/`, `entry/${id}/transfers/`, `entry/${id}/event/${last}/picks/`, `entry/${id}/event/${Math.max(1, last - 1)}/picks/`]);
    if (who?.error === 404) note = `FPL has no team with the ID ${id}.`;
    else if (bad(who) || bad(history) || bad(transfers)) note = down;
    else if (bad(picks)) note = picks?.error === 404 ? "FPL hasn't published a squad for this team yet. Add it by hand below." : down;
    else {
      const used = picks.active_chip === "freehit" && !bad(before) ? before : picks;      // a free hit squad goes back
      const team = FPLTeam.fromApi({picks: used, latest: picks, history, transfers}, (e, k) => byE.get(e) || {id: -e, c: 4}, G[0]);
      team.squad.forEach((p, i) => p.pos = POS[used.picks[i].element_type - 1]);
      const added = !store.teams[k]; store.teams[k] = site ? {...store.teams[k], newer: team} : {...store.teams[k], name: who.name, entry: id, team}; busy = closed = false;
      if (quiet && store.active !== k) return save();       // you have moved on to another team
      use(k); if (added) touched(); if (!quiet) location.hash = "team"; return render();
    }
  } catch { note = down; }
  busy = false; closed = note === down; if (quiet || store.active === k) note = ""; if (!quiet || view() === "team") render();
}
let build = {ids: [], sell: {}, name: "My team", bank: "0", free: "1", chip: "", q: "", edit: false};
function startBuild(edit) { note = ""; build = edit && T ? {ids: [...orig], sell: Object.fromEntries(sell), name: nameOf(store.active), bank: f1(T.bank), free: String(T.free_transfers), chip: FPLPlan.key(T.chip) || "", q: "", edit: true} : {ids: [], sell: {}, name: "My team", bank: "0", free: "1", chip: "", q: "", edit: false}; }
const full = k => build.ids.filter(i => P.get(i).p === k).length >= NEED[k];
function found() { const q = plain(build.q); if (q.length < 2) return `<p class="muted small">Type at least two letters of a player or club.</p>`;
  const l = D.players.filter(p => p.key.includes(q) && !build.ids.includes(p.id) && !full(p.p)).sort((a, b) => b.o - a.o).slice(0, 8);
  return l.map(p => `<button class="pick" data-addp="${p.id}"><span><b>${esc(p.n)}</b><small>${esc(p.t)} · ${p.p}</small></span><span class="num">${f1(p.c)}</span><span>Add</span></button>`).join("") || `<p>Nobody to add with that name. That position may be full already.</p>`; }
function saveBuild() {
  const b = build, amount = s => parseFloat(String(s).replace(",", ".")), bank = amount(b.bank), free = Math.round(amount(b.free)), clubs = {}; b.ids.forEach(i => { const t = P.get(i).t; clubs[t] = (clubs[t] || 0) + 1; });
  const many = Object.keys(clubs).find(t => t !== "?" && clubs[t] > 3), odd = b.ids.find(i => !(amount(b.sell[i] ?? P.get(i).c) > 0));
  note = b.ids.length < 15 ? `Add ${15 - b.ids.length} more ${b.ids.length === 14 ? "player" : "players"} first.` : many ? `You have ${clubs[many]} players from ${D.teams[many]}. FPL allows three.` : odd ? `Check the selling price of ${P.get(odd).n}.` : !(bank >= 0) ? "Check the money in the bank." : !(free >= 0 && free <= 5) ? "Free transfers must be between 0 and 5." : "";
  if (note) return;
  const same = b.edit && orig.every(i => b.ids.includes(i)), order = same ? {ids: orig, cap: T.squad.find(p => p.captain)?.player, vice: T.squad.find(p => p.vice)?.player} : lineup(b.ids, G[0]);
  const team = {gw: G[0], bank, free_transfers: free, chip: b.chip || null, played: b.edit ? T.played : [], source: b.edit && entryOf(store.active) ? "FPL, with your own changes" : "you, added by hand", squad: squadOf(order, i => Math.round(amount(b.sell[i] ?? P.get(i).c) * 10) / 10)};
  const name = b.name.trim().slice(0, 40) || "My team";
  if (b.edit) { if (store.active !== "site") store.teams[store.active].name = name; correct(team); }
  else { const k = "m" + Date.now(); store.teams[k] = {name, team}; use(k); touched(); }
  location.hash = "team";
}
function removeTeam() { touched(); delete store.teams[store.active]; const next = Object.keys(store.teams)[0]; T = draft = null; store.active = null; if (next) use(next); else save(); location.hash = "team"; }
const byId = () => RELAY ? `<h3>With your FPL team ID</h3><p class="muted">Open your team's Points page on the FPL website. The ID is the number after “entry” in the address. You can also paste the whole address here.</p>
  <div class="row" style="margin-top:10px"><input id="entry" aria-label="FPL team ID" placeholder="Team ID or address" inputmode="url" style="flex:0 1 300px"><button class="go" data-act="byid" ${busy ? "disabled" : ""}>${busy ? "Getting your team…" : "Get my team"}</button></div>` : "";
const noteBox = () => note ? `<p class="hint" role="alert" style="margin-top:14px">${esc(note)}</p>` : "";
function welcome() { return `<div class="wrap setup"><h2>Whose team do you want to plan?</h2><p class="muted" style="max-width:68ch">Your team is saved in this browser, and online only if you turn on syncing. Nothing here can change your real FPL team.</p>${byId()}${noteBox()}
  <h3>${RELAY ? "Or another way" : "Pick one"}</h3><div class="row" style="margin-top:10px"><button data-act="add" ${RELAY ? "" : `class="go"`}>Add my team by hand</button>${D.team ? `<button data-act="site">Look around with ${esc(siteName)}</button>` : ""}</div>${Sync.codeBox()}${Sync.noteBox()}</div>`; }
function setupView() {
  const b = build, field = (k, t, x = "") => `<label class="field">${t}<input data-b="${k}" id="b-${k}" value="${esc(b[k])}" ${x}></label>`, spent = b.ids.length;
  return `<div class="wrap setup"><h2>${b.edit ? "Edit " + esc(b.name) : "Add a team"}</h2>${b.edit ? `<p class="muted">Use this when FPL doesn't show your latest squad yet.</p>` : byId() + `<h3>By hand</h3>`}
   <div class="filters short">${b.edit && store.active === "site" ? "" : field("name", "Name", 'maxlength="40" style="width:220px"')}${field("bank", "In the bank, £m", 'inputmode="decimal"')}${field("free", "Free transfers", 'inputmode="numeric"')}<label class="field">Chip in GW${G[0]}<select data-b="chip" id="b-chip">${opts([["", "None"], ...Object.entries(FPLPlan.CHIPS)], b.chip)}</select></label></div>
   ${spent < 15 ? `<label class="field">Add a player (${spent} of 15 so far)<input type="search" id="b-q" data-b="q" value="${esc(b.q)}" placeholder="Player or club" autocomplete="off"></label><div id="found" style="margin-top:6px">${found()}</div>` : ""}
   ${POS.map(k => `<h3>${POSN[k]}s, ${b.ids.filter(i => P.get(i).p === k).length} of ${NEED[k]}</h3>${b.ids.map(i => P.get(i)).filter(p => p.p === k).map(p => `<div class="slot"><span><b>${esc(p.n)}</b><small>${esc(p.t)} · price now ${money(p.c)}</small></span><input data-sell="${p.id}" id="s${p.id}" inputmode="decimal" aria-label="Selling price of ${esc(p.n)}, £m" value="${esc(b.sell[p.id] ?? f1(p.c))}"><button data-drop="${p.id}" aria-label="Remove ${esc(p.n)}">Remove</button></div>`).join("")}`).join("")}
   <p class="muted small" style="margin-top:14px">The number next to each player is what you would get for selling them. FPL shows it on your Transfers page. It matters only if a player's price has changed since you bought them.</p>
   ${noteBox()}<div class="row" style="margin-top:14px"><button class="go" data-act="savebuild">Save team</button>${b.edit && store.active !== "site" ? `<button data-act="remove">Remove this team</button>` : ""}</div></div>`;
}
/* five groups in the menu. The pages of the open group show in a second row. Live and mini-leagues need the relay. */
const MENU = [["Home", [["week"]]], ["My team", [["team", "Pitch"], ["transfers", "Transfers"], ...(window.FPL_SYNC ? [["devices", "Sync and alerts"]] : [])]], ["Live", RELAY ? [["live"]] : []],
  ["Players", [["players", "Predictions"], ["fixtures", "Fixtures"], ["tips", "Expert tips"]]], ["League", [...(RELAY ? [["league", "Mini-league"], ["paper", "Newspaper"], ["awards", "Awards"]] : []), ["accuracy", "Season"]]]].filter(m => m[1].length);
function menu() {
  const v = view(), group = MENU.find(m => m[1].some(p => p[0] === v)), here = (on, kind) => on ? ` aria-current="${kind}"` : "";
  $("#nav").innerHTML = MENU.map(m => `<a href="#${m[1][0][0]}"${here(m === group, group?.[1].length > 1 ? "true" : "page")}>${m[0]}</a>`).join("");
  $("#sub").hidden = !(group?.[1].length > 1); $("#sub").innerHTML = group?.[1].length > 1 ? `<nav class="wrap" aria-label="${group[0]}">${group[1].map(([k, t]) => `<a href="#${k}"${here(k === v, "page")}>${t}</a>`).join("")}</nav>` : "";
  $("#dl").hidden = v === "week" && !!T;      // the front page says it on the cover
}
function header() { const keys = [...(D.team ? ["site"] : []), ...Object.keys(store.teams).filter(k => k !== "site")]; $("#whobox").hidden = !T; menu();
  $("#who").innerHTML = opts([...keys.map(k => [k, nameOf(k)]), ["+", "Add a team…"]], store.active); }

/* ---------- mini-league ---------- */
const MOST = 100;        // the league menus leave out bigger leagues, such as your country
/* FPL sends 50 managers at a time. Leagues of up to 100 are read whole, and bigger ones give their top 50. */
async function standings(id) {
  const page = n => `leagues-classic/${id}/standings/?page_standings=${n}`, [one] = await ask([page(1)]); if (bad(one) || !one.standings.has_next) return one;
  const [two] = await ask([page(2)]); if (!bad(two) && !two.standings.has_next) one.standings = {...two.standings, results: [...one.standings.results, ...two.standings.results]};
  return one;
}
let L = null, mine = {}, asked = {};           // names and squads of other managers stay in memory only
async function loadLeague(text) {
  const id = num(text); if (!id) { L = {error: "That doesn't look like a league ID or address."}; return render(); }
  const gw = G[0] - 1, me = entryOf(store.active); store.teams[store.active].league = id; save(); const job = L = {id, busy: true}; render();
  try {
    const table = await standings(id);
    if (bad(table)) L = {id, error: table?.error === 404 ? `FPL has no classic league with the ID ${id}. Head-to-head leagues don't work here.` : down};
    else {
      const rows = table.standings.results, got = await ask(rows.map(r => `entry/${r.entry}/event/${gw}/picks/`));
      const fh = rows.filter((r, i) => got[i]?.active_chip === "freehit"), back = fh.length && gw > 1 ? await ask(fh.map(r => `entry/${r.entry}/event/${gw - 1}/picks/`)) : [];
      const all = rows.map((r, i) => { const played = got[i], own = back[fh.indexOf(r)], now = own && !bad(own) ? own : played; if (bad(played)) return null;
        const code = x => byE.get(x.element)?.id; return {entry: r.entry, team: r.entry_name, name: r.player_name, rank: r.rank, total: r.total, gw: r.event_total, chip: played.active_chip, ids: now.picks.map(code).filter(Boolean), cap: code(played.picks.find(x => x.is_captain) || {})}; }).filter(Boolean);
      if (L !== job) return;
      L = {id, name: table.league.name, more: table.standings.has_next, gone: rows.length - all.length, me: all.find(r => r.entry === me), rivals: all.filter(r => r.entry !== me), gw};
      if (!all.length) L = {id, error: down};
    }
  } catch { if (L === job) L = {id, error: down}; }
  if (view() === "league") render();
}
async function myLeagues() { const me = entryOf(store.active); if (!RELAY || !me || asked[me]) return; asked[me] = 1;
  try { const [w] = await ask([`entry/${me}/`]); if (bad(w)) { delete asked[me]; return; } mine[me] = w.leagues.classic.filter(l => l.rank_count <= MOST).sort((a, b) => (b.league_type === "x") - (a.league_type === "x") || a.rank_count - b.rank_count).map(l => [l.id, `${l.name} (${l.rank_count?.toLocaleString("en-GB") ?? "?"})`]); if (["league", "paper", "awards"].includes(view())) render(); if (view() === "live") { render(); Live.league(); } } catch { delete asked[me]; } }
const CHIP = FPLPlan.CHIPS;
function leagueView() {
  if (!T) return welcome();
  if (!RELAY) return `<div class="wrap" style="padding-top:24px"><h2>Mini-league</h2><p class="muted">Comparing with a mini-league isn't switched on yet.</p></div>`;
  myLeagues(); const me = entryOf(store.active), list = mine[me] || [], saved = store.teams[store.active].league; if (!L && saved) { setTimeout(() => loadLeague(saved)); }
  const head = `<h2>${L?.name ? esc(L.name) : "Mini-league"}</h2><div class="filters">${list.length ? `<label class="field">Your leagues<select id="mylg" style="max-width:320px">${opts([["", "Choose a league"], ...list], L?.id ?? "")}</select></label>` : ""}<label class="field">Any other league<input id="lid" placeholder="League ID or address" style="width:210px"></label><button data-act="loadleague">Compare</button></div>`;
  if (!L || L.busy || L.error) return `<div class="wrap" style="padding-top:24px">${head}${L?.busy ? `<p role="status">Getting the squads in this league…</p>` : L?.error ? `<p class="hint">${esc(L.error)}</p>` : `<p class="muted">Pick a league to see what the others own and where you differ. The league ID is the number after “leagues” in its address on the FPL website.</p>`}</div>`;
  const R = L.rivals, n = R.length, gws = G.slice(0, 4), have = new Set(first().all), count = new Map(), caps = new Map();
  if (!n) return `<div class="wrap" style="padding-top:24px">${head}<p>Nobody else in this league has a squad to compare with.</p></div>`;
  R.forEach(r => { r.ids.forEach(i => count.set(i, (count.get(i) || 0) + 1)); caps.set(r.cap, (caps.get(r.cap) || 0) + 1); });
  const own = i => count.get(i) || 0, x = i => sum(P.get(i), gws), next = ids => bestXI(ids, G[0], null).total;
  const edge = [...have].filter(i => own(i) / n < .5).sort((a, b) => x(b) * (1 - own(b) / n) - x(a) * (1 - own(a) / n)).slice(0, 8), risk = [...count.keys()].filter(i => !have.has(i)).sort((a, b) => own(b) * x(b) - own(a) * x(a)).slice(0, 12);
  const table = l => `<div class="scroll"><table style="margin-top:8px"><thead><tr><th>Player</th><th>Owned by</th><th>Captained</th><th>Points, ${gws.length} GWs</th></tr></thead><tbody>${l.map(i => `<tr><td><button class="link" data-info="${i}">${P.get(i).s !== "a" ? "⚠ " : ""}${esc(P.get(i).n)}<small>${esc(P.get(i).t)} · ${money(P.get(i).c)}</small></button></td><td class="big">${own(i)}<span class="muted" style="font-size:16px"> of ${n}</span></td><td>${caps.get(i) || "–"}</td><td>${f1(x(i))}</td></tr>`).join("")}</tbody></table></div>`;
  const rows = [...R, ...(L.me ? [L.me] : [])].sort((a, b) => a.rank - b.rank);
  return `<div class="wrap" style="padding-top:24px">${head}<p class="muted">Compared with ${n} ${n === 1 ? "manager" : "managers"}, using their GW${L.gw} squads. FPL hides newer transfers until the next deadline. Your side includes the changes you are trying in My team.${L.more ? " This league is large, so only its top 50 are included." : ""}${L.gone ? ` ${L.gone} without a squad left out.` : ""}</p><p style="margin-top:8px"><b>Captains in GW${L.gw}:</b> ${[...caps].filter(c => P.has(c[0])).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([i, k]) => `${esc(P.get(i).n)} ${k}`).join(", ")}</p></div>
  <div class="wrap two"><section><h2>What they have and you don't</h2><p class="muted">These hurt you most when they score.</p>${risk.length ? table(risk) : `<p class="none">You own everyone they own.</p>`}<h2 style="margin-top:32px">Your edge</h2><p class="muted">You own them and at least half of the others don't, so their points move you up.</p>${edge.length ? table(edge) : `<p class="none">Most of the others own your whole squad.</p>`}</section>
  <section><h2>Managers</h2><p class="muted">Tap one to compare squads. Predicted is their best line-up in GW${G[0]}, without transfers or chips.</p><div class="scroll"><table style="margin-top:8px"><thead><tr><th>Team</th><th>Total</th><th>Same players</th><th>Predicted</th></tr></thead><tbody>${rows.map(r => r === L.me ? `<tr class="you"><td><span style="font:600 17px/1.2 Archivo,sans-serif;padding:0 4px">${r.rank}. You</span></td><td>${r.total}</td><td>–</td><td>${f1(next(first().all))}</td></tr>` : `<tr><td><button class="link" data-rival="${r.entry}">${r.rank}. ${esc(r.team)}<small>${esc(r.name)}${r.chip ? " · " + (CHIP[r.chip] || esc(r.chip)) : ""}</small></button></td><td>${r.total}</td><td>${r.ids.filter(i => have.has(i)).length} of 15</td><td>${f1(next(r.ids))}</td></tr>`).join("")}</tbody></table></div></section></div>`;
}
function rival(entry) {
  const r = L.rivals.find(r => r.entry === entry), gws = G.slice(0, 4), x = p => sum(p, gws), sort = l => l.map(i => P.get(i)).sort((a, b) => POS.indexOf(a.p) - POS.indexOf(b.p) || x(b) - x(a));
  const only = sort(first().all.filter(i => !r.ids.includes(i))), theirs = sort(r.ids.filter(i => !first().all.includes(i))), both = sort(r.ids.filter(i => first().all.includes(i)));
  const col = (t, l) => `<div><h3>${t}</h3>${l.map(p => `<div class="slot" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(p.n)}</b><small>${esc(p.t)} · ${p.p}${p.id === r.cap ? " · their captain" : ""}</small></span><span style="font:600 18px var(--cond)">${f1(x(p))}</span></div>`).join("") || `<p class="muted">Nobody</p>`}<p style="border-top:1px solid var(--line);padding-top:6px"><b>${f1(l.reduce((a, p) => a + x(p), 0))}</b> together</p></div>`;
  dlg.innerHTML = `<div class="det"><button class="x" data-act="close">Close</button><h2>You and ${esc(r.team)}</h2><p class="muted">${esc(r.name)}. Predicted points over ${gws.length} gameweeks, whole squad counted.</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:24px">${col("Only you", only)}${col("Only them", theirs)}</div><h3>You both have</h3><p>${both.map(p => esc(p.n)).join(", ") || "Nobody"}</p></div>`;
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}

/* ---------- saved predictions ---------- */
/* {gameweek: {saved, predicted, players: {FPL number: [predicted, points, minutes]}}}, see fpl/saved.py */
let past = null;
async function savedWeeks(need) { if (!past?.[need]) try { const r = await fetch("saved.json", {cache: "no-cache"}); if (r.ok) past = await r.json(); } catch {} return past; }

/* ---------- your season ---------- */
let S = null;            // {entry, busy, error, r: FPLSeason.review()}
async function loadSeason(entry) {
  const job = S = {entry, busy: true};
  try {
    const weeks = await savedWeeks(G[0] - 1), gws = Object.keys(weeks || {}).map(Number); if (!gws.length) throw 0;
    const [moves, ...got] = await ask([`entry/${entry}/transfers/`, ...gws.map(g => `entry/${entry}/event/${g}/picks/`)]); if (bad(moves) || got.every(bad)) throw 0;
    job.r = FPLSeason.review(weeks, Object.fromEntries(gws.map((g, i) => [g, got[i]]).filter(x => !bad(x[1]))), moves);
  } catch { job.error = down; }
  job.busy = false; if (S === job && view() === "accuracy") render();
}
const signed = x => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x), good = x => `<span class="${x > 0 ? "up" : x < 0 ? "dn" : "muted"}">${x ? signed(x) : "0"}</span>`;
function seasonView() {
  const entry = store.active && entryOf(store.active), wrap = x => `<section><h2>Your season</h2>${x}</section>`;
  if (!RELAY || !entry) return wrap(`<p class="muted">Add your team with its FPL ID to compare your choices with the planner's.</p>`);
  if (S?.entry !== entry) setTimeout(() => S?.entry !== entry && loadSeason(entry));
  if (S?.entry !== entry || S.busy) return wrap(`<p role="status">Going through your gameweeks…</p>`);
  if (S.error) return wrap(`<p class="hint">${esc(S.error)}</p>`);
  const r = S.r, d = r.you - r.planner, n = e => esc(byE.get(e)?.n ?? "a former player"), list = l => l.length > 3 ? `${l.length} players` : l.map(n).join(", "), t = r.rows.filter(x => x.transfers && !["wildcard", "freehit"].includes(x.chip)).sort((a, b) => b.transfers.net - a.transfers.net);
  if (!r.rated) return wrap(`<p class="muted">There is no finished gameweek to compare yet.</p>`);
  const deal = x => `<b>${signed(x.transfers.net) || "0"}</b> in GW${x.gw}: ${list(x.transfers.in)} in, ${list(x.transfers.out)} out`;
  return wrap(`<p style="font-size:19px;max-width:60ch;margin:4px 0 14px">${d ? `Your line-ups and captains gave you <b>${Math.abs(d)} points ${d > 0 ? "more" : "less"}</b> than the planner's picks from the same squads would have.` : "Your line-ups and captains gave you exactly as many points as the planner's picks would have."}</p>
   <div class="bar"><div class="fig"><b>${r.you}</b>your points, ${r.rated} GWs</div><div class="fig"><b>${r.planner}</b>with the planner's picks</div><div class="fig"><b>${Math.round(r.predicted)}</b>predicted for your team</div><div class="fig"><b>${signed(r.captain) || "0"}</b>from your captains</div><div class="fig"><b>${signed(r.lineup) || "0"}</b>from your line-ups</div><div class="fig"><b>${signed(r.transfers) || "0"}</b>from transfers</div></div>
   ${t.length ? `<p>Best transfers: ${deal(t[0])}.</p>${t.length > 1 ? `<p>Worst: ${deal(t.at(-1))}.</p>` : ""}` : ""}
   <div class="scroll"><table style="margin-top:14px"><thead><tr><th>Gameweek</th><th>You</th><th class="hide-s">Planner</th><th>Captain</th><th>Line-up</th><th>Transfers</th></tr></thead><tbody>${[...r.rows].reverse().map(x => `<tr><td><b>GW${x.gw}</b>${x.chip ? ` <span class="diff">${CHIP[x.chip] || esc(x.chip)}</span>` : ""}</td><td>${x.points}</td>${x.planner == null ? `<td class="muted hide-s">–</td><td class="muted">–</td><td class="muted">–</td>` : `<td class="hide-s">${x.planner}</td><td>${good(x.captain)}<small>${n(x.cap)}${x.cap !== x.plannerCap ? `, not ${n(x.plannerCap)}` : ""}</small></td><td>${good(x.lineup)}</td>`}<td>${x.transfers ? `${good(x.transfers.net)}<small>${list(x.transfers.in)}</small>` : `<span class="muted">–</span>`}</td></tr>`).join("")}</tbody></table></div>
   ${r.rows.some(x => x.gw === G[0] - 1) ? "" : `<p class="small" style="margin-top:12px">GW${G[0] - 1} is added once its last match is over.</p>`}
   <p class="muted small" style="max-width:76ch;margin-top:12px">Captain and line-up: your points minus what the planner's choice from your squad would have scored, with the same chip and automatic substitutions. Transfers: what the new players scored minus the ones you sold, over ${FPLSeason.AHEAD} gameweeks or as many as have been played, hits taken off. A free hit counts one gameweek. ${r.rows.some(x => x.saved) ? "From GW20 on, predictions are the ones saved before the deadline. Earlier ones were worked out afterwards from what was known then." : "These predictions were worked out afterwards from what was known at each deadline. From GW20 on they are saved before it."}</p>`);
}

/* ---------- live ---------- */
const shared = {esc, byE, ask, standings, most: MOST, shirt, down, clubs: D.clubs || {}, club: t => D.teams[t] || t, open: () => view() === "live", predicted: async gw => { const w = (await savedWeeks(gw))?.[gw]; return w?.predicted ? Object.fromEntries(Object.entries(w.players).map(([e, v]) => [e, v[0] || 0])) : null; }, render: () => render(), entry: () => store.active && entryOf(store.active), name: () => nameOf(store.active),
  leagues() { myLeagues(); return mine[entryOf(store.active)]; },
  league() { const l = mine[entryOf(store.active)] || []; const last = store.teams[store.active].league; return l.some(x => x[0] === last) ? last : l[0]?.[0]; },      // the one chosen last, or your smallest
  setLeague(id) { store.teams[store.active].league = id; L = null; save(); },
  dialog(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }};
const Live = FPLLiveView(shared), Paper = FPLPaperView({...shared, colours, savedWeeks, gw: G[0] - 1, view: () => view()});
const paperView = () => !T ? welcome() : Paper.view();
const liveView = () => !T ? welcome() : Live.view();

/* ---------- the same plan on all devices, and alerts ---------- */
const Sync = FPLSync({store, url: window.FPL_SYNC, esc, save, name: nameOf, open: () => view() === "devices", render: () => render(),
  go(k) { use(k); location.hash = "team"; },
  /* plans arrived from another device */
  changed() { Object.assign(ui, {keep: store.ui.keep.filter(i => P.has(i))}); for (const p of D.players) if (p.fixed || store.mins[p.id]) FPLMinutes.apply(p, store.mins[p.id]); minsChanged();
    if (store.active && (store.active === "site" || store.teams[store.active])) use(store.active); else { const k = Object.keys(store.teams)[0]; T = draft = null; store.active = null; if (k) use(k); else save(); }
    if (dlg.open) dlg.close(); render(); },
  /* who to warn about, and what the reminder says: the squad after this gameweek's planned transfers */
  watch() { const w = T && first(); if (!w || T.gw !== G[0]) return null; const n = i => P.get(i)?.n ?? "?", spare = w.moves.map(m => `${n(m[0])} to ${n(m[1])}`);
    return {team: store.active, gw: G[0], entry: entryOf(store.active) || null, ids: w.all.map(i => P.get(i)?.e).filter(Boolean), note: `${spare.length ? `Your plan: ${spare.slice(0, 4).join(", ")}${spare.length > 4 ? ` and ${spare.length - 4} more` : ""}.` : "No transfers planned."}${w.chip ? ` ${FPLPlan.CHIPS[w.chip]}.` : ""} Captain ${n(w.cap)}.`}; }});

/* ---------- wiring ---------- */
const views = {week: weekView, team: teamView, live: liveView, setup: setupView, league: leagueView, transfers: transfersView, players: playersView, tips: tipsView, fixtures: fixturesView, accuracy: accuracyView, paper: paperView, awards: paperView, devices: () => window.FPL_SYNC ? Sync.view() : teamView()};
const view = () => views[location.hash.slice(1)] ? location.hash.slice(1) : T ? "week" : "team";
function render() { header(); const v = view(), id = document.activeElement?.id; main.innerHTML = views[v]();
  if (id) document.getElementById(id)?.focus({preventScroll: true});
  for (const e of document.querySelectorAll(".weeks [aria-pressed=true]")) { const b = e.parentNode; b.scrollLeft = e.offsetLeft - b.offsetLeft - (b.clientWidth - e.offsetWidth) / 2; }      // phones: keep the open one in sight
  backButton(); if (v === "week") autoSolve(); }
const acts = {
  site() { use("site"); }, solve: () => solve(), edit() { startBuild(true); location.hash = "setup"; }, add() { startBuild(false); location.hash = "setup"; },
  keepreal() { const c = first(), any = FPLPlan.unlimited(c.chip); correct({...T, gw: G[0], chip: c.chip, bank: Math.max(0, c.bank), free_transfers: any ? c.free : Math.max(0, c.free - c.moves.length), source: "FPL, with your own changes", squad: squadOf(c, c.worth).map(x => ({...x, paid: orig.includes(x.player) ? paid.get(x.player) : P.get(x.player).c}))}); },
  usePlan, chipweeks: compareChips,
  refetch() { fetchTeam(entryOf(store.active)); }, savebuild: saveBuild, remove: removeTeam, loadleague() { loadLeague($("#lid").value); },
  cancel() { sel = null; swapping = false; },
  undo() { touched(); draft = JSON.parse(undo.pop()); lost = []; sync(); sel = null; swapping = false; }, more() { shown += 60; }, clearcmp() { ui.cmp = []; },
  clearmins() { for (const i of corrected()) FPLMinutes.apply(P.get(i)); store.mins = {}; minsChanged(); Sync.touch("mins"); },
  reset() { change(() => { draft = fresh(); }); },
  best() { change(() => { const l = lineup(cur().all, ui.from); setLine(w => Object.assign(w, {line: l.ids, cap: l.cap, vice: l.vice})); }); },
};
const toast = t => { const h = document.createElement("p"); h.className = "hint"; h.setAttribute("role", "status"); h.textContent = t; $("#picks .hint")?.remove(); $("#picks").prepend(h); };
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) { if (e.target === dlg) dlg.close(); return; } const d = b.dataset;
  if (d.act === "close") return dlg.close(); if (d.act === "compare") return compare(); if (Live.click(d) || Paper.click(d) || Sync.click(d)) return;
  if (d.act === "byid") return fetchTeam($("#entry").value);
  if (d.drop) { build.ids = build.ids.filter(i => i !== +d.drop); return render(); }
  if (d.addp) { build.ids.push(+d.addp); build.q = ""; return render(); }
  if (d.rival) return rival(+d.rival);
  if (d.act) { acts[d.act](); save(); return render(); }
  if (d.set) { ui[d.set] = d.v; shown = 40; save(); return render(); }
  if (d.info) return info(+d.info);
  if (d.mins) return quickMins(d.mins, +d.id);
  if (d.gw) { ui.from = +d.gw; sel = null; swapping = false; save(); return render(); }
  if (d.drops) return change(() => { const w = week(); w.moves = w.moves.filter(m => m[0] !== +d.drops); });
  if (d.chip) { ui.from = G[0]; return change(() => { week(G[0]).chip = d.chip; }); }
  if (d.keep) { const i = +d.keep; ui.keep = ui.keep.includes(i) ? ui.keep.filter(x => x !== i) : [...ui.keep, i]; Sync.touch("keep"); save(); return render(); }
  if (d.pl) { const i = +d.pl; if (!swapping) return info(i); if (i === sel || !canSwap(sel, i)) return;
    return change(() => setLine(w => { const l = w.line, x = l.indexOf(sel), y = l.indexOf(i); [l[x], l[y]] = [l[y], l[x]];
      const xi = l.slice(0, 11), byPts = xi.filter(j => j !== w.cap && j !== w.vice).sort((m, n) => pts(P.get(n), ui.from) - pts(P.get(m), ui.from));
      if (!xi.includes(w.cap)) { w.cap = w.vice; w.vice = byPts[0]; } if (!xi.includes(w.vice)) w.vice = byPts[0]; })); }
  if (d.do) { const i = +d.id; dlg.close(); const moved = view() !== "team"; if (moved) location.hash = "team";
    if (d.do === "cap") return change(() => setLine(w => { if (w.vice === i) w.vice = w.cap; w.cap = i; })); if (d.do === "vice") return change(() => setLine(w => { if (w.cap === i) w.cap = w.vice; w.vice = i; }));
    sel = i; swapping = d.do === "swap"; ui.q = ""; ui.max = 16; if (!moved) render(); return; }      // a new page draws itself
  if (d.pick) { const n = +d.pick; if (!sel || swapping) return info(n); const ids = cur().all.map(i => i === sel ? n : i);
    if (!clubOK(ids)) return toast(`That would be a fourth player from ${D.teams[P.get(n).t]}. The limit is three.`); return change(() => transfer(ui.from, sel, n)); }
  if (d.move) { const m = moves[+d.move]; ui.from = G[0]; change(() => m.o.forEach((o, k) => { const n = m.n.filter(p => p.p === o.p)[m.o.slice(0, k).filter(q => q.p === o.p).length]; transfer(G[0], o.id, n.id); })); location.hash = "team"; }
});
document.addEventListener("input", e => { const el = e.target, k = el.dataset.ui; if (Sync.input(el)) return; if (el.dataset.cmp) { const i = +el.dataset.cmp; ui.cmp = el.checked ? [...ui.cmp, i].slice(-3) : ui.cmp.filter(x => x !== i); save(); return render(); }
  if (el.dataset.b) { build[el.dataset.b] = el.value; if (el.dataset.b === "q") $("#found").innerHTML = found(); return; }
  if (el.dataset.sell) { build.sell[el.dataset.sell] = el.value; return; }
  if (el.id === "chip") return change(() => { week().chip = el.value || null; });
  if (el.id === "mylg") return el.value && loadLeague(el.value);
  if (el.id === "who") { if (el.value === "+") { startBuild(false); location.hash = "setup"; } else { use(el.value); closed = false; catchUp(); if (view() === "setup") location.hash = "team"; else render(); } return; }
  if (!k) return; ui[k] = el.type === "checkbox" ? el.checked : typeof ui[k] === "number" ? +el.value : el.value; shown = 40; save();
  if (k === "q") $("#picks").innerHTML = picks(); else if (k === "lq") $("#list").innerHTML = list(); else { const y = el.getBoundingClientRect().top; render(); const now = document.getElementById(el.id); if (now) scrollBy(0, now.getBoundingClientRect().top - y); } });      // what you just changed stays where it was
document.addEventListener("change", e => { const el = e.target, g = el.dataset.min; if (!g) return; const i = +el.dataset.id, n = FPLMinutes.read(el.value), fix = {...store.mins[i]};
  if (n === null) delete fix[g]; else fix[g] = n; setTimeout(() => setMins(i, fix)); });
addEventListener("hashchange", () => { scrollTo(0, 0); render(); if (view() === "live") Live.start(); });
$("#dl").innerHTML = `GW${G[0]} deadline <b>${fmt(deadline)}</b>. Updated ${fmt(new Date(D.updated))}${D.live ? "" : ", with prices and injuries from the daily copy"}.`;
if (store.active) use(store.active);
render();
if (Date.now() - new Date(D.updated) > 3 * 36e5) $("#dl").insertAdjacentHTML("beforeend", " <b>The hourly update is late</b>, so check the latest injuries in FPL.");
/* An open page keeps running the old code, so look now and then whether a newer version is online */
async function newer() { if (document.hidden || !D.code) return; try { const r = await fetch("version.json", {cache: "no-cache"}), v = r.ok && await r.json(); if (v && v.code !== D.code) $("#newer").hidden = false; } catch {} }
setInterval(newer, 3e5); document.addEventListener("visibilitychange", newer); $("#newer button").addEventListener("click", () => location.reload());
const born = Date.now(), app = matchMedia("(display-mode: standalone)").matches;      // opened from the Home Screen there is no reload button, so old numbers are replaced when you come back
Sync.begin(); catchUp(); Live.start(); document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (app && Date.now() - born > 2 * 36e5 && !dlg.open && view() !== "setup" && navigator.onLine) return location.reload(); catchUp(); Live.start(); });
}
