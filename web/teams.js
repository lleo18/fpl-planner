"use strict";
/* Turns FPL's answers into a team, and a team into a planning problem. No page code here, so it can be tested alone. */
const FPLTeam = {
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
      squad: picks.picks.map(x => { const p = find(x.element, x.element_type), paid = bought[x.element] ?? p.sp ?? p.c; return {player: p.id, paid, sell: FPLTeam.sellPrice(paid, p.c), captain: x.is_captain, vice: x.is_vice_captain}; })};
  },

  /* the same plan as fpl/optimise.py, written out for the HiGHS solver
     players: [{id, pos, team, price, sell, x: [points per week], mine, keep}] */
  problem({players, weeks, bank, free, triple = -1, most = 2, bench = .12, decay = .92, keepValue = 1.2}) {
    const n = x => (x < 0 ? "- " : "+ ") + Math.abs(x).toFixed(5) + " ", lim = {GKP: [2, 1, 1], DEF: [5, 3, 5], MID: [5, 2, 5], FWD: [3, 1, 3]};
    const obj = [], st = [], bounds = [], bin = [], W = [...Array(weeks).keys()], teams = [...new Set(players.map(p => p.team))];
    const all = (list, f) => list.map(f).join(" "), idx = players.map((_, i) => i);
    st.push(`s0 = ${free}`);
    for (const g of W) {
      const w = decay ** g, extra = g === triple ? 2 : 1;
      for (const i of idx) { const p = players[i], x = p.x[g] * w, mine = p.mine ? 1 : 0;
        obj.push(n(x * (1 - bench)) + `l${i}_${g}`, n(x * extra) + `c${i}_${g}`, n(x * bench) + `o${i}_${g}`);
        st.push(g ? `o${i}_${g} - o${i}_${g - 1} - b${i}_${g} + q${i}_${g} = 0` : `o${i}_0 - b${i}_0 + q${i}_0 = ${mine}`, `b${i}_${g} + q${i}_${g} <= 1`, `l${i}_${g} - o${i}_${g} <= 0`, `c${i}_${g} - l${i}_${g} <= 0`);
        bounds.push(`b${i}_${g} <= 1`, `q${i}_${g} <= 1`); if (p.keep) st.push(`o${i}_${g} = 1`); bin.push(`o${i}_${g}`, `l${i}_${g}`, `c${i}_${g}`); }
      obj.push(n(-4 * w) + `h${g}`);
      const buys = all(idx, i => `+ b${i}_${g}`);
      st.push(`${buys} <= ${most}`, `${all(idx, i => `+ l${i}_${g}`)} = 11`, `${all(idx, i => `+ c${i}_${g}`)} = 1`);
      for (const pos in lim) { const l = idx.filter(i => players[i].pos === pos), [own, lo, hi] = lim[pos], xi = all(l, i => `+ l${i}_${g}`); st.push(`${all(l, i => `+ o${i}_${g}`)} = ${own}`, `${xi} >= ${lo}`, `${xi} <= ${hi}`); }
      for (const t of teams) { const l = idx.filter(i => players[i].team === t); if (l.length > 3) st.push(`${all(l, i => `+ o${i}_${g}`)} <= 3`); }
      st.push(`m${g} ${g ? `- m${g - 1} ` : ""}${all(idx, i => `${n(-players[i].sell)}q${i}_${g} ${n(players[i].price)}b${i}_${g}`)} = ${g ? 0 : bank}`);
      st.push(`s${g + 1} - s${g} ${buys} - h${g} <= 1`); bounds.push(`s${g + 1} <= 5`, `h${g} <= ${Math.max(3, most)}`);
    }
    obj.push(n(keepValue) + `s${weeks}`);
    return `Maximize\n obj: ${obj.join("\n ")}\nSubject To\n${st.map((s, i) => ` r${i}: ${s.replace(/ \+/g, "\n +")}`).join("\n")}\nBounds\n ${bounds.join("\n ")}\nBinaries\n ${bin.join("\n ")}\nGenerals\n ${W.map(g => "h" + g).join(" ")}\nEnd\n`;
  },

  /* read the solver's answer back: one row per week */
  weeks(columns, players, weeks) {
    const on = v => (columns[v]?.Primal ?? 0) > .5, pick = (k, g) => players.filter((_, i) => on(`${k}${i}_${g}`)).map(p => p.id);
    return [...Array(weeks).keys()].map(g => ({out: pick("q", g), buy: pick("b", g), captain: pick("c", g)[0], xi: pick("l", g), hits: Math.round(columns["h" + g]?.Primal ?? 0), bank: Math.round((columns["m" + g]?.Primal ?? 0) * 10) / 10}));
  },
};
if (typeof module !== "undefined") module.exports = FPLTeam;
