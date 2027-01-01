"use strict";
/* The rules of a live gameweek. No page code here, so it can be tested alone.
   data: {live: FPL's event/N/live, fixtures: FPL's fixtures for that gameweek}. Players are FPL's own numbers (element). */
const FPLLive = {
  /* expected bonus in one match: the three best bonus scores get 3, 2 and 1, and equal scores share the better one.
     Early in a match the scores mean little, so nothing is expected before the hour. FPL usually counts its own expected
     bonus into the points during the match. Then nothing is added here, but it isn't final until the match is "finished". */
  bonus(fixture) {
    const of = k => { const s = (fixture.stats || []).find(x => x.identifier === k); return s ? [...s.h, ...s.a] : []; };
    if (!fixture.started || fixture.minutes < 60 || of("bonus").length) return new Map();         // nothing yet, or FPL already counts it
    const bps = of("bps").filter(x => x.value > 0), out = new Map();
    for (const x of bps) { const rank = 1 + bps.filter(y => y.value > x.value).length; if (rank <= 3) out.set(x.element, 4 - rank); }
    return out;
  },

  /* FPL lists some things per match only once they give points. With one match the gameweek total is the same number. */
  count: (p, m, stat) => m.stats[stat]?.value || (p.matches.length === 1 && p.stats[stat]) || 0,

  /* defensive actions so far and how many bring 2 points. Goalkeepers can't get them. type: 2 defender, 3 midfielder, 4 forward */
  defcon(p, m, type) { const need = {2: 10, 3: 12, 4: 12}[type]; return need && m.mins ? {n: FPLLive.count(p, m, "defensive_contribution"), need} : null; },

  /* everything about each player this gameweek: points, expected bonus and whether there are minutes left */
  players({live, fixtures}) {
    const byId = new Map(fixtures.map(f => [f.id, f])), bonus = new Map(fixtures.map(f => [f.id, FPLLive.bonus(f)])), out = new Map();
    for (const e of live.elements) {
      const matches = e.explain.filter(x => byId.has(x.fixture)).map(x => { const f = byId.get(x.fixture), stats = {};
        for (const s of x.stats) stats[s.identifier] = {value: s.value, points: s.points + (s.points_modification || 0)};
        return {f, stats, mins: stats.minutes?.value || 0, bonus: bonus.get(f.id).get(e.id) || 0, maybe: bonus.get(f.id).get(e.id) || (!f.finished && stats.bonus?.points) || 0, state: f.finished_provisional || f.finished ? "done" : f.started ? "on" : "later"}; });
      const sum = k => matches.reduce((a, m) => a + m[k], 0), left = matches.filter(m => m.state !== "done").length, s = e.stats;
      out.set(e.id, {id: e.id, stats: s, matches, extra: sum("maybe"), left, points: s.total_points + sum("bonus"), on: matches.some(m => m.state === "on"),
        played: s.minutes > 0 || !!s.played, out: !left && !(s.minutes > 0 || s.played)});
    }
    return out;
  },

  /* One manager's live score. Players who didn't appear are replaced from the bench in order, keeping a legal line-up.
     A substitute who hasn't played yet already holds the place, as FPL decides only at the end of the gameweek. */
  score(picks, all) {
    const none = id => ({id, stats: {}, matches: [], extra: 0, left: 0, points: 0, on: false, played: false, out: true});
    const rows = [...picks.picks].sort((a, b) => a.position - b.position).map(x => ({...(all.get(x.element) || none(x.element)), type: x.element_type, slot: x.position, cap: x.is_captain, vice: x.is_vice_captain, mult: 0, sub: ""}));
    const chip = picks.active_chip, xi = rows.slice(0, 11), bench = rows.slice(11), least = {1: 1, 2: 3, 3: 2, 4: 1};
    let team = chip === "bboost" ? rows : xi;
    if (chip !== "bboost") for (const p of xi.filter(p => p.out)) {
      const legal = b => { if ((p.type === 1) !== (b.type === 1)) return false; const n = {}; team.forEach(q => { const t = q === p ? b.type : q.type; n[t] = (n[t] || 0) + 1; }); return [1, 2, 3, 4].every(t => (n[t] || 0) >= least[t]); };
      const b = bench.find(b => !b.sub && !b.out && legal(b)); if (!b) continue;
      b.sub = "in"; p.sub = "out"; b.for = p.id; team = team.map(q => q === p ? b : q);
    }
    team.forEach(p => p.mult = 1);
    const cap = rows.find(p => p.cap), vice = rows.find(p => p.vice), armband = cap?.out && vice && !vice.out ? vice : cap;
    if (armband?.mult) armband.mult = chip === "3xc" ? 3 : 2;
    const sum = f => rows.reduce((a, p) => a + f(p) * p.mult, 0), count = f => team.filter(f).length, cost = picks.entry_history.event_transfers_cost || 0;
    return {rows, chip, cost, armband: armband?.id, points: sum(p => p.points) - cost, extra: sum(p => p.extra),
      playing: count(p => p.on), toPlay: count(p => p.left && !p.on), size: team.length};
  },

  /* What the next goal or clean sheet does to your league. rows: your players, rivals: their score() results.
     Each player gets swings like [[8, 2], [4, 3]]: 8 points on 2 rivals and 4 on 3. */
  cheer(me, rivals, all) {
    const GOAL = {1: 10, 2: 6, 3: 5, 4: 4}, type = new Map(), owned = s => new Map(s.rows.map(p => { type.set(p.id, p.type); return [p.id, p.mult]; }));
    const mine = owned(me), theirs = rivals.map(owned), out = [];
    for (const [id, t] of type) {
      const p = all.get(id); if (!p?.left) continue;
      const clean = t < 3, open = p.matches.some(m => m.state === "later" || (m.state === "on" && m.mins > 0 && !FPLLive.count(p, m, "goals_conceded"))), worth = clean && open ? 4 : GOAL[t];
      if (t === 1 && !open) continue;                                         // nobody waits for a goalkeeper's goal
      const swings = new Map(); let net = 0;
      for (const r of theirs) { const d = ((mine.get(id) || 0) - (r.get(id) || 0)) * worth; if (d) { swings.set(d, (swings.get(d) || 0) + 1); net += d; } }
      if (net) out.push({id, what: clean && open ? "clean sheet" : "goal", net, mine: mine.get(id) || 0, swings: [...swings].sort((a, b) => net > 0 ? b[0] - a[0] : a[0] - b[0])});
    }
    const now = x => all.get(x.id).on ? 1 : 0;                                // players on the pitch right now come first
    return {help: out.filter(x => x.net > 0).sort((a, b) => now(b) - now(a) || b.net - a.net), hurt: out.filter(x => x.net < 0).sort((a, b) => now(b) - now(a) || a.net - b.net)};
  },

  /* Points against the prediction made before the deadline. x: {player: predicted points}. The bet is the eleven you picked, so a
     substitute's points are a bonus on top. Players whose matches aren't over don't count in "got" and "want" yet. */
  forecast(me, x) {
    const k = me.chip === "3xc" ? 3 : 2, rows = me.rows.map(p => { const bet = p.slot <= 11 || me.chip === "bboost" ? p.cap ? k : 1 : 0;
      return {id: p.id, want: (x[p.id] || 0) * bet, got: p.points * p.mult, done: !p.left, counted: bet || p.mult}; }).filter(r => r.counted);
    const sum = (l, f) => l.reduce((a, r) => a + r[f], 0), over = rows.filter(r => r.done);
    return {total: sum(rows, "want") - me.cost, got: sum(over, "got"), want: sum(over, "want"), over: over.length, size: rows.length,
      rows: over.map(r => ({...r, diff: r.got - r.want})).sort((a, b) => b.diff - a.diff)};
  },

  /* The decisions of the gameweek, judged by what happened. moves: this gameweek's transfers from FPL. */
  recap(me, all, moves) {
    const on = me.rows.filter(p => p.mult), best = [...on].sort((a, b) => b.points * b.mult - a.points * a.mult)[0];
    const arm = me.rows.find(p => p.id === me.armband), star = me.rows.filter(p => p.slot <= 11 && !p.left).sort((a, b) => b.points - a.points)[0];
    const captain = arm && {id: arm.id, points: arm.points * arm.mult, waiting: !!arm.left, star: star?.id, lost: arm.left || !star ? 0 : Math.max(0, star.points - arm.points) * Math.max(0, arm.mult - 1)};
    const least = {1: 1, 2: 3, 3: 2, 4: 1}, n = t => on.filter(p => p.type === t).length; let bench = null;
    for (const b of me.rows.filter(p => !p.mult && !p.left)) for (const s of on.filter(p => !p.left)) {
      const legal = b.type === s.type || (b.type !== 1 && s.type !== 1 && n(s.type) > least[s.type]), lost = b.points - s.points;
      if (legal && lost > (bench?.lost || 0)) bench = {id: b.id, over: s.id, lost}; }
    const inn = new Set(), out = new Set();          // a player bought and sold again in the same week cancels out
    for (const t of [...moves].sort((a, b) => a.time < b.time ? -1 : 1)) { if (inn.has(t.element_out)) inn.delete(t.element_out); else out.add(t.element_out); if (out.has(t.element_in)) out.delete(t.element_in); else inn.add(t.element_in); }
    const got = s => [...s].reduce((a, id) => a + (all.get(id)?.points || 0), 0);
    return {best, captain, bench, transfers: inn.size ? {in: [...inn], out: [...out], got: got(inn), lost: got(out), cost: me.cost, net: got(inn) - got(out) - me.cost} : null, done: me.rows.every(p => !p.left)};
  },

  /* What has happened to your players, one row per thing worth a comment. Only facts FPL reports.
     Each: {key, id, kind, points (for your team), match, done, ...numbers for the text} */
  events(me) {
    const out = [];
    for (const p of me.rows) {
      const counts = p.mult > 0, k = p.mult || 1, type = p.type, before = out.length;
      const add = (m, kind, points, more = {}) => out.push({key: `${p.id}-${m.f.id}-${kind}${more.n ?? ""}`, id: p.id, kind, points: counts ? points * k : 0, raw: points, mult: p.mult, match: m.f, done: m.state === "done", ...more});
      for (const m of p.matches) {
        const v = s => m.stats[s]?.value || 0, pt = s => m.stats[s]?.points || 0, done = m.state === "done";
        if (m.state === "later") continue;
        if (!counts) {                                                         // on your bench: only what hurts, or what you dodged
          const total = Object.values(m.stats).reduce((a, s) => a + s.points, 0) + m.bonus;
          if (total >= 6) add(m, "benchpain", total); else if (done && m.mins && total < 0) add(m, "benchluck", total);
          continue; }
        const goals = v("goals_scored"), assists = v("assists");
        for (let n = 1; n <= goals; n++) add(m, n === 1 ? "goal" : n === 2 ? "brace" : n === 3 ? "hattrick" : "goal4", pt("goals_scored") / goals, {n});
        for (let n = 1; n <= assists; n++) add(m, n === 1 ? "assist" : "assist2", pt("assists") / assists, {n});
        if (v("penalties_missed")) add(m, "penmiss", pt("penalties_missed"));
        if (v("penalties_saved")) add(m, "pensave", pt("penalties_saved"));
        if (v("own_goals")) add(m, "owngoal", pt("own_goals"));
        if (v("red_cards")) add(m, "red", pt("red_cards")); else if (v("yellow_cards")) add(m, "yellow", pt("yellow_cards"));
        if (pt("goals_conceded") < 0) add(m, "conceded", pt("goals_conceded"), {n: v("goals_conceded")});
        if (pt("saves") > 0) add(m, "saves", pt("saves"), {n: v("saves")});
        if (pt("defensive_contribution") > 0) add(m, "defcon", pt("defensive_contribution"), {actions: v("defensive_contribution")});
        /* close to the limit while still on the pitch. Someone whose minutes stand still has been taken off. */
        const def = FPLLive.defcon(p, m, type), short = def ? def.need - def.n : 99;
        if (m.state === "on" && short > 0 && short <= 3 && p.stats.starts && m.f.minutes - m.mins < 4) add(m, "close", 0, {actions: def.n, left: short, need: def.need});
        /* xG is for the whole gameweek, so skip it when there are two matches */
        const xg = p.matches.length === 1 ? +p.stats.expected_goals || 0 : 0, missed = !goals && xg >= .6;
        if (missed) add(m, "chances", 0, {xg: xg.toFixed(1)});
        if (!done) continue;
        if (!m.mins) { add(m, "absent", 0); continue; }
        if (pt("clean_sheets") > 0 && type < 3) add(m, "clean", pt("clean_sheets"));
        const sure = !m.maybe, b = m.maybe || pt("bonus");
        if (b) add(m, sure ? "bonus" : "bonusmaybe", b, {n: b});
        if (m.mins < 60 && !v("red_cards")) add(m, p.stats.starts ? "early" : "cameo", pt("minutes"), {mins: m.mins});
        if (short === 1) add(m, "near", 0, {actions: def.n});
        if (type > 2 && m.mins >= 60 && !goals && !assists && !missed && !pt("defensive_contribution")) add(m, k > 1 ? "capblank" : "blank", 0);
      }
      if (counts && p.points >= 12) out.splice(before, 0, {key: `${p.id}-haul`, id: p.id, kind: "haul", points: p.points * k, raw: p.points, mult: p.mult, match: p.matches.at(-1).f, done: !p.left, total: true});
      if (p.sub === "in" && p.played) out.push({key: `${p.id}-sub`, id: p.id, kind: "subin", points: p.points * k, raw: p.points, mult: p.mult, match: p.matches.at(-1).f, done: !p.left, total: true, other: p.for});
    }
    return out;
  },
};
if (typeof module !== "undefined") module.exports = FPLLive;
