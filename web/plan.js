"use strict";
/* Plans each gameweek separately: transfers, chip, line-up and captain. No page code here, so it can be tested alone.
   draft: {20: {moves: [[out, in], ...], chip: "wildcard", line: [11 starters, then the bench], cap, vice}, ...}
   Only what you change is stored. Everything else follows from the squad you have and the weeks before. */
const FPLPlan = {
  CHIPS: {wildcard: "Wildcard", freehit: "Free hit", bboost: "Bench boost", "3xc": "Triple captain"},
  key: name => ({"triple captain": "3xc", "bench boost": "bboost", "free hit": "freehit"})[name] || name || null,
  unlimited: chip => chip === "wildcard" || chip === "freehit",

  /* one chip of each kind up to GW19 and one after it. played: [[name, gameweek], ...] */
  chipsLeft(gw, played, draft) {
    const same = g => (g <= 19) === (gw <= 19), gone = new Set((played || []).filter(c => same(c[1]) && c[1] !== gw).map(c => c[0]));
    for (const g in draft) if (+g !== gw && same(+g) && draft[g].chip) gone.add(draft[g].chip);
    return Object.keys(FPLPlan.CHIPS).filter(c => !gone.has(c));
  },

  /* add a transfer and keep the list net: A to B and then B to C is A to C, and A to B to A is nothing */
  add(moves, out, inn) {
    const list = moves.map(m => [...m]), cut = f => { const i = list.findIndex(f); return i < 0 ? null : list.splice(i, 1)[0]; };
    const bought = cut(m => m[1] === out); if (bought) out = bought[0];
    if (out === inn) return list;
    const sold = cut(m => m[0] === inn); if (sold) inn = sold[1];
    if (out !== inn) list.push([out, inn]);
    return list;
  },

  /* put new players where the ones they replaced stood */
  fit(line, squad, pos) {
    const spare = squad.filter(i => !line.includes(i)), swap = new Map();
    const ids = line.map(i => { if (squad.includes(i)) return i; const k = spare.findIndex(j => pos(j) === pos(i)); if (k < 0) return null; const j = spare.splice(k, 1)[0]; swap.set(i, j); return j; });
    return ids.includes(null) || spare.length ? null : {ids, to: i => swap.get(i) ?? i};
  },

  /* team: {ids, cap, vice, bank, free, sell: Map}. env: pos(id), price(id), line(ids, gw) -> {ids, cap, vice}
     Returns one entry per gameweek with the squad, money and free transfers at that point. */
  run(team, draft, weeks, env) {
    let ids = [...team.ids], bank = team.bank, free = team.free, sell = new Map(team.sell); const out = {};
    weeks.forEach((gw, k) => {
      const w = draft[gw] || {}, chip = w.chip || null, held = sell, start = ids, moves = [], dropped = []; let now = [...ids], cash = bank;
      const worth = i => start.includes(i) ? held.get(i) ?? env.price(i) : env.price(i);
      for (const m of w.moves || []) { const [o, n] = m;
        if (!now.includes(o) || now.includes(n) || env.pos(o) !== env.pos(n)) { dropped.push(m); continue; }
        now = now.map(i => i === o ? n : i); cash += worth(o) - env.price(n); moves.push(m); }
      const wish = w.line ? w : k === 0 ? {line: team.ids, cap: team.cap, vice: team.vice} : null, f = wish && FPLPlan.fit(wish.line, now, env.pos);
      const line = f ? {ids: f.ids, cap: f.to(wish.cap), vice: f.to(wish.vice)} : env.line(now, gw);
      const any = FPLPlan.unlimited(chip), hits = any ? 0 : Math.max(0, moves.length - free);
      out[gw] = {gw, chip, moves, dropped, all: now, ...line, bank: Math.round(cash * 10) / 10, free, hits, worth, auto: !f};
      if (chip !== "freehit") { ids = now; bank = cash; sell = new Map([...held].filter(([i]) => now.includes(i) && start.includes(i))); }      // a free hit squad goes back
      if (!any) free = Math.min(5, Math.max(0, free - moves.length) + 1);
    });
    return out;
  },

  /* line-up points, captain and chip included, minus hits */
  points(w, pts) {
    const p = i => pts(i, w.gw), add = l => l.reduce((a, i) => a + p(i), 0), xi = w.ids.slice(0, 11);
    return add(xi) + (xi.includes(w.cap) ? p(w.cap) * (w.chip === "3xc" ? 2 : 1) : 0) + (w.chip === "bboost" ? add(w.ids.slice(11)) : 0) - 4 * w.hits;
  },

  /* When to play each chip, from what it adds to this very squad in the weeks in sight.
     rows: {chip: [[gameweek, points it adds], ...]}, taken: gameweeks that already have a chip. Play it in its best week in sight
     if that adds at least BAR points, or if the chip expires within the weeks in sight. One chip per gameweek, the biggest first.
     BAR comes from replays of 2020/21 to 2025/26 and doesn't look at the calendar: doubles count through the predictions. */
  BAR: 12,
  chipAdvice(rows, now, taken = []) {
    const used = new Set(taken), out = {}, last = now <= 19 ? 19 : 38, top = l => l.reduce((a, b) => b[1] > a[1] + .05 ? b : a, [null, -1]);
    for (const k of Object.keys(rows).filter(k => rows[k]?.length).sort((a, b) => top(rows[b])[1] - top(rows[a])[1])) {
      const [gw, gain] = top(rows[k].filter(x => x[0] <= last && !used.has(x[0]))), ends = Math.max(...rows[k].map(x => x[0])) >= last, go = gw !== null && gain > 0 && (gain >= FPLPlan.BAR || ends);
      if (go) used.add(gw);
      out[k] = {say: !go ? "hold" : gw === now ? "play" : "wait", gw, gain, ends};
    }
    return out;
  },

  /* forget transfers that no longer fit, and say which */
  prune(draft, result) {
    const lost = []; for (const gw in result) if (result[gw].dropped.length) { lost.push(...result[gw].dropped.map(m => [+gw, ...m])); draft[gw].moves = result[gw].moves; }
    return lost;
  },

  /* the solver's answer as a draft */
  fromSolver(weeks, pos, line) {
    const draft = {};
    for (const w of weeks) { const spare = [...w.buy]; draft[w.gw] = {chip: w.chip || null, moves: w.out.map(o => [o, spare.splice(spare.findIndex(n => pos(n) === pos(o)), 1)[0]]), ...(line ? line(w) : {})}; }
    return draft;
  },
};
if (typeof module !== "undefined") module.exports = FPLPlan;
