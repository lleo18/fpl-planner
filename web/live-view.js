"use strict";
/* The Live page: your squad with points as they come in, and a Text TV screen next to it.
   app.js passes in what it already knows (players, chosen team, how to ask FPL) and calls view(), click() and start(). */
window.FPLLiveView = app => {
  const {esc, byE, clubs, ask, shirt} = app, MINUTE = 6e4, TYPE = ["", "GKP", "DEF", "MID", "FWD"];
  let V = null, timer = 0, page = 201, digits = "", all = false;          // V: everything fetched for the team on screen
  const who = id => byE.get(id) || {n: "New player", t: "?", p: "MID"}, name = id => esc(who(id).n);
  const time = d => new Date(d).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});
  const day = d => new Date(d).toLocaleDateString("en-GB", {weekday: "short"});
  const plus = x => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x), many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const th = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const clock = f => f.finished_provisional || f.finished ? "FT" : f.started ? `${f.minutes}'` : f.kickoff_time ? `${day(f.kickoff_time)} ${time(f.kickoff_time)}` : "Postponed";

  /* ---------- fetching ---------- */
  const fixturesPath = gw => `fixtures/?event=${gw}`, broken = x => !x || x.error;
  async function update() {
    clearTimeout(timer); const entry = app.entry(); if (!app.open() || !entry) return;
    if (V?.entry !== entry) V = {entry};
    const v = V, first = !v.data;
    try {
      const [status, ...rest] = await ask(["event-status/", ...(v.gw ? [`event/${v.gw}/live/`, fixturesPath(v.gw)] : [])]);
      if (broken(status) || !status.status?.length) throw 0;
      let [live, fixtures] = rest; const gw = status.status[0].event;
      if (gw !== v.gw) {
        const [l, f, picks, history, moves] = await ask([`event/${gw}/live/`, fixturesPath(gw), `entry/${entry}/event/${gw}/picks/`, `entry/${entry}/history/`, `entry/${entry}/transfers/`]);
        if (picks?.error === 404) { v.error = `FPL has no GW${gw} squad for this team.`; throw 1; }
        if ([l, f, picks, history].some(broken)) throw 0;
        [live, fixtures] = [l, f]; Object.assign(v, {gw, picks, history, moves: broken(moves) ? null : moves.filter(t => t.event === gw), x: null, rivals: null, league: null});
      }
      if (broken(live) || broken(fixtures)) throw 0;
      v.x ??= await app.predicted(gw);
      fixtures.sort((a, b) => (a.kickoff_time || "9").localeCompare(b.kickoff_time || "9") || a.id - b.id);
      v.data = {live, fixtures}; v.at = Date.now(); v.error = ""; remember(v);
    } catch (e) { if (e !== 1) v.error = e?.message === "400" ? "old" : "down"; }
    if (V !== v || !app.open()) return;
    app.render(); if (first && v.data) league();
    const soon = v.data?.fixtures.some(f => f.kickoff_time && !f.finished && new Date(f.kickoff_time) - Date.now() < 5 * MINUTE);
    timer = setTimeout(() => document.hidden ? 0 : update(), soon && !v.error ? MINUTE : 5 * MINUTE);
  }
  /* the squads of a mini-league change only at the deadline, so they are fetched once */
  async function league(id = app.league()) {
    const v = V; if (!v?.data || !id || v.league?.id === +id) return;
    const job = v.league = {id: +id, busy: true}; v.rivals = null; app.render();
    try {
      const table = await app.standings(id); if (broken(table)) throw 0;
      const rows = table.standings.results.filter(r => r.entry !== v.entry), from = table.league.start_event || 1;
      const got = await ask(rows.flatMap(r => [`entry/${r.entry}/event/${v.gw}/picks/`, `entry/${r.entry}/history/`]));
      if (v.league !== job) return;
      v.rivals = rows.map((r, i) => ({entry: r.entry, team: r.entry_name, name: r.player_name, picks: got[2 * i], history: got[2 * i + 1]})).filter(r => !broken(r.picks) && !broken(r.history));
      v.league = {id: +id, from, name: table.league.name, more: table.standings.has_next, top: table.standings.results.length, gone: rows.length - v.rivals.length};
    } catch { if (v.league === job) v.league = {id: +id, error: "FPL didn't send this league. Try again in a few minutes."}; }
    if (V === v && app.open()) app.render();
  }
  /* points before this gameweek, counted from the league's first gameweek */
  const before = (history, gw, from = 1) => { const at = n => history.current.filter(h => h.event <= n).at(-1)?.total_points || 0; return at(gw - 1) - at(from - 1); };

  /* ---------- squad news ---------- */
  /* FPL doesn't say when something happened. If this page was open when it appeared, the match minute is a fair guess. */
  const SEEN = "fpl-live-seen";
  function remember(v) {
    v.all = FPLLive.players(v.data); v.me = FPLLive.score(v.picks, v.all);
    let s; try { s = JSON.parse(localStorage[SEEN]); } catch {}
    const key = v.gw + "-" + v.entry; if (s?.key !== key) s = {key, at: 0, n: 0, keys: {}};
    const watching = Date.now() - s.at < 3 * MINUTE, now = {}; s.n++;
    v.events = FPLLive.events(v.me);
    for (const e of v.events) { now[e.key] = s.keys[e.key] || [s.n, watching && !e.done ? e.match.minutes : 0]; [e.order, e.minute] = now[e.key]; }
    s.keys = now; s.at = Date.now(); try { localStorage[SEEN] = JSON.stringify(s); } catch {}
    v.events.sort((a, b) => b.order - a.order || (b.match.kickoff_time || "").localeCompare(a.match.kickoff_time || "") || Math.abs(b.points) - Math.abs(a.points) || (a.key < b.key ? -1 : 1));
    const used = {};                          // the same line never appears twice while others are left
    for (const e of [...v.events].sort((a, b) => a.order - b.order || (a.key < b.key ? -1 : 1))) {
      const lines = FPLComments[e.kind], taken = used[e.kind] ??= []; let i = [...(v.gw + e.key)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % lines.length;
      if (taken.length >= lines.length) taken.length = 0; while (taken.includes(i)) i = (i + 1) % lines.length; taken.push(i);
      const home = clubs[e.match.team_h], away = clubs[e.match.team_a], club = who(e.id).t, full = {...e, name: who(e.id).n, club: app.club(club), opp: app.club(club === home ? away : home), pts: e.points, other: e.other ? who(e.other).n : ""};
      e.text = lines[i].replace(/\{(\w+)\}/g, (_, k) => full[k] ?? "");
    }
  }
  const TONE = {good: ["goal", "brace", "hattrick", "goal4", "assist", "assist2", "haul", "clean", "saves", "pensave", "defcon", "bonus", "bonusmaybe", "subin"], bad: ["penmiss", "owngoal", "red", "yellow", "conceded", "capblank"], bench: ["benchpain", "benchluck"]};
  const tone = k => Object.keys(TONE).find(t => TONE[t].includes(k)) || "dry";
  const match = f => `${clubs[f.team_h]} ${f.started ? `${f.team_h_score}–${f.team_a_score}` : "–"} ${clubs[f.team_a]}`;
  /* The score now is shown once at the top. Beside an event it would read as the score when it happened, which FPL doesn't tell. */
  const yoursIn = f => V.me.rows.filter(p => p.matches.some(m => m.f.id === f.id));
  const coming = () => { const l = V.data.fixtures.filter(f => !f.started && f.kickoff_time && yoursIn(f).length).slice(0, 7 - Math.min(5, V.events.length));
    return l.length ? `<h4 class="tt-dry">Still to come</h4>${l.map(f => `<div class="tt-item"><p class="tt-meta"><span>${clubs[f.team_h]}–${clubs[f.team_a]}</span><span>${clock(f)}</span></p><p>${yoursIn(f).map(p => name(p.id)).join(", ")}</p></div>`).join("")}` : ""; };
  function news() {
    const next = V.data.fixtures.find(f => !f.started && f.kickoff_time), on = V.data.fixtures.filter(f => f.started && !f.finished_provisional), mine = V.me.toPlay;
    if (!V.events.length) return `${on.length ? `<p class="tt-c">${on.map(f => `${match(f)} ${clock(f)}`).join("<br>")}</p><p>${V.me.playing ? `${V.me.rows.filter(p => p.mult && p.on).map(p => name(p.id)).join(", ")} on the pitch. Nothing big has happened yet.` : "None of your players are in this one. Just enjoy the football."}</p>` : ""}<p class="tt-c">${next ? `${on.length ? "Next:" : "Nothing yet."} ${match(next)} kicks off ${clock(next)}.` : "Nothing to report."}</p><p>${many(mine, "player")} of yours still to play. Stay calm. Get snacks.</p>` + coming();
    const yours = on.filter(f => yoursIn(f).length);
    return (yours.length ? `<p class="tt-c">${yours.map(f => `Now: ${match(f)} ${clock(f)}`).join("<br>")}</p>` : "") + V.events.slice(0, all ? 30 : 8).map(e => `<div class="tt-item"><p class="tt-meta"><span>${e.minute ? `${e.minute}' ` : ""}${clubs[e.match.team_h]}–${clubs[e.match.team_a]}</span><b>${e.total ? `${e.points} pts` : e.points ? plus(e.points) : ""}</b></p><p class="tt-${tone(e.kind)}">${esc(e.text)}</p></div>`).join("") + (V.events.length > 8 && !all ? `<button class="tt-more" data-ttx="more">Older news (${Math.min(30, V.events.length) - 8})</button>` : "") + coming();
  }
  function matches() {
    const own = new Set(V.me.rows.map(p => p.id)); let last = "";
    return V.data.fixtures.map(f => { const d = f.kickoff_time ? new Date(f.kickoff_time).toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long"}) : "No date yet", head = d !== last ? `<p class="tt-c">${d}</p>` : ""; last = d;
      const list = (k, side) => ((f.stats.find(s => s.identifier === k) || {})[side] || []).map(x => `<span class="${own.has(x.element) ? "tt-dry" : ""}">${name(x.element)}${x.value > 1 ? " " + x.value : ""}${k === "own_goals" ? " (og)" : ""}</span>`);
      const scorers = [["h", "a"], ["a", "h"]].map(([s, o]) => [...list("goals_scored", s), ...list("own_goals", o)].join(", "));
      const mine = V.me.rows.filter(p => p.matches.some(m => m.f === f)).map(p => name(p.id));
      return `${head}<div class="tt-item"><p class="tt-match"><span>${esc(app.club(clubs[f.team_h]))}</span><b>${f.started ? `${f.team_h_score}–${f.team_a_score}` : "–"}</b><span>${esc(app.club(clubs[f.team_a]))}</span><span class="${f.started && !f.finished_provisional ? "tt-good" : "tt-c"}">${f.started || !f.kickoff_time ? clock(f) : time(f.kickoff_time)}</span></p>${scorers.some(Boolean) ? `<p class="tt-goals"><span>${scorers[0]}</span><span>${scorers[1]}</span></p>` : ""}${!f.started && mine.length ? `<p class="tt-dry">Yours: ${mine.join(", ")}</p>` : ""}</div>`; }).join("") + `<p class="tt-dry">Yellow: your players</p>`;
  }
  /* everyone in the league with live points, best first */
  function standings() {
    const at = (r, me) => { const s = me ? V.me : FPLLive.score(r.picks, V.all), b = before(r.history, V.gw, V.league.from); return {...r, me, s, start: b, total: b + s.points}; };
    const rows = [at({entry: V.entry, team: app.name(), picks: V.picks, history: V.history}, true), ...V.rivals.map(r => at(r))];
    rows.forEach(r => { r.was = 1 + rows.filter(x => x.start > r.start).length; r.rank = 1 + rows.filter(x => x.total > r.total).length; });
    return rows.sort((a, b) => b.total - a.total || b.s.points - a.s.points);
  }
  const move = r => r.rank < r.was ? `<span class="tt-good" title="Up ${r.was - r.rank}">▲${r.was - r.rank}</span>` : r.rank > r.was ? `<span class="tt-bad" title="Down ${r.rank - r.was}">▼${r.rank - r.was}</span>` : `<span class="tt-c" title="No change">=</span>`;
  const chooser = () => { const list = app.leagues(); return list?.length ? `<label class="tt-pick">Mini-league<select id="livelg">${[...(V.league ? [] : [["", "Choose a league"]]), ...list].map(([k, t]) => `<option value="${k}"${k === V.league?.id ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` : ""; };
  const needLeague = () => !V.league ? `<p>${!app.leagues() ? "Getting your mini-leagues…" : app.leagues().length ? "Choose a mini-league." : `You aren't in a mini-league with ${app.most} managers or fewer.`}</p>` : V.league.busy ? `<p>Getting the squads in this league…</p>` : V.league.error ? `<p class="tt-bad">${esc(V.league.error)}</p>` : !V.rivals.length ? `<p>Nobody else here has a squad this gameweek.</p>` : "";
  function table() {
    return chooser() + (needLeague() || `<table class="tt-table"><thead><tr><th>#</th><th><span class="vh">Change</span></th><th>Team</th><th>Left</th><th>GW</th><th>Total</th></tr></thead><tbody>${standings().map(r => `<tr class="${r.me ? "tt-you" : ""}"><td>${r.rank}</td><td>${move(r)}</td><td><span class="tt-cut">${esc(r.team)}</span></td><td>${r.s.playing + r.s.toPlay}</td><td>${r.s.points}</td><td>${r.total}</td></tr>`).join("")}</tbody></table><p class="tt-c">Left: players who still have minutes to come. Expected bonus and automatic subs are included.${V.league.more ? ` Top ${V.league.top} and you.` : ""}${V.league.gone ? ` ${V.league.gone} without a squad left out.` : ""}</p>`);
  }
  function cheer() {
    const stop = needLeague(); if (stop) return chooser() + stop;
    const {help, hurt} = FPLLive.cheer(V.me, V.rivals.map(r => FPLLive.score(r.picks, V.all)), V.all);
    const row = (x, good) => { const p = V.all.get(x.id), f = p.matches.find(m => m.state !== "done").f;
      return `<div class="tt-item"><p class="tt-meta"><span><b class="${good ? "tt-good" : "tt-bad"}">${name(x.id)}</b> ${clubs[f.team_h]}–${clubs[f.team_a]}</span><span>${clock(f)}</span></p><p>${x.what === "goal" ? "Goal" : "Clean sheet"}: ${x.swings.slice(0, 3).map(([d, n]) => `${plus(d)} on ${n}`).join(", ")}</p></div>`; };
    if (!help.length && !hurt.length) return chooser() + `<p>No player left who changes anything between you and the others. You can relax.</p>`;
    return chooser() + `<p class="tt-c">Points you gain or lose on the ${many(V.rivals.length, "rival")} in ${esc(V.league.name)}</p><h4 class="tt-good">Shout for these</h4>${help.slice(0, 7).map(x => row(x, 1)).join("") || "<p>Nobody right now.</p>"}<h4 class="tt-bad">Hide behind the sofa</h4>${hurt.slice(0, 7).map(x => row(x)).join("") || "<p>Nobody can hurt you. Enjoy it.</p>"}`;
  }
  const f1 = x => (Math.round(x * 10) / 10).toFixed(1), pm = x => (x < -.049 ? "−" : "+") + f1(Math.abs(x));
  function forecast() {
    if (!V.x) return `<p>No saved predictions for GW${V.gw}.</p>`;
    const f = FPLLive.forecast(V.me, V.x), d = f.got - f.want, good = f.rows.filter(r => r.diff > 0).slice(0, 5), bad = f.rows.filter(r => r.diff < 0).slice(-5).reverse();
    if (!f.over) return `<p>The planner expects ${f1(f.total)} points from your team. None of your players has finished a match yet.</p>`;
    const row = r => `<tr><td>${name(r.id)}</td><td>${f1(r.want)}</td><td>${r.got}</td><td class="${r.diff > 0 ? "tt-good" : "tt-bad"}">${pm(r.diff)}</td></tr>`, head = `<thead><tr><th>Player</th><th>Expected</th><th>Got</th><th><span class="vh">Difference</span></th></tr></thead>`;
    const say = Math.abs(d) < 4 ? "Very close to the prediction." : d > 15 ? "Wow! The prediction was way too low." : d > 0 ? "Better than expected. Well done, you." : d < -15 ? "Much worse than expected. Ouch." : "A bit worse than expected. Blame the planner.";
    return `<p class="tt-big ${d >= 0 ? "tt-good" : "tt-bad"}">${pm(d)}</p><p>${f.over < f.size ? `After ${f.over} of ${f.size} players` : "Final"}: ${f.got} points, ${f1(f.want)} expected. ${say}</p>
      ${good.length ? `<h4 class="tt-good">Beat the prediction</h4><table class="tt-table tt-first">${head}<tbody>${good.map(row).join("")}</tbody></table>` : ""}${bad.length ? `<h4 class="tt-bad">Fell short</h4><table class="tt-table tt-first">${head}<tbody>${bad.map(row).join("")}</tbody></table>` : ""}<p class="tt-c">The captain's numbers include the armband.${V.me.cost ? ` Your −${V.me.cost} for transfers is not in these numbers.` : ""}</p>`;
  }
  function recap() {
    if (!V.me.rows.some(p => p.played)) return `<p>None of your players has played yet, so you have made no mistakes. Yet.</p>`;
    const r = FPLLive.recap(V.me, V.all, V.moves || []), part = (title, points, text, tone) => `<div class="tt-item"><p class="tt-meta"><span>${title}</span><b>${points}</b></p><p class="tt-${tone}">${text}</p></div>`, names = l => l.map(name).join(", ");
    const c = r.captain, t = r.transfers, b = r.bench;
    return `${r.done ? "" : `<p class="tt-c">So far. Some of your players are still to finish.</p>`}
      ${part("Best pick", `${r.best.points * r.best.mult} pts`, `${name(r.best.id)}. Good choice!`, "good")}
      ${c ? part("Captain", `${c.points} pts`, c.waiting ? `${name(c.id)}. Still to finish, so no judgement yet.` : c.lost ? `${name(c.id)}. ${name(c.star)} would have given you ${c.lost} more.` : `${name(c.id)}. Nobody in your eleven would have been better.`, c.lost ? "dry" : "good") : ""}
      ${part("Worst bench decision", b ? `−${b.lost}` : "", b ? `${name(b.id)} sat on your bench while ${name(b.over)} played.` : V.me.chip === "bboost" ? "Bench boost. Nobody was left out." : "None. You left the right players on the bench.", b ? "bad" : "good")}
      ${!V.moves ? "" : t ? part("Transfers", plus(t.net) || "0", t.in.length > 4 ? `${t.in.length} new players got ${t.got} points. The ones you sold got ${t.lost}.` : `${names(t.in)} got ${t.got}. ${names(t.out)}, now sold, got ${t.lost}.${t.cost ? ` The hit cost ${t.cost}.` : ""}`, t.net > 0 ? "good" : t.net < 0 ? "bad" : "dry") : part("Transfers", "", "You made no transfers.", "dry")}`;
  }
  const PAGES = [[201, "Squad news", "r", news], [202, "Matches", "g", matches], [203, "League", "y", table], [204, "Cheer for", "c", cheer], [205, "Prediction", "w", forecast], [206, "Recap", "m", recap]];
  const stamp = () => new Date().toLocaleString("en-GB", {weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"}).replace(",", "");
  const screen = () => { const [n, title, , body] = PAGES.find(p => p[0] === page);
    return `<section class="tt" aria-label="Text TV"><p class="tt-top"><span id="tt-no">${digits ? digits.padEnd(3, "-") : n}</span><span>TEXT TV</span><span id="tt-clock">${stamp()}</span></p><h3 class="tt-title">${title}</h3><div class="tt-body">${body()}</div><div class="tt-keys">${PAGES.map(([k, t, c]) => `<button class="tt-${c}" data-ttx="${k}" aria-pressed="${k === page}">${t}</button>`).join("")}</div></section>`; };

  /* ---------- the scoreboard ---------- */
  const plates = x => `<span class="plates">${[...String(x)].map(c => `<i>${c === "-" ? "−" : c}</i>`).join("")}</span>`;
  const did = ms => [["goals_scored", "goal"], ["assists", "assist"], ["penalties_saved", "penalty save"], ["own_goals", "own goal"], ["red_cards", "red card"]].map(([k, t]) => [ms.reduce((a, m) => a + (m.stats[k]?.value || 0), 0), t]).filter(([n]) => n).map(([n, t]) => n > 1 ? many(n, t) : t).join(", ");
  const best = l => [...l].sort((a, b) => b.points * (b.mult || 1) - a.points * (a.mult || 1));
  const scorer = (p, ms) => `<li><b>${p.points * (p.mult || 1)}</b><span>${name(p.id)}</span><small>${[did(ms), p.mult ? "" : "on your bench"].filter(Boolean).join(", ")}</small></li>`;
  function game(f) {
    const mine = yoursIn(f);
    return `<div class="game"><p class="teams"><span>${esc(app.club(clubs[f.team_h]))}</span>${f.started ? `<span class="goals">${plates(f.team_h_score ?? 0)}${plates(f.team_a_score ?? 0)}</span>` : `<span class="ko">${clock(f)}</span>`}<span>${esc(app.club(clubs[f.team_a]))}</span></p>
      ${f.started ? `<p class="min"><span class="dot"></span>${clock(f)}</p><ul>${best(mine).map(p => scorer(p, p.matches.filter(m => m.f.id === f.id))).join("") || "<li class=\"nobody\">None of your players in this one</li>"}</ul>` : `<p class="min">${mine.map(p => name(p.id)).join(", ") || "None of your players in this one"}</p>`}</div>`;
  }
  function games(on, over) {
    if (on.length) {                                        // matches with your players; the others are on the Matches page of Text TV
      const mine = on.filter(f => yoursIn(f).length).sort((a, b) => yoursIn(b).length - yoursIn(a).length), l = mine.length ? mine : on;
      return `<div class="games${l.length > 1 ? " many" : ""}">${l.map(game).join("")}</div>`;
    }
    if (over) return `<div class="games"><div class="game"><p class="min">All matches finished. Your best players:</p><ul>${best(V.me.rows.filter(p => p.mult)).slice(0, 3).map(p => scorer(p, p.matches)).join("")}</ul></div></div>`;
    const next = V.data.fixtures.filter(f => !f.started && f.kickoff_time), l = next.filter(f => f.kickoff_time === next[0]?.kickoff_time);
    return l.length ? `<div class="games next${l.length > 1 ? " many" : ""}">${l.map(game).join("")}</div>` : "";
  }

  /* ---------- the pitch ---------- */
  function card(p) {
    const f = (p.matches.find(m => m.state === "on") || p.matches.find(m => m.state === "later") || p.matches.at(-1))?.f, started = p.matches.some(m => m.state !== "later");
    const badge = p.id === V.me.armband && p.mult > 1 ? (p.mult === 3 ? "3×C" : "C") : p.cap ? "C" : p.vice ? "V" : "", shown = p.points * (p.mult || 1);
    const note = p.sub === "in" ? "sub in" : p.sub === "out" ? "sub out" : "";
    return `<button class="pl lv${p.on ? " on" : ""}${p.sub === "out" || p.out ? " off" : ""}${started || !f ? "" : " wait"}" data-live="${p.id}" aria-label="${name(p.id)}${badge ? ", " + badge : ""}, ${started ? shown + " points" : "not started"}${note ? ", " + note : ""}">${badge ? `<span class="badge">${badge}</span>` : ""}${shirt(who(p.id))}<span class="tag"><span class="nm"><span>${name(p.id)}</span></span><span class="lv-p">${started ? shown : f ? clock(f) : "–"}</span><small>${note ? `<b>${note}</b>` : f ? `${clubs[f.team_h]}–${clubs[f.team_a]}${started ? ` <span>${clock(f)}</span>` : ""}` : "no match"}</small></span></button>`;
  }
  function detail(id) {
    const p = V.me.rows.find(p => p.id === id); if (!p) return;
    const LABEL = {minutes: "Minutes", goals_scored: "Goals", assists: "Assists", clean_sheets: "Clean sheet", goals_conceded: "Goals conceded", own_goals: "Own goals", penalties_saved: "Penalties saved", penalties_missed: "Penalties missed", yellow_cards: "Yellow cards", red_cards: "Red cards", saves: "Saves", bonus: "Bonus", defensive_contribution: "Defensive actions"};
    const rows = p.matches.map(m => `<h3>${match(m.f)}, ${clock(m.f)}</h3><table><thead><tr><th>What</th><th>How many</th><th>Points</th></tr></thead><tbody>${Object.entries(m.stats).map(([k, s]) => `<tr><td>${k === "bonus" && m.maybe ? "Expected bonus" : LABEL[k] || esc(k.replaceAll("_", " "))}</td><td>${s.value}</td><td>${s.points}</td></tr>`).join("")}${m.bonus ? `<tr><td>Expected bonus</td><td>–</td><td>${m.bonus}</td></tr>` : ""}</tbody></table>`).join("");
    const s = p.stats, xg = +s.expected_goals || 0, xa = +s.expected_assists || 0;
    app.dialog(`<div class="det"><button class="x" data-act="close">Close</button><h2>${name(id)}</h2><p class="muted">${p.points} points${p.mult > 1 ? `, ×${p.mult} with the armband: ${p.points * p.mult}` : !p.mult ? ", not counted for your team" : ""}${V.x?.[id] != null ? `. Predicted ${f1(V.x[id])}` : ""}</p>${rows || "<p>No match this gameweek.</p>"}<p class="muted small" style="margin-top:12px">Chances worth ${xg.toFixed(2)} goals and ${xa.toFixed(2)} assists. Bonus score ${s.bps ?? 0}.</p></div>`);
  }

  function view() {
    const entry = app.entry(), wrap = x => `<div class="wrap" style="padding-top:24px"><h2>Live</h2>${x}</div>`;
    if (!entry) return wrap(`<p class="muted" style="max-width:68ch">Live points need your FPL team ID. This team was added by hand, so add it again with its ID: choose “Add a team…” at the top of the page.</p>`);
    if (V?.entry !== entry) setTimeout(update);
    if (V?.entry !== entry || !V.data) return wrap(V?.error && V.entry === entry ? `<p class="hint" role="alert">${V.error === "old" ? "Live isn't switched on yet. The service that fetches FPL data needs its new version first." : V.error === "down" ? esc(app.down) : esc(V.error)}</p>` : `<p role="status">Getting live points…</p>`);
    const me = V.me, on = V.data.fixtures.filter(f => f.started && !f.finished_provisional && !f.finished), over = V.data.fixtures.every(f => f.finished_provisional || f.finished || !f.kickoff_time);
    app.leagues();                                          // starts fetching your leagues, for your place at the top
    const lg = V.league, r = lg && V.rivals?.length ? standings().find(r => r.me) : null, xi = me.rows.slice(0, 11), fact = (n, t) => `<li><b>${n}</b> ${t}</li>`;
    return `<section class="board"><div class="wrap"><div class="you"><h2>${esc(app.name())}, GW${V.gw}</h2><p class="total">${plates(me.points)}<span>points</span></p><ul class="facts">
      ${r ? fact(th(r.rank), `of ${V.rivals.length + 1} in ${esc(lg.name)}`) : ""}${V.x ? fact(f1(FPLLive.forecast(me, V.x).total), "predicted") : ""}${over ? "" : fact(me.playing, "playing now") + fact(me.toPlay, "still to play")}${me.extra ? fact(me.extra, "expected bonus, included") : ""}</ul></div>${games(on, over)}</div></section>
      <div class="ground"><div class="wrap"><section class="left">
      ${V.error ? `<p class="hint" role="status">FPL isn't answering right now. These numbers are from ${time(V.at)}.</p>` : ""}
      <div class="field-of-play">${[1, 2, 3, 4].map(t => `<div class="line">${xi.filter(p => p.type === t).map(card).join("")}</div>`).join("")}</div>
      <div class="bench"><div class="small" style="padding-left:6px">Bench${me.chip === "bboost" ? ", counted with bench boost" : ""}</div><div class="line">${me.rows.slice(11).map(card).join("")}</div></div>
      </section>${screen()}
      <p class="small note">${on.length ? "Updates every minute while matches are on." : over ? "All matches are finished." : "Updates by itself once matches start."} Last update ${time(V.at)}.${me.cost ? ` Your −${me.cost} for transfers is taken off.` : ""} FPL's points can lag behind the match, and bonus and substitutions can change until FPL confirms them. Tap a player to see where the points come from.</p></div></div>`;
  }
  const go = n => { page = n; all = false; digits = ""; app.render(); };
  document.addEventListener("keydown", e => {                // type a page number, like on the remote
    if (!app.open() || !V?.data || !/^\d$/.test(e.key) || e.ctrlKey || e.altKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    digits += e.key; const no = document.getElementById("tt-no"); if (no) no.textContent = digits.padEnd(3, "-");
    if (digits.length === 3) { const n = +digits; digits = ""; if (PAGES.some(p => p[0] === n)) go(n); else if (no) setTimeout(() => no.textContent = page, 700); }
  });
  document.addEventListener("change", e => { if (e.target.id === "livelg" && e.target.value) { app.setLeague(+e.target.value); league(+e.target.value); } });
  setInterval(() => { const c = document.getElementById("tt-clock"); if (c) c.textContent = stamp(); }, 1000);
  return {view, start: update, league,
    click(d) { if (d.ttx === "more") { all = true; app.render(); return true; } if (d.ttx) { go(+d.ttx); return true; } if (d.live) { detail(+d.live); return true; } return false; }};
};
