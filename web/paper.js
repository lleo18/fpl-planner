"use strict";
/* The mini-league newspaper and the season awards: who did what. No page code here, so it can be tested alone.
   Needs live.js, season.js and paper-lines.js.
   managers: [{entry, team, name, history, moves, picks: {gameweek: FPL's picks}}], history and moves as FPL sends them. */
const FPLPaper = {
  /* first names, with a letter of the last name when two friends share one */
  names(managers) {
    const parts = m => (m.name || "").trim().split(/\s+/), first = m => parts(m)[0] || m.team, out = new Map();
    for (const m of managers) { const same = managers.filter(x => first(x).toLowerCase() === first(m).toLowerCase()), p = parts(m);
      out.set(m.entry, same.length > 1 && p.length > 1 ? `${first(m)} ${[...p.at(-1)][0]}.` : first(m)); }
    return out;
  },
  and: l => l.length < 2 ? l[0] || "" : l.length > 3 ? `${l[0]}, ${l[1]} and ${l.length - 2} others` : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`,
  points: n => `${n} point${Math.abs(n) === 1 ? "" : "s"}`,

  /* everyone's gameweek. all: players' points from FPLLive.players() or FPLSeason.results(). from: the league's first gameweek */
  week(managers, gw, all, from = 1) {
    const names = FPLPaper.names(managers), rows = managers.filter(m => m.picks[gw] && !m.picks[gw].error).map(m => {
      const at = n => m.history.current.filter(h => h.event <= n).at(-1)?.total_points || 0, s = FPLLive.score(FPLSeason.chosen(m.picks[gw]), all), start = at(gw - 1) - at(from - 1);
      const off = s.rows.filter(p => !p.mult), arm = s.rows.find(p => p.id === s.armband), r = FPLLive.recap(s, all, (m.moves || []).filter(t => t.event === gw));
      return {entry: m.entry, team: m.team, who: names.get(m.entry), s, chip: s.chip, points: s.points, start, total: start + s.points, best: r.best && {id: r.best.id, points: r.best.points * r.best.mult, cap: r.best.id === s.armband},
        bench: {points: off.reduce((a, p) => a + p.points, 0), top: [...off].sort((a, b) => b.points - a.points)[0]},
        cap: arm && {id: arm.id, raw: arm.points, points: arm.points * arm.mult, lost: r.captain.lost, star: r.captain.star},
        deal: ["wildcard", "freehit"].includes(s.chip) ? null : r.transfers}; });
    const opening = gw <= from; rows.forEach(r => { r.rank = 1 + rows.filter(x => x.total > r.total).length; r.was = opening ? r.rank : 1 + rows.filter(x => x.start > r.start).length; r.place = 1 + rows.filter(x => x.points > r.points).length; });
    return rows.sort((a, b) => a.rank - b.rank || b.points - a.points || (a.who < b.who ? -1 : 1));
  },

  /* The stories of one gameweek. name: FPL's player number -> name. seed: keeps the chosen lines the same for everybody. */
  issue(rows, gw, name, seed = "") {
    if (rows.length < 2) return null;
    const {and, points: pt} = FPLPaper, n = rows.length, first = rows.every(r => r.was === r.rank && !r.start);
    const line = (kind, v = {}) => { const l = FPLPaperLines[kind], i = [...(seed + gw + kind)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % l.length; return l[i].replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ""); };
    const low = f => { const m = Math.min(...rows.map(f)); return rows.filter(r => f(r) === m); }, high = f => low(r => -f(r)), who = l => and(l.map(r => r.who));

    /* the winner */
    const won = high(r => r.points), w = won[0], next = rows.filter(r => !won.includes(r)).sort((a, b) => b.points - a.points)[0], gap = next ? w.points - next.points : 0, v = {who: who(won), gw, rank: w.rank};
    const margin = pt(gap), kind = won.length > 1 ? "tie" : gap <= 3 ? "close" : gap >= 15 ? "big" : "win";
    const shared = w.rank === 1 && rows.filter(r => r.rank === 1).length > 1, place = won.length > 1 || first || shared ? "" : w.rank === 1 ? w.was === 1 ? "top" : "newtop" : w.rank === n ? "bottom" : "rest";
    const lead = {kind, title: line(kind, {...v, margin}), player: w.best, who: v.who, points: w.points,
      text: [won.length > 1 ? `They ${won.length > 2 ? "all" : "both"} got ${pt(w.points)}.` : `${pt(w.points)} in gameweek ${gw}${next ? `, ${gap} more than ${who(rows.filter(r => r.points === next.points))}` : ""}.`,
        w.best && won.length === 1 ? `${w.best.cap ? "Captain " : ""}${name(w.best.id)} brought ${w.best.points} of them.` : "", place ? line(place, v) : ""].filter(Boolean).join(" ")};

    /* points left on the bench */
    const b = high(r => r.bench.points), b1 = b[0], top = b1.bench.top;
    const bench = b1.bench.points < 8 ? {title: "Empty benches", text: `Nobody left many points on the bench. ${who(b)} had the most, only ${b1.bench.points}. ${line("nobench")}`, who: b}
      : {title: "Bench disaster", number: b1.bench.points, who: b, text: b.length > 1 ? `${who(b)} each left ${b1.bench.points} points on the bench. ${line("bench")}`
        : `${b1.who} left ${b1.bench.points} points on the bench${top.points === b1.bench.points ? `: ${name(top.id)}` : `. ${name(top.id)} got ${top.points} of them`}. ${line("bench")}`};

    /* the armband: a wasted triple captain is the best story of all */
    const armed = rows.filter(r => r.cap), least = Math.min(...armed.map(r => r.cap.raw)), c = armed.filter(r => r.cap.raw === least), wasted = c.filter(r => r.chip === "3xc"), pool = wasted.length ? wasted : c, c1 = [...pool].sort((x, y) => y.cap.lost - x.cap.lost)[0];
    const same = pool.filter(r => r.cap.id === c1.cap.id), cv = {who: who(same), cap: name(c1.cap.id)}, more = same.length === 1 && c1.cap.lost ? ` ${name(c1.cap.star)} would have given ${c1.cap.lost} more.` : "";
    const captain = new Set(armed.map(r => r.cap.id)).size === 1 && n > 2 ? {title: "One captain for all", number: c1.cap.raw * 2, text: `Everybody gave the armband to ${cv.cap}: ${pt(c1.cap.raw * 2)}. ${line("samecaptain")}`, who: []}
      : least >= 6 ? {title: "Good captains", text: `Even the worst one, ${cv.cap}, brought ${pt(c1.cap.points)} for ${cv.who}. ${line("goodcaptains")}`, who: same}
      : wasted.length ? {title: "Worst captain", number: c1.cap.points, text: `${cv.who} used the triple captain on ${cv.cap}: ${pt(c1.cap.points)}. ${line("triple")}`, who: same}
      : {title: "Worst captain", number: c1.cap.points, text: `${cv.who} gave the armband to ${cv.cap}: ${pt(c1.cap.points)}.${more} ${line("captain", cv)}`, who: same};

    /* transfers, unless a chip made them all free */
    const deals = rows.filter(r => r.deal).sort((x, y) => y.deal.net - x.deal.net), some = l => l.length > 2 ? `${l.length} new players` : and(l.map(name));
    const deal = (r, good) => { const t = r.deal, d = {who: r.who, out: name(t.out[0])};
      return {title: good ? "Deal of the week" : "Deal of shame", number: t.net, who: [r], text: `${r.who} bought ${some(t.in)}${t.out.length && t.out.length < 3 ? ` and sold ${and(t.out.map(name))}` : ""}. That ${good ? "brought" : "cost"} ${pt(Math.abs(t.net))}${t.cost ? good ? `, even after the −${t.cost}` : `, with the −${t.cost} for extra transfers` : ""}. ${line(good ? "best" : "worst", d)}`}; };
    const best = deals[0]?.deal.net > 2 ? deal(deals[0], true) : null, worst = deals.at(-1)?.deal.net < -2 ? deal(deals.at(-1), false) : null;

    /* smaller stories */
    const last = low(r => r.points), more2 = [], add = (title, text, r) => more2.push({title, text, who: r});
    if (n > 2 && last.length < n) add("Last place this week", `${who(last)} got ${pt(last[0].points)}${last.length > 1 ? " each" : ""}. ${line("last")}`, last);
    const starts = new Map(); rows.forEach(r => r.s.rows.filter(p => p.mult).forEach(p => starts.set(p.id, [...(starts.get(p.id) || []), [r, p.points]])));
    const solo = [...starts].filter(([, l]) => l.length === 1 && n > 2).sort((x, y) => y[1][0][1] - x[1][0][1])[0];
    if (solo && solo[1][0][1] >= 8) add("Secret weapon", `Only ${solo[1][0][0].who} had ${name(solo[0])}: ${pt(solo[1][0][1])}. ${line("solo")}`, [solo[1][0][0]]);
    const flop = [...starts].filter(([, l]) => n > 2 && l.length >= Math.max(3, n * .5) && l[0][1] <= 2).sort((x, y) => y[1].length - x[1].length || x[1][0][1] - y[1][0][1])[0];
    if (flop) add("Shared pain", `${flop[1].length} of ${n} teams had ${name(flop[0])}: ${pt(flop[1][0][1])}. ${line("flop")}`, []);
    if (!first) { const up = [...rows].sort((x, y) => (y.was - y.rank) - (x.was - x.rank))[0], dn = [...rows].sort((x, y) => (y.rank - y.was) - (x.rank - x.was))[0], k = x => `${x} place${x === 1 ? "" : "s"}`;
      if (up.was > up.rank && !(won.includes(up) && place)) add("Going up", `${up.who} climbs ${k(up.was - up.rank)} to number ${up.rank}. ${line("up")}`, [up]);
      if (dn.rank > dn.was) add("Going down", `${dn.who} drops ${k(dn.rank - dn.was)} to number ${dn.rank}. ${line("down")}`, [dn]); }
    const CHIP = {bboost: r => `the bench boost. The bench brought ${pt(r.s.rows.filter(p => p.slot > 11).reduce((a, p) => a + p.points * p.mult, 0))}`, "3xc": r => `the triple captain on ${name(r.cap.id)}: ${pt(r.cap.points)}`, freehit: r => `the free hit and got ${pt(r.points)}, number ${r.place} of the week`, wildcard: r => `the wildcard and got ${pt(r.points)}, number ${r.place} of the week`};
    for (const r of rows.filter(r => CHIP[r.chip])) if (!(r.chip === "3xc" && wasted.includes(r))) add("Chip report", `${r.who} played ${CHIP[r.chip](r)}.`, [r]);

    /* the third story on the front page: the good deal, unless the bad one is clearly bigger */
    const third = best && worst ? -worst.number > best.number * 1.5 ? worst : best : best || worst || more2.shift() || null;
    return {gw, lead, bench, captain, third, inside: [...[best, worst].filter(x => x && x !== third), ...more2], rows};
  },

  /* The season so far. weeks: saved.json, {gameweek: {predicted, players: {number: [predicted, points, minutes]}}} */
  awards(managers, weeks, name, from = 1) {
    const {and, points: pt} = FPLPaper, names = FPLPaper.names(managers), gws = Object.keys(weeks).map(Number).filter(g => g >= from && Object.values(weeks[g].players).some(v => v[1] !== null)).sort((a, b) => a - b); if (!gws.length || managers.length < 2) return null;
    const got = (g, e) => weeks[g].players[e]?.[1] || 0, all = Object.fromEntries(gws.map(g => [g, FPLSeason.results(weeks[g])])), rated = gws.filter(g => weeks[g].predicted);
    const rows = managers.map(m => {
      const h = m.history.current.filter(x => gws.includes(x.event)), r = {entry: m.entry, who: names.get(m.entry), net: new Map(h.map(x => [x.event, x.points - x.event_transfers_cost])), bench: 0, hits: 0, wins: 0, cap: 0, luck: 0, deals: []};
      for (const x of h) { r.bench += x.points_on_bench; r.hits += x.event_transfers_cost; } r.total = [...r.net.values()].reduce((a, b) => a + b, 0);
      for (const g of gws) { const p = m.picks[g]; if (!p || p.error) continue; const s = FPLLive.score(FPLSeason.chosen(p), all[g]), arm = s.rows.find(x => x.id === s.armband); r.cap += arm ? arm.points * arm.mult : 0;
        if (weeks[g].predicted) r.luck += s.points - FPLLive.forecast(s, Object.fromEntries(Object.entries(weeks[g].players).map(([e, v]) => [e, v[0] || 0]))).total; }
      const free = new Set(m.history.chips.filter(c => c.name === "freehit").map(c => c.event));
      for (const t of m.moves || []) { if (!gws.includes(t.event) || free.has(t.event) || m.moves.some(u => u.event === t.event && (u.element_out === t.element_in || u.element_in === t.element_out))) continue;
        const span = gws.filter(g => g >= t.event && g < t.event + FPLSeason.AHEAD), sum = e => span.reduce((a, g) => a + got(g, e), 0); r.deals.push({gw: t.event, in: t.element_in, out: t.element_out, got: sum(t.element_in), lost: sum(t.element_out), net: sum(t.element_in) - sum(t.element_out), weeks: span.length}); }
      return r; });
    for (const g of gws) { const top = Math.max(...rows.map(r => r.net.get(g) ?? -99)); rows.forEach(r => { if (r.net.get(g) === top) r.wins++; }); }
    const out = [], most = f => { const m = Math.max(...rows.map(f)); return {n: m, l: rows.filter(r => f(r) === m)}; }, add = (title, x, number, text) => out.push({title, who: and(x.l.map(r => r.who)), number, text});
    const top = most(r => r.total), wins = most(r => r.wins), cap = most(r => r.cap), bench = most(r => r.bench), hits = most(r => r.hits), bad = most(r => -r.luck), good = most(r => r.luck);
    const deals = rows.flatMap(r => r.deals.map(d => ({...d, r}))).sort((a, b) => b.net - a.net), best = deals[0], worst = deals.at(-1), plus = x => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x);
    const one = rows.flatMap(r => [...r.net].map(([g, p]) => ({g, p, r}))).sort((a, b) => b.p - a.p)[0];
    add("Number one", top, top.n, "points, the most in the league. Enjoy it while it lasts.");
    add("Weekly winner", wins, wins.n, `gameweek${wins.n === 1 ? "" : "s"} won${wins.l.length > 1 ? " each" : ""}. Nobody else has more.`);
    add("Best week", {l: [one.r]}, one.p, `points in gameweek ${one.g}. We still hear about it.`);
    add("Captain king", cap, cap.n, "points from captains. The armband is in good hands.");
    if (best?.net > 0) add("Best transfer", {l: [best.r]}, plus(best.net), `${name(best.in)} in, ${name(best.out)} out, GW${best.gw}. Counted over ${best.weeks} gameweek${best.weeks === 1 ? "" : "s"}.`);
    if (worst?.net < 0) add("Worst transfer", {l: [worst.r]}, plus(worst.net), `${name(worst.in)} in, ${name(worst.out)} out, GW${worst.gw}. Counted over ${worst.weeks} gameweek${worst.weeks === 1 ? "" : "s"}.`);
    add("Bench disaster", bench, bench.n, `points left on the bench. That is ${Math.round(bench.n / 50) || 1} whole gameweek${bench.n >= 75 ? "s" : ""}.`);
    if (rated.length) { add("Unluckiest", bad, plus(-Math.round(bad.n)), `points compared with the prediction since GW${rated[0]}, the worst in the league. The world is not fair.`);
      add("Luckiest", good, plus(Math.round(good.n)), `points compared with the prediction since GW${rated[0]}, the best in the league. Or is it skill?`); }
    if (hits.n > 0) add("Impatient", hits, hits.n, "points paid for extra transfers. Patience is free.");
    return {from: gws[0], gw: gws.at(-1), list: out, rows};
  },
};
if (typeof module !== "undefined") { global.FPLSeason = require("./season.js"); global.FPLPaperLines = require("./paper-lines.js"); module.exports = FPLPaper; }
