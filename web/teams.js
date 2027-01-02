"use strict";
/* Turns FPL's answers into a team, and a team into a planning problem. No page code here, so it can be tested alone. */
const FPLTeam = {
  /* extra value a week of a starter, from how many percent of managers own him. On the bench he gets a part of it (BENCH),
     about how often a bench player is needed. Both numbers are also in fpl/settings.py */
  CROWD: .3, BENCH: {GKP: .1, DEF: .3, MID: .3, FWD: .3}, popular: owned => FPLTeam.CROWD * Math.log10(Math.max(owned || 0, 0) + .1),

  /* FPL gives you half of any price rise, rounded down to 0.1 */
  sellPrice(bought, now) { const b = Math.round(bought * 10), n = Math.round(now * 10); return (n > b ? b + Math.floor((n - b) / 2) : n) / 10; },

  /* replay the season to count saved free transfers (maximum 5) */
  freeTransfers(history, chips, next) {
    const used = {}, chip = {}; history.forEach(h => used[h.event] = h.event_transfers); chips.forEach(c => chip[c.event] = c.name);
    if (!history.length) return 1;
    let free = 1;
    for (let gw = Math.min(...Object.keys(used)) + 1; gw < next; gw++) if (!["wildcard", "freehit"].includes(chip[gw])) free = Math.min(5, Math.max(0, free - (used[gw] || 0)) + 1);
    return free;
  },

  /* the season list can lag behind the squad, so take the last gameweek from the squad itself */
  withLatest(history, picks, gw) {
    const current = [...history.current], chips = [...history.chips];
    if (!current.some(h => h.event === gw)) current.push({event: gw, event_transfers: picks.entry_history.event_transfers || 0});
    if (picks.active_chip && !chips.some(c => c.event === gw)) chips.push({event: gw, name: picks.active_chip});
    return {current, chips};
  },

  /* find: FPL's own player number -> {id, c: price, sp: price at the start of the season} */
  fromApi({picks, latest = picks, history, transfers}, find, next) {
    history = FPLTeam.withLatest(history, latest, next - 1);
    const freehits = history.chips.filter(c => c.name === "freehit").map(c => c.event), bought = {};
    [...transfers].filter(t => t.event < next && !freehits.includes(t.event)).sort((a, b) => a.time < b.time ? -1 : 1).forEach(t => bought[t.element_in] = t.element_in_cost / 10);
    return {gw: next, bank: picks.entry_history.bank / 10, chip: null, free_transfers: FPLTeam.freeTransfers(history.current, history.chips, next), source: "FPL",
      played: history.chips.map(c => [c.name, c.event]),
      squad: picks.picks.map(x => { const p = find(x.element, x.element_type), paid = bought[x.element] ?? p.sp ?? p.c; return {player: p.id, paid, sell: FPLTeam.sellPrice(paid, p.c), captain: x.is_captain, vice: x.is_vice_captain}; })};
  },

  /* the same plan as fpl/optimise.py, written out for the HiGHS solver
     players: [{id, pos, team, price, sell, x: [points per week], like: value of starting him, see popular(), mine, keep}]
     chips: the chip you play each week, or null. A free hit week is skipped here and solved alone, because its squad goes back. */
  problem({players, weeks, bank, free, chips = [], most = 2, wait = false, avoid = [], bench = .12, decay = .92, keepValue = 1.2}) {
    const n = x => (x < 0 ? "- " : "+ ") + Math.abs(x).toFixed(5) + " ", lim = {GKP: [2, 1, 1], DEF: [5, 3, 5], MID: [5, 2, 5], FWD: [3, 1, 3]};
    const obj = [], st = [], bounds = [], bin = [], W = [...Array(weeks).keys()], teams = [...new Set(players.map(p => p.team))];
    const all = (list, f) => list.map(f).join(" "), idx = players.map((_, i) => i);
    st.push(`s0 = ${free}`);
    for (const g of W) {
      const w = decay ** g, extra = chips[g] === "3xc" ? 2 : 1, skip = chips[g] === "freehit", any = skip || chips[g] === "wildcard", sub = chips[g] === "bboost" ? 1 : bench;
      const limit = skip || (wait && !g) ? 0 : any ? 15 : most;
      for (const i of idx) { const p = players[i], x = skip ? 0 : p.x[g] * w, mine = p.mine ? 1 : 0, like = skip ? 0 : (p.like || 0) * w, need = chips[g] === "bboost" ? 1 : FPLTeam.BENCH[p.pos];
        obj.push(n(x * (1 - sub) + like * (1 - need)) + `l${i}_${g}`, n(x * extra) + `c${i}_${g}`, n(x * sub + like * need) + `o${i}_${g}`);
        st.push(g ? `o${i}_${g} - o${i}_${g - 1} - b${i}_${g} + q${i}_${g} = 0` : `o${i}_0 - b${i}_0 + q${i}_0 = ${mine}`, `b${i}_${g} + q${i}_${g} <= 1`, `l${i}_${g} - o${i}_${g} <= 0`, `c${i}_${g} - l${i}_${g} <= 0`);
        bounds.push(`b${i}_${g} <= 1`, `q${i}_${g} <= 1`); if (p.keep) st.push(`o${i}_${g} = 1`); bin.push(`o${i}_${g}`, `l${i}_${g}`, `c${i}_${g}`); }
      obj.push(n(-4 * w) + `h${g}`);
      const buys = all(idx, i => `+ b${i}_${g}`);
      if (!g) idx.filter(i => avoid.includes(players[i].id)).forEach(i => st.push(`b${i}_0 = 0`));
      st.push(`${buys} <= ${limit}`, `${all(idx, i => `+ l${i}_${g}`)} = 11`, `${all(idx, i => `+ c${i}_${g}`)} = 1`);
      for (const pos in lim) { const l = idx.filter(i => players[i].pos === pos), [own, lo, hi] = lim[pos], xi = all(l, i => `+ l${i}_${g}`); st.push(`${all(l, i => `+ o${i}_${g}`)} = ${own}`, `${xi} >= ${lo}`, `${xi} <= ${hi}`); }
      for (const t of teams) { const l = idx.filter(i => players[i].team === t); if (l.length > 3) st.push(`${all(l, i => `+ o${i}_${g}`)} <= 3`); }
      st.push(`m${g} ${g ? `- m${g - 1} ` : ""}${all(idx, i => `${n(-players[i].sell)}q${i}_${g} ${n(players[i].price)}b${i}_${g}`)} = ${g ? 0 : bank}`);
      if (any) st.push(`s${g + 1} - s${g} <= 0`, `h${g} = 0`); else st.push(`${buys} - h${g} - s${g} <= 0`, `s${g + 1} - s${g} ${buys} - h${g} <= 1`);      // every transfer is free or a hit
      bounds.push(`s${g + 1} <= 5`, `h${g} <= ${Math.max(3, most)}`);
    }
    obj.push(n(keepValue) + `s${weeks}`);
    return `Maximize\n obj: ${obj.join("\n ")}\nSubject To\n${st.map((s, i) => ` r${i}: ${s.replace(/ \+/g, "\n +")}`).join("\n")}\nBounds\n ${bounds.join("\n ")}\nBinaries\n ${bin.join("\n ")}\nGenerals\n ${W.map(g => "h" + g).join(" ")}\nEnd\n`;
  },

  /* solve a plan. run: text of a problem -> the solver's answer */
  solve(run, input) {
    const {players, weeks, chips = []} = input, r = run(FPLTeam.problem(input)), plan = FPLTeam.weeks(r.Columns || {}, players, weeks); if (plan[0].xi.length !== 11 && chips[0] !== "freehit") return {status: r.Status};
    let have = new Set(players.filter(p => p.mine).map(p => p.id)), liked = 0;
    for (let g = 0; g < weeks; g++) {
      if (chips[g] !== "freehit") { plan[g].out.forEach(i => have.delete(i)); plan[g].buy.forEach(i => have.add(i));
        for (const p of players) if (have.has(p.id)) liked += (p.like || 0) * (input.decay ?? .92) ** g * (chips[g] === "bboost" || plan[g].xi.includes(p.id) ? 1 : FPLTeam.BENCH[p.pos]);
        continue; }
      const one = FPLTeam.weeks(run(FPLTeam.problem({players: players.map(p => ({...p, x: [p.x[g]], mine: have.has(p.id), keep: false, like: 0, sell: p.mine ? p.sell : p.price})), weeks: 1, bank: plan[g].bank, free: 1, chips: ["wildcard"], bench: .03, keepValue: 0})).Columns || {}, players, 1)[0];
      if (one.xi.length !== 11) return {status: "Infeasible"};
      plan[g] = {...one, hits: 0};
    }
    return {status: r.Status, objective: r.ObjectiveValue, points: r.ObjectiveValue - liked, weeks: plan};      // points: the same without popularity
  },

  /* what a wildcard or a free hit adds in each week it could be played: {wildcard: [[week, points], ...], freehit: ...} */
  chipWeeks(run, {compare, base, ...input}) {
    const {players, weeks} = input, out = {};
    if (compare.includes("wildcard")) { const plain = FPLTeam.solve(run, input); out.wildcard = [...Array(Math.min(5, weeks)).keys()].map(g => [g, FPLTeam.solve(run, {...input, chips: [...Array(g).fill(null), "wildcard"]}).points - plain.points]).filter(x => x[1] === x[1]); }
    if (compare.includes("freehit")) { const have = new Set(players.filter(p => p.mine).map(p => p.id)), bank = input.bank + players.filter(p => p.mine).reduce((a, p) => a + p.sell, 0); out.freehit = [];
      for (let g = 0; g < base.length; g++) { base[g].out.forEach(i => have.delete(i)); base[g].buy.forEach(i => have.add(i));
        const week = chips => FPLTeam.problem({players: players.map(p => ({...p, x: [p.x[g]], mine: have.has(p.id), keep: false, like: 0})), weeks: 1, bank: Math.max(0, bank - players.filter(p => have.has(p.id)).reduce((a, p) => a + p.sell, 0)), free: 1, chips, most: 0, bench: 0, keepValue: 0});
        const gain = run(week(["wildcard"])).ObjectiveValue - run(week([])).ObjectiveValue; if (gain === gain) out.freehit.push([g, gain]); } }
    return out;
  },

  /* read the solver's answer back: one row per week */
  weeks(columns, players, weeks) {
    const on = v => (columns[v]?.Primal ?? 0) > .5, pick = (k, g) => players.filter((_, i) => on(`${k}${i}_${g}`)).map(p => p.id);
    return [...Array(weeks).keys()].map(g => ({out: pick("q", g), buy: pick("b", g), captain: pick("c", g)[0], xi: pick("l", g), hits: Math.round(columns["h" + g]?.Primal ?? 0), bank: Math.round((columns["m" + g]?.Primal ?? 0) * 10) / 10}));
  },
};
if (typeof module !== "undefined") module.exports = FPLTeam;
