// node --test tests/paper.test.js
const test = require("node:test"), assert = require("node:assert"), P = require("../web/paper.js");
const TYPES = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 2, 3, 4], name = e => "P" + e;
const squad = (cap = 9, more = {}) => ({active_chip: null, automatic_subs: [], entry_history: {event_transfers_cost: 0}, picks: TYPES.map((t, i) => ({element: i + 1, position: i + 1, element_type: t, is_captain: i === cap, is_vice_captain: i === (cap === 10 ? 9 : 10)})), ...more});
const all = (change = {}) => new Map([...TYPES.keys(), 49, 50].map(i => [i + 1, {id: i + 1, stats: {}, matches: [], extra: 0, left: 0, on: false, played: true, out: false, points: change[i + 1] ?? 2}]));
const man = (entry, name, picks, before = 0, moves = []) => ({entry, name, team: "Team " + entry, history: {current: [{event: 4, total_points: before, points: before, event_transfers_cost: 0, points_on_bench: 0}], chips: []}, moves, picks: {5: picks}});

test("friends with the same first name get a letter", () => assert.deepEqual([...P.names([{entry: 1, name: "Toivo Aho"}, {entry: 2, name: "toivo Salo"}, {entry: 3, name: "Jani Ek"}, {entry: 4, name: "", team: "FC"}]).values()], ["Toivo A.", "toivo S.", "Jani", "FC"]));
test("winner, worst captain, bench and table", () => {
  const a = all({6: 10, 10: 1, 15: 9}), rows = P.week([man(1, "Ann A", squad(5), 100), man(2, "Bo B", squad(9), 105), man(3, "Cy C", squad(5, {active_chip: "bboost"}), 50)], 5, a), i = P.issue(rows, 5, name);
  assert.deepEqual(rows.map(r => [r.who, r.points, r.was, r.rank]), [["Ann", 39, 2, 1], ["Bo", 30, 1, 2], ["Cy", 54, 3, 3]]);
  assert.match(i.lead.title, /Cy/); assert.match(i.lead.text, /^54 points in gameweek 5, 15 more than Ann\. Captain P6 brought 20/);
  assert.equal(i.captain.title, "Worst captain"); assert.match(i.captain.text, /^Bo gave the armband to P10: 2 points\. P6 would have given 9 more\./);
  assert.match(i.bench.text, /^Ann and Bo each left 15 points/);
});
test("a tie, one captain for all, and nothing in the texts left unfilled", () => {
  const i = P.issue(P.week([1, 2, 3].map(n => man(n, "N" + n, squad())), 5, all()), 5, name), t = JSON.stringify([i.lead, i.bench, i.captain, i.third, i.inside].map(x => x && [].concat(x).map(s => s.title + s.text)));
  assert.equal(i.lead.title, "N1, N2 and N3 share the win!"); assert.equal(i.captain.title, "One captain for all"); assert.doesNotMatch(t, /undefined|NaN|[{}]/);
});
test("a wasted triple captain beats other bad captains", () => {
  const i = P.issue(P.week([man(1, "A", squad(9, {active_chip: "3xc"})), man(2, "B", squad(8))], 5, all()), 5, name); assert.match(i.captain.text, /^A used the triple captain on P10: 6 points/);
});
test("transfer hits are in the deal, and a wildcard is no deal", () => {
  const move = [{event: 5, element_in: 1, element_out: 50, time: "1"}], hit = {entry_history: {event_transfers_cost: 4}}, rows = c => P.week([man(1, "A", squad(9, {...hit, active_chip: c}), 0, move), man(2, "B", squad())], 5, all({1: 20}));
  const t = P.issue(rows(null), 5, name); assert.equal(t.third.number, 14); assert.match(t.third.text, /even after the −4/); assert.equal(rows("wildcard")[0].deal, null);
});
test("season awards", () => {
  const week = pts => ({predicted: true, players: Object.fromEntries([...TYPES.keys(), 49].map(i => [i + 1, [2, pts[i + 1] ?? 2, 90]]))}), m = man(1, "A", squad(), 0, [{event: 5, element_in: 1, element_out: 50, time: "1"}]), b = man(2, "B", squad(8));
  m.history.current = [{event: 5, points: 40, event_transfers_cost: 4, points_on_bench: 3, total_points: 36}]; b.history.current = [{event: 5, points: 30, event_transfers_cost: 0, points_on_bench: 9, total_points: 30}];
  const a = P.awards([m, b], {5: week({1: 12})}, name), by = t => a.list.find(x => x.title === t);
  assert.deepEqual([by("Number one").who, by("Number one").number], ["A", 36]); assert.equal(by("Best transfer").number, "+10"); assert.deepEqual([by("Bench disaster").who, by("Impatient").number], ["B", 4]); assert.equal(by("Worst transfer"), undefined);
});
