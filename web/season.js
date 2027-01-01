"use strict";
/* Your season against the planner's choices. No page code here, so it can be tested alone. Needs live.js.
   weeks: saved.json (see fpl/saved.py). squads: {gameweek: FPL's picks}. moves: all your transfers from FPL. */
const FPLSeason = {
  AHEAD: 4,            // gameweeks over which a transfer is judged

  /* the same shape live.js uses, from a finished gameweek */
  results: week => new Map(Object.entries(week.players).map(([e, [, points, mins]]) => [+e, {id: +e, stats: {}, matches: [], extra: 0, left: 0, on: false, points: points || 0, played: mins > 0, out: !(mins > 0)}])),

  /* FPL shows the squad after its own substitutions. Put it back to what you chose at the deadline. */
  chosen(picks) {
    const list = picks.picks.map(p => ({...p}));
    for (const s of picks.automatic_subs || []) { const a = list.find(p => p.element === s.element_in), b = list.find(p => p.element === s.element_out); if (a && b) [a.position, b.position] = [b.position, a.position]; }
    return {...picks, picks: list};
  },

  /* the planner's choice from the same fifteen: most predicted points, in a legal line-up */
  planned(picks, x) {
    const by = (a, b) => (x(b.element) - x(a.element)) || a.position - b.position, of = t => picks.picks.filter(p => p.element_type === t).sort(by), least = {1: 1, 2: 3, 3: 2, 4: 1};
    const sure = [1, 2, 3, 4].flatMap(t => of(t).slice(0, least[t])), rest = [2, 3, 4].flatMap(t => of(t).slice(least[t])).sort(by), xi = [...sure, ...rest.slice(0, 4)].sort((a, b) => a.element_type - b.element_type), [cap, vice] = [...xi].sort(by);
    return {...picks, picks: [...xi, of(1)[1], ...rest.slice(4)].filter(Boolean).map((p, i) => ({...p, position: i + 1, is_captain: p === cap, is_vice_captain: p === vice}))};
  },

  review(weeks, squads, moves) {
    const all = {}, done = Object.keys(weeks).map(Number).filter(g => Object.values(weeks[g].players).some(v => v[1] !== null)).sort((a, b) => a - b), rows = [];
    for (const g of done) all[g] = FPLSeason.results(weeks[g]);
    const armband = s => { const c = s.rows.find(p => p.id === s.armband); return {id: c?.id, extra: c ? c.points * Math.max(0, c.mult - 1) : 0}; };
    for (const g of done) {
      if (!squads[g]) continue;
      const mine = FPLSeason.chosen(squads[g]), me = FPLLive.score(mine, all[g]), a = armband(me), row = {gw: g, chip: me.chip, points: me.points, cap: a.id, saved: !!weeks[g].saved};
      if (weeks[g].predicted) { const x = e => weeks[g].players[e]?.[0] || 0, it = FPLLive.score(FPLSeason.planned(mine, x), all[g]), b = armband(it);
        Object.assign(row, {planner: it.points, plannerCap: b.id, captain: a.extra - b.extra, lineup: me.points - it.points - (a.extra - b.extra), predicted: FPLLive.forecast(me, Object.fromEntries(Object.entries(weeks[g].players).map(([e, v]) => [e, v[0] || 0]))).total}); }
      const t = FPLLive.recap(me, all[g], moves.filter(t => t.event === g)).transfers;
      if (t) { const span = done.filter(w => w >= g && w < g + (me.chip === "freehit" ? 1 : FPLSeason.AHEAD)), got = l => span.reduce((s, w) => s + l.reduce((n, e) => n + (all[w].get(e)?.points || 0), 0), 0);
        row.transfers = {in: t.in, out: t.out, cost: t.cost, weeks: span.length, net: got(t.in) - got(t.out) - t.cost}; }
      rows.push(row);
    }
    const sum = (l, f) => l.reduce((a, r) => a + f(r), 0), rated = rows.filter(r => r.planner != null), traded = rows.filter(r => r.transfers);
    return {rows, rated: rated.length, you: sum(rated, r => r.points), planner: sum(rated, r => r.planner), predicted: sum(rated, r => r.predicted), captain: sum(rated, r => r.captain), lineup: sum(rated, r => r.lineup),
      transfers: sum(traded, r => r.transfers.net), hits: sum(rows, r => r.transfers?.cost || 0), traded: traded.length};
  },
};
if (typeof module !== "undefined") { global.FPLLive = require("./live.js"); module.exports = FPLSeason; }
