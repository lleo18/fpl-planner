// node --test tests/live.test.js
const test = require("node:test"), assert = require("node:assert"), F = require("../web/live.js"), C = require("../web/comments.js");
const fixture = (id, state = "done", bps = [], bonus = []) => ({id, team_h: 1, team_a: 2, minutes: state === "later" ? 0 : state === "on" ? 60 : 90, started: state !== "later", finished: state === "done", finished_provisional: state === "done",
  stats: [{identifier: "bps", h: bps.map(([element, value]) => ({element, value})), a: []}, {identifier: "bonus", h: bonus.map(([element, value]) => ({element, value})), a: []}]});
const el = (id, match, mins, points, more = {}, stats = {}) => ({id, stats: {minutes: mins, total_points: points, ...stats}, explain: [{fixture: match, stats: [{identifier: "minutes", value: mins, points: mins >= 60 ? 2 : mins ? 1 : 0}, ...Object.entries(more).map(([identifier, [value, points]]) => ({identifier, value, points}))]}]});
/* 1 keeper, 2-5 defenders, 6-9 midfielders, 10-11 forwards; bench: 12 keeper, 13 defender, 14 midfielder, 15 forward */
const TYPES = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 2, 3, 4];
const picks = (chip = null, cost = 0, types = TYPES) => ({active_chip: chip, entry_history: {event_transfers_cost: cost}, picks: types.map((t, i) => ({element: i + 1, position: i + 1, element_type: t, is_captain: i === 9, is_vice_captain: i === 5}))});
const squad = (change = {}, fixtures = [fixture(1)]) => F.players({fixtures, live: {elements: TYPES.map((_, i) => change[i + 1] || el(i + 1, 1, 90, 2))}});

test("expected bonus shares places when scores are equal", () => {
  const b = x => Object.fromEntries(F.bonus(fixture(1, "on", x)));
  assert.deepEqual(b([[1, 30], [2, 20], [3, 10], [4, 5]]), {1: 3, 2: 2, 3: 1});
  assert.deepEqual(b([[1, 30], [2, 30], [3, 10], [4, 5]]), {1: 3, 2: 3, 3: 1});
  assert.deepEqual(b([[1, 30], [2, 20], [3, 20], [4, 5]]), {1: 3, 2: 2, 3: 2});
  assert.equal(F.bonus({...fixture(1, "on", [[1, 30]]), minutes: 8}).size, 0);          // too early to say
  assert.equal(F.bonus(fixture(1, "done", [[1, 30]], [[1, 3]])).size, 0);       // FPL has added it already
});
test("FPL's own live bonus counts once and stays unconfirmed until the match is finished", () => {
  const live = {10: el(10, 1, 90, 9, {bonus: [3, 3]})}, at = more => F.score(picks(), squad(live, [{...fixture(1, "done", [[10, 40]], [[10, 3]]), ...more}]));
  const on = at({finished: false, finished_provisional: false}), over = at({finished: false}), sure = at({});
  assert.deepEqual([on, over, sure].map(x => x.points), [38, 38, 38]); assert.deepEqual([on, over, sure].map(x => x.extra), [6, 6, 0]);
  const said = x => F.events(x).filter(e => e.id === 10 && /bonus/.test(e.kind)).map(e => [e.kind, e.points]);
  assert.deepEqual([said(on), said(over), said(sure)], [[], [["bonusmaybe", 6]], [["bonus", 6]]]);
});
test("captain, triple captain, bench boost and hits", () => {
  assert.equal(F.score(picks(), squad()).points, 24);
  assert.equal(F.score(picks("3xc", 4), squad()).points, 22);
  assert.equal(F.score(picks("bboost"), squad()).points, 32);
});
test("the vice-captain takes over only when the captain's matches are over", () => {
  assert.equal(F.score(picks(), squad({10: el(10, 1, 0, 0), 6: el(6, 1, 90, 7)})).armband, 6);
  assert.equal(F.score(picks(), squad({10: el(10, 2, 0, 0)}, [fixture(1), fixture(2, "later")])).armband, 10);
});
test("substitutes come on in order and keep the line-up legal", () => {
  const first = F.score(picks(), squad({7: el(7, 1, 0, 0)})); assert.equal(first.rows[12].sub, "in"); assert.equal(first.rows[13].sub, "");
  const keeper = F.score(picks(), squad({1: el(1, 1, 0, 0)})); assert.equal(keeper.rows[11].sub, "in");
  const three = [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 1, 4, 3, 2], r = F.score(picks(null, 0, three), squad({2: el(2, 1, 0, 0)}));
  assert.deepEqual(r.rows.slice(11).map(p => p.sub), ["", "", "", "in"]);       // three at the back: only a defender will do
});
test("cheering counts the armband and who owns whom", () => {
  const all = squad({10: el(10, 2, 0, 0)}, [fixture(1), fixture(2, "later")]), me = F.score(picks("3xc"), all), same = F.score(picks(), all), without = F.score({...picks(), picks: picks().picks.map(p => p.element === 10 ? {...p, element: 99} : p)}, all);
  assert.deepEqual(F.cheer(me, [same, without], all).help, [{id: 10, what: "goal", net: 16, mine: 3, swings: [[12, 1], [4, 1]]}]);
});
test("events carry your points, and every kind has comments", () => {
  const all = squad({10: el(10, 1, 90, 10, {goals_scored: [2, 8], yellow_cards: [1, -1]}), 11: el(11, 1, 90, 2, {}, {expected_goals: "0.90"}), 13: el(13, 1, 90, 8, {goals_scored: [1, 6]})});
  const e = F.events(F.score(picks(), all)), of = id => e.filter(x => x.id === id).map(x => [x.kind, x.points]);
  assert.deepEqual(of(10), [["goal", 8], ["brace", 8], ["yellow", -2]]); assert.deepEqual(of(11), [["chances", 0]]); assert.deepEqual(of(13), [["benchpain", 0]]);
  const kinds = [...require("node:fs").readFileSync(__dirname + "/../web/live.js", "utf8").matchAll(/(?:add\(m, |kind: |\? |: )"([a-z0-9]{3,})"/g)].map(x => x[1]).filter(k => !["done", "later", "3xc", "goal", "out"].includes(k));
  for (const k of ["goal", ...kinds]) assert.ok(C[k]?.length, "no comments for " + k);
});
test("a goal against ends the clean sheet, even before it costs points", () => {
  const all = squad({2: el(2, 1, 60, 2, {}, {goals_conceded: 1}), 3: el(3, 1, 60, 2)}, [fixture(1, "on")]), other = F.score({...picks(), picks: picks().picks.map(p => p.element < 4 ? {...p, element: p.element + 90} : p)}, all);
  assert.deepEqual(F.cheer(F.score(picks(), all), [other], all).help.map(x => [x.id, x.what]), [[1, "clean sheet"], [2, "goal"], [3, "clean sheet"]].sort((a, b) => (b[1] === "goal") - (a[1] === "goal")));
});
test("defensive points: progress, close to the limit, and nobody who has been taken off", () => {
  const on = {...fixture(1, "on"), minutes: 80}, at = (n, mins = 80, more = {}) => F.score(picks(), squad({2: el(2, 1, mins, 2, more, {defensive_contribution: n, starts: 1}), 6: el(6, 1, 80, 2, {}, {defensive_contribution: 8, starts: 1})}, [on]));
  const said = s => F.events(s).filter(e => e.id === 2).map(e => [e.kind, e.actions, e.left]), row = at(7).rows[1];
  assert.deepEqual(F.defcon(row, row.matches[0], 2), {n: 7, need: 10}); assert.equal(F.defcon(row, row.matches[0], 1), null);
  assert.deepEqual(said(at(6)), []); assert.deepEqual(said(at(7)), [["close", 7, 3]]); assert.deepEqual(said(at(9, 60)), []);
  assert.deepEqual(said(at(10, 80, {defensive_contribution: [10, 2]})), [["defcon", 10, undefined]]);
  assert.deepEqual(F.events(at(0)).filter(e => e.id === 6), []);      // a midfielder on 8 still needs 4
});
test("one defensive action short", () => {
  assert.deepEqual(F.events(F.score(picks(), squad({2: el(2, 1, 90, 2, {}, {defensive_contribution: 9})}))).map(x => x.kind).filter(k => k === "near"), ["near"]);
});
test("prediction counts the eleven you picked and waits for matches to end", () => {
  const all = squad({10: el(10, 2, 0, 0), 7: el(7, 1, 0, 0)}, [fixture(1), fixture(2, "later")]), x = Object.fromEntries(TYPES.map((_, i) => [i + 1, 4]));
  const f = F.forecast(F.score(picks(null, 4), all), x);
  assert.equal(f.total, 44); assert.equal(f.want, 40); assert.equal(f.got, 20);      // ten starters predicted, a substitute in for 7
  assert.equal(f.rows.at(-1).id, 7); assert.equal(f.rows.at(-1).diff, -4);
});
test("recap finds the bench mistake, the better captain and net transfers", () => {
  const all = squad({14: el(14, 1, 90, 9), 12: el(12, 1, 90, 12), 1: el(1, 1, 90, 3), 11: el(11, 1, 90, 13), 99: 0}), move = (i, o, time) => ({element_in: i, element_out: o, time});
  all.set(50, {points: 6}); const r = F.recap(F.score(picks(null, 4), all), all, [move(40, 50, "1"), move(11, 40, "2")]);
  assert.deepEqual([r.bench.id, r.bench.over, r.bench.lost], [12, 1, 9]);             // a keeper only for a keeper
  assert.deepEqual([r.captain.star, r.captain.lost], [11, 11]); assert.deepEqual([r.transfers.in, r.transfers.out, r.transfers.net], [[11], [50], 3]);
});
test("recap doesn't judge a captain or bench who are still to finish", () => {
  const all = squad({10: el(10, 2, 0, 0), 14: el(14, 2, 30, 9)}, [fixture(1), {...fixture(2, "on"), minutes: 30}]), r = F.recap(F.score(picks(), all), all, []);
  assert.ok(r.captain.waiting); assert.equal(r.captain.lost, 0); assert.equal(r.bench, null);
});
