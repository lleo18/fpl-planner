"use strict";
/* The Newspaper and Awards pages. Each is drawn as one picture in the browser, so the picture you share is the page you see.
   Names and squads of a league never leave this browser unless you share the picture yourself. */
window.FPLPaperView = app => {
  const {esc, ask, byE} = app, W = 1080, M = 56, YEL = "#ffc81f", RED = "#d42c17", INK = "#14202b", BIG = 20;      // awards need every squad of the season, so bigger leagues give their top 20
  const broken = x => !x || x.error, name = e => byE.get(e)?.n ?? "a former player", plus = x => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x);
  let Q = null, url = "", file = null, shot = "", said = "";      // Q: everything fetched for one league. shot: which picture is on screen

  /* ---------- fetching ---------- */
  async function open(id) {
    const job = Q = {id, busy: true, games: {}, issues: {}}; app.render();
    try {
      const table = await app.standings(id); if (broken(table)) throw 0;
      const l = table.standings.results, got = await ask(l.flatMap(r => [`entry/${r.entry}/history/`, `entry/${r.entry}/transfers/`]));
      job.managers = l.map((r, i) => ({entry: r.entry, team: r.entry_name, name: r.player_name, history: got[2 * i], moves: got[2 * i + 1], picks: {}})).filter(m => !broken(m.history) && !broken(m.moves));
      Object.assign(job, {name: table.league.name, from: table.league.start_event || 1, more: table.standings.has_next, top: l.length, lost: l.length - job.managers.length});
      const now = await game(job, app.gw); job.last = now.over ? app.gw : app.gw - 1; job.next = now.over ? null : now.ends; job.gw = job.last;
      if (job.managers.length < 2) throw 0;
    } catch { job.error = job.managers && job.managers.length < 2 ? "This league needs at least two managers with a team." : app.down; }
    job.busy = false; if (Q === job) app.render();
  }
  async function game(q, gw) {
    if (q.games[gw]) return q.games[gw];
    const [live, fixtures] = await ask([`event/${gw}/live/`, `fixtures/?event=${gw}`]); if (broken(live) || broken(fixtures)) throw 0;
    const f = fixtures.filter(f => f.kickoff_time), ends = f.map(f => f.kickoff_time).sort().at(-1);
    return q.games[gw] = {all: FPLLive.players({live, fixtures}), ends, over: f.length > 0 && f.every(f => f.finished_provisional || f.finished), sure: f.every(f => f.finished)};
  }
  async function picks(managers, gws) {
    const need = managers.flatMap(m => gws.filter(g => !m.picks[g]).map(g => [m, g])), got = await ask(need.map(([m, g]) => `entry/${m.entry}/event/${g}/picks/`));
    need.forEach(([m, g], i) => { if (!broken(got[i]) || got[i]?.error === 404) m.picks[g] = got[i]; else throw 0; });
  }
  /* works out an issue or the awards, draws the picture and shows it */
  async function make(q, key) {
    if (q.making === key) return; q.making = key; q.fault = "";
    try {
      if (key === "awards") {
        const weeks = await app.savedWeeks(app.gw); if (!weeks) throw 0;
        const own = q.managers.filter((m, i) => i < BIG || m.entry === app.entry()), gws = Object.keys(weeks).map(Number).filter(g => g >= q.from && g <= q.last); await picks(own, gws);
        q.issues.awards = {data: FPLPaper.awards(own, Object.fromEntries(gws.map(g => [g, weeks[g]])), name, q.from), cut: own.length < q.managers.length ? own.length : 0};
      } else {
        const g = await game(q, +key); await picks(q.managers, [+key]);
        q.issues[key] = {data: FPLPaper.issue(FPLPaper.week(q.managers, +key, g.all, q.from), +key, name, q.id), sure: g.sure, date: g.ends};
      }
      const i = q.issues[key]; if (i.data) i.blob = await picture(key === "awards" ? c => awards(c, q, i.data) : c => front(c, q, i));
    } catch { delete q.issues[key]; q.fault = app.down; }
    q.making = ""; if (Q === q && on()) app.render();
  }
  const on = () => ["paper", "awards"].includes(app.view());

  /* ---------- drawing ---------- */
  const font = (size, weight) => `${weight} ${size}px Archivo, system-ui, sans-serif`;
  /* draws twice: first to learn how tall the page gets, then for real */
  async function picture(draw) {
    const sample = JSON.stringify(Q.managers.map(m => m.name + m.team)) + Q.name + "ABCabc0123äöåÄÖÅčćđšžøæéüß−“”▲▼";
    await Promise.race([Promise.all([500, 600, 700, 800, 900].map(w => document.fonts.load(font(40, w), sample))).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
    const c = document.createElement("canvas"); c.width = W; c.height = 10; const H = Math.floor(draw(c.getContext("2d")));
    c.width = W * 1.5; c.height = H * 1.5; const x = c.getContext("2d"); x.scale(1.5, 1.5); draw(x);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(), "image/png"));
  }
  const box = (c, x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  function wrap(c, text, width) {
    const out = []; let row = "";
    for (const word of text.split(" ")) { const t = row ? row + " " + word : word; if (row && c.measureText(t).width > width) { out.push(row); row = word; } else row = t; }
    return [...out, row];
  }
  /* writes from the top y and returns the y below. With fit, the text shrinks until it takes at most that many lines. */
  function write(c, text, x, y, {size = 34, weight = 500, fill = INK, width = W - 2 * M, lead = 1.32, fit = 0, least = 24, align = "left", space = 0} = {}) {
    c.textAlign = align; c.textBaseline = "alphabetic"; if ("letterSpacing" in c) c.letterSpacing = "0px";
    const set = () => { c.font = font(size, weight); if ("letterSpacing" in c) c.letterSpacing = `${space * size}px`; return wrap(c, text, width); };
    let l = set(); while (fit && size > least && (l.length > fit || l.some(r => c.measureText(r).width > width))) { size -= 2; l = set(); }
    if (fit && l.length > fit) l = [...l.slice(0, fit - 1), l.slice(fit - 1).join(" ")];
    l = l.map(r => { if (c.measureText(r).width <= width) return r; while (r.length > 1 && c.measureText(r + "…").width > width) r = [...r].slice(0, -1).join(""); return r.trimEnd() + "…"; });
    c.fillStyle = fill; l.forEach((r, i) => c.fillText(r, x, y + size * (.5 + lead / 2 - .14) + i * size * lead)); if ("letterSpacing" in c) c.letterSpacing = "0px";
    return y + l.length * size * lead;
  }
  function head(c, q, title, left, right) {
    const y = write(c, title, M, 30, {size: 112, weight: 900, fit: 1, least: 44, lead: 1, space: -.03}) + 14;
    box(c, M, y, W - 2 * M, 6, INK); write(c, left, M, y + 15, {size: 32, weight: 700, lead: 1.2}); write(c, right, W - M, y + 15, {size: 32, weight: 700, lead: 1.2, align: "right"});
    box(c, M, y + 65, W - 2 * M, 2, INK); return y + 67;
  }
  /* the same shirt as on the planner's front page */
  function shirt(c, p, number, badge, x, y, scale) {
    const k = app.colours(p), P = d => new Path2D(d), body = P("M196 74q104 62 208 0l44 21v525H152V95Z"), edge = d => { c.strokeStyle = "#14202b4d"; c.lineWidth = 3; c.stroke(d); }, fill = (d, f) => { c.fillStyle = f; c.fill(d); };
    c.save(); c.translate(x, y); c.scale(scale, scale); c.beginPath(); c.arc(300, 300, 292, 0, 7); c.fillStyle = k.disc; c.fill();
    fill(P("M196 74 62 138 26 300l98 26 28-80V95zM404 74l134 64 36 162-98 26-28-80V95z"), k.b); edge(P("M196 74 62 138 26 300l98 26 28-80M404 74l134 64 36 162-98 26-28-80")); fill(body, k.a);
    if (k.stripe) fill(P("M164 90h20v530h-20zM416 90h20v530h-20z"), k.stripe);
    fill(P("M390 620 420 240 448 95v525zM152 620V240l22 380z"), "#14202b29"); edge(body); fill(P("M196 74q104 62 208 0l-14-7q-90 46-180 0z"), INK);
    if (badge) { c.save(); c.translate(86, 275); c.rotate(Math.PI / 12); c.translate(-86, -275); box(c, 33, 258, 102, 33, YEL); c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(33, 258, 102, 33); write(c, badge, 84, 260, {size: 28, weight: 900, lead: 1, align: "center"}); c.restore(); }
    const wide = k.stripe ? 205 : 262; write(c, p.n.toUpperCase(), 300, 160, {size: 50, weight: 800, fill: k.ink, width: wide, fit: 1, least: 20, lead: 1, align: "center"});
    write(c, String(number), 300, 225, {size: 200, weight: 900, fill: k.ink, width: wide, fit: 1, least: 80, lead: 1, align: "center", space: -.04}); c.restore();
  }
  /* a story block. Returns its height when dry, so neighbours can share the tallest one. */
  function story(c, s, x, y, w, ink, dry) {
    if (dry) { c.save(); c.globalAlpha = 0; }
    const t = write(c, s.title, x, y, {size: 46, weight: 900, width: w, fill: ink, fit: 1, least: 30, lead: 1.15, space: -.01}) + 8, end = write(c, s.text, x, t, {size: 33, weight: 600, width: w, fill: ink, lead: 1.3});
    if (dry) c.restore(); return end - y;
  }
  const arrow = (c, r, x, y) => { const d = r.was - r.rank; if (!d) return; c.fillStyle = d > 0 ? "#4fd68a" : "#ff8a75"; c.beginPath(); if (d > 0) { c.moveTo(x, y + 16); c.lineTo(x + 20, y + 16); c.lineTo(x + 10, y); } else { c.moveTo(x, y); c.lineTo(x + 20, y); c.lineTo(x + 10, y + 16); } c.fill(); };
  function front(c, q, {data: d, date}) {
    const day = new Date(date).toLocaleDateString("en-GB", {day: "numeric", month: "long", year: "numeric"});
    box(c, 0, 0, W, 4000, YEL); const top = head(c, q, `${q.name} Times`, `Gameweek ${d.gw}`, day);
    /* the winner */
    const p = d.lead.player, hero = 610; c.save(); c.beginPath(); c.rect(0, top, W, hero); c.clip();
    if (p) shirt(c, byE.get(p.id) || {n: "?", t: "?", p: "MID"}, p.points, p.cap ? "C" : "", 548, top + 34, 1.03);
    c.restore();
    let y = write(c, d.lead.title, M, top + 34, {size: 92, weight: 900, width: 484, fit: 4, least: 44, lead: 1, space: -.025}) + 18; write(c, d.lead.text, M, y, {size: 34, weight: 600, width: 470, fit: 8, least: 26, lead: 1.3});
    y = top + hero;
    /* two stories side by side, a third below, and the table */
    const half = W / 2, w = half - M - 34, h = Math.max(story(c, d.bench, 0, 0, w, INK, 1), story(c, d.captain, 0, 0, w, INK, 1)) + 72;
    box(c, 0, y, half, h + 1, RED); story(c, d.bench, M, y + 32, w, "#fff"); box(c, half, y, half, h, "#fff"); story(c, d.captain, half + 34, y + 32, w, INK); y += h;
    const rows = d.rows.slice(0, 12), side = rows.length <= 6 && d.third, two = rows.length > 6;
    if (d.third && !side) { const k = story(c, d.third, 0, 0, W - 2 * M, INK, 1) + 64; story(c, d.third, M, y + 28, W - 2 * M, INK); y += k; }
    const each = two ? Math.ceil(rows.length / 2) : rows.length, tw = two || side ? w + 20 : W - 2 * M, line = 50, size = 30, sh = side ? story(c, d.third, 0, 0, w, INK, 1) + 72 : 0, extra = side && d.inside[0], eh = extra ? story(c, extra, 0, 0, w, INK, 1) + 32 : 0, rest = d.rows.length - rows.length, th = Math.max(sh, 84 + each * line + (rest ? 48 : 0) + 30, side && d.rows.length > 3 ? sh + eh : 0);
    box(c, 0, y, side ? half : W, th, INK); if (side) { story(c, d.third, half + 34, y + 32, w, INK); if (eh && sh + eh <= th) { d.also = extra; story(c, extra, half + 34, y + sh - 8, w, INK); } }
    for (let k = 0; k < (two ? 2 : 1); k++) {
      const x = k ? half + 34 : M, r = x + tw - 20, at = (t, xx, yy, o) => write(c, String(t), xx, yy, {size, weight: 700, fill: "#fff", lead: 1.2, ...o});
      if (!k) at("League table", x, y + 26, {weight: 900, size: 34}); at("GW", r - 96, y + 30, {align: "right", size: 26, fill: "#c9d2d8"}); at("Total", r, y + 30, {align: "right", size: 26, fill: "#c9d2d8"});
      rows.slice(k * each, (k + 1) * each).forEach((m, i) => { const yy = y + 80 + i * line; c.globalAlpha = .25; box(c, x, yy, r - x, 2, "#fff"); c.globalAlpha = 1;
        at(m.rank, x, yy + 8, {fill: YEL, weight: 900}); arrow(c, m, x + 44, yy + 18); at(m.who, x + 76, yy + 8, {width: r - x - 76 - 160, fit: 1, least: 24}); at(m.points, r - 96, yy + 8, {align: "right"}); at(m.total, r, yy + 8, {align: "right", weight: 900}); }); }
    if (rest) write(c, `and ${rest} more`, M, y + 88 + each * line, {size: 26, weight: 600, fill: "#c9d2d8"});
    return y + th;
  }
  function awards(c, q, d) {
    box(c, 0, 0, W, 4000, YEL); let y = head(c, q, "Season awards", q.name, `After gameweek ${d.gw}`) + 28; const half = W / 2;
    const look = [[RED, "#fff", "#fff"], ["#fff", INK, RED], [INK, "#fff", YEL], [YEL, INK, INK], ["#fff", INK, RED], [RED, "#fff", "#fff"], [YEL, INK, INK], [INK, "#fff", YEL], [RED, "#fff", "#fff"], ["#fff", INK, RED]];
    const tile = (a, x, yy, w, ink, num) => { const o = {width: w, fill: ink}; let t = write(c, a.title, x, yy, {...o, size: 32, weight: 700, lead: 1.2}) + 2;
      t = write(c, a.who, x, t, {...o, size: 56, weight: 900, fit: 2, least: 36, lead: 1.02, space: -.02}) + 4; t = write(c, String(a.number), x, t, {...o, fill: num, size: 88, weight: 900, lead: 1.02, space: -.03}); return write(c, a.text, x, t + 2, {...o, size: 30, weight: 600, lead: 1.28}); };
    for (let i = 0; i < d.list.length; i += 2) { const pair = d.list.slice(i, i + 2), full = pair.length === 1, w = full ? W - 2 * M : half - M - 34; c.globalAlpha = 0; const h = Math.max(...pair.map(a => tile(a, 0, 0, w, INK, INK))) + 62; c.globalAlpha = 1;
      pair.forEach((a, k) => { const [bg, ink, num] = look[(i + k) % look.length]; box(c, k ? half : 0, y, full ? W : half, h, bg); tile(a, k ? half + 34 : M, y + 28, w, ink, num); }); y += h; }
    return y;
  }

  /* ---------- the page ---------- */
  function show(q, key) {
    const k = q.id + "-" + key; if (shot === k) return; if (url) URL.revokeObjectURL(url);
    const slug = (q.name + "-" + (key === "awards" ? "awards" : "gw" + key)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").toLowerCase();
    shot = k; said = ""; url = URL.createObjectURL(q.issues[key].blob); file = new File([q.issues[key].blob], slug + ".png", {type: "image/png"});
  }
  const buttons = () => { const can = navigator.canShare?.({files: [file]}), copy = window.ClipboardItem && navigator.clipboard?.write;
    return `<div class="row share">${can ? `<button class="go" data-paper="share">Share picture</button>` : ""}${copy ? `<button ${can ? "" : `class="go"`} data-paper="copy">Copy picture</button>` : ""}<a class="btn" href="${url}" download="${esc(file.name)}">Save picture</a><span class="small" role="status" id="papersaid">${esc(said)}</span></div>`; };
  function view() {
    const entry = app.entry(), isAwards = app.view() === "awards", title = isAwards ? "Season awards" : "League newspaper", wrap = x => `<div class="wrap" style="padding-top:24px"><h2>${title}</h2>${x}</div>`;
    if (!entry) return wrap(`<p class="muted">The newspaper needs your FPL team ID. Choose “Add a team…” at the top of the page.</p>`);
    const list = app.leagues(), want = app.league(); if (!list) { setTimeout(() => { const e = document.getElementById("paperwait"); if (e) e.textContent = app.down; }, 12000); return wrap(`<p role="status" id="paperwait">Getting your mini-leagues…</p>`); }
    if (!want) return wrap(`<p class="muted">You aren't in a mini-league with ${app.most} managers or fewer.</p>`);
    if (Q?.id !== want) { setTimeout(() => Q?.id !== want && open(want)); return wrap(`<p role="status">Getting the league…</p>`); }
    const q = Q, pick = `<div class="filters"><label class="field">Mini-league<select id="paperlg" style="max-width:320px">${list.map(([k, t]) => `<option value="${k}"${k === q.id ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>${!isAwards && q.last >= q.from ? `<label class="field">Issue<select id="papergw">${Array.from({length: q.last - q.from + 1}, (_, i) => q.last - i).map(g => `<option value="${g}"${g === q.gw ? " selected" : ""}>Gameweek ${g}</option>`).join("")}</select></label>` : ""}</div>`;
    if (q.busy) return wrap(`${pick}<p role="status">The reporters are at work…</p>`); if (q.error) return wrap(`${pick}<p class="hint">${esc(q.error)}</p>`);
    if (q.last < q.from) return wrap(`${pick}<p class="muted">This league's first gameweek isn't finished yet.</p>`);
    const key = isAwards ? "awards" : String(q.gw), i = q.issues[key];
    if (q.fault && !i) return wrap(`${pick}<p class="hint"><span>${esc(q.fault)}</span><button data-paper="again">Try again</button></p>`);
    if (!i?.blob) { if (!i) setTimeout(() => make(q, key)); return wrap(`${pick}<p role="status">${i ? "Not enough managers had a team for this one." : isAwards ? "Going through everybody's season…" : "Printing the newspaper…"}</p>`); }
    show(q, key); const d = i.data, when = q.next ? new Date(q.next).toLocaleString("en-GB", {weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit"}) : "";
    const notes = [q.more ? `This league is large, so only its top ${q.top} are included.` : "", q.lost ? `FPL didn't send ${q.lost} of the teams.` : ""];
    if (isAwards) { notes.push(i.cut ? `The awards cover the top ${BIG} and you.` : "", "A transfer is judged by what the new player scored minus the one sold, over four gameweeks. Lucky and unlucky compare each team's points with the planner's predictions for it.");
      return wrap(`${pick}${buttons()}<div class="paper"><img src="${url}" alt="${esc(d.list.map(a => `${a.title}: ${a.who}, ${a.number} ${a.text}`).join(" "))}"><p class="muted small">${esc(notes.filter(Boolean).join(" "))}</p></div>`); }
    const s = x => `<h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>`, alt = [d.lead, d.bench, d.captain, d.third].filter(Boolean).map(x => `${x.title} ${x.text}`).join(" ");
    return wrap(`${when && q.gw === q.last ? `<p class="muted">The gameweek ${app.gw} issue comes out after its last match, which starts ${when}.</p>` : ""}${pick}${buttons()}${i.sure ? "" : `<p class="hint">FPL hasn't confirmed the bonus points yet, so some numbers can still change.</p>`}<div class="paper"><img src="${url}" alt="${esc(alt)}"><div>${d.inside.some(x => x !== d.also) ? `<section><h2>Inside</h2>${d.inside.filter(x => x !== d.also).map(s).join("")}</section>` : ""}
      <section><h2>Gameweek ${d.gw}</h2><div class="scroll"><table style="margin-top:8px"><thead><tr><th>Manager</th><th>Captain</th><th>Bench</th><th>GW</th><th>Total</th></tr></thead><tbody>${[...d.rows].sort((a, b) => b.points - a.points).map(r => `<tr class="${r.entry === entry ? "you" : ""}"><td><span style="font:600 17px/1.2 Archivo,sans-serif">${esc(r.who)}</span></td><td>${r.cap ? `${esc(name(r.cap.id))} ${r.cap.points}` : "–"}</td><td>${r.bench.points}</td><td class="big">${r.points}</td><td>${r.total}</td></tr>`).join("")}</tbody></table></div><p class="muted small" style="margin-top:8px">Points are after automatic substitutions and transfer costs. ${esc(notes.filter(Boolean).join(" "))}</p></section></div></div>`);
  }
  const tell = t => { said = t; const e = document.getElementById("papersaid"); if (e) e.textContent = t; };
  document.addEventListener("change", e => { if (e.target.id === "paperlg") { app.setLeague(+e.target.value); app.render(); } if (e.target.id === "papergw") { Q.gw = +e.target.value; Q.fault = ""; app.render(); } });
  return {view, click(d) {
    if (!d.paper) return false;
    if (d.paper === "again") { Q.fault = ""; app.render(); }
    if (d.paper === "share") navigator.share({files: [file]}).catch(e => e.name === "AbortError" ? 0 : tell("Sharing didn't work here. Save the picture instead."));
    if (d.paper === "copy") navigator.clipboard.write([new ClipboardItem({"image/png": file})]).then(() => tell("Copied. Paste it into the chat."), () => tell("Copying didn't work here. Save the picture instead."));
    return true; }};
};
