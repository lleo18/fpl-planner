// node --test tests/plan.test.js
const test = require("node:test"), assert = require("node:assert"), F = require("../web/plan.js");
const POS = {1: "GKP", 12: "GKP"}, pos = i => i > 100 ? pos(i % 100) : POS[i] || (i < 6 || i === 13 ? "DEF" : i < 11 || i === 14 ? "MID" : "FWD");
const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], env = {pos, price: i => i > 100 ? 6 : 5, line: l => ({ids: l, cap: l[5], vice: l[6]})};
const team = (x = {}) => ({ids, cap: 11, vice: 9, bank: 2, free: 2, sell: new Map(ids.map(i => [i, 4.8])), ...x});
const run = (draft, t = team()) => F.run(t, draft, [20, 21, 22], env);

test("transfers stay net", () => {
  assert.deepEqual(F.add([[1, 2]], 2, 3), [[1, 3]]);
  assert.deepEqual(F.add([[1, 2]], 2, 1), []);
  assert.deepEqual(F.add([[1, 2]], 3, 1), [[3, 2]]);
});
test("a transfer changes later weeks, money and free transfers", () => {
  const r = run({21: {moves: [[9, 109]]}});
  assert.ok(r[20].all.includes(9) && r[21].all.includes(109) && r[22].all.includes(109));
  assert.deepEqual([r[20].bank, r[21].bank, r[22].bank], [2, .8, .8]);
  assert.deepEqual([r[20].free, r[21].free, r[22].free], [2, 3, 3]);
});
test("extra transfers are hits and are never borrowed", () => {
  const r = run({20: {moves: [[9, 109], [8, 108]]}, 21: {moves: [[7, 107], [6, 106]]}}, team({bank: 9}));
  assert.deepEqual([r[20].hits, r[21].free, r[21].hits, r[22].free], [0, 1, 1, 1]);
});
test("wildcard keeps the squad and the saved transfers", () => {
  const r = run({21: {chip: "wildcard", moves: [[9, 109], [8, 108], [7, 107], [6, 106]]}}, team({bank: 9}));
  assert.deepEqual([r[21].hits, r[21].free, r[22].free], [0, 3, 3]); assert.ok(r[22].all.includes(109));
});
test("free hit goes back, money included", () => {
  const r = run({21: {chip: "freehit", moves: [[9, 109], [8, 108]]}});
  assert.ok(r[21].all.includes(109) && !r[22].all.includes(109)); assert.deepEqual([r[21].bank, r[22].bank, r[22].free], [-.4, 2, 3]);
});
test("a player bought in the plan sells at his price", () => {
  const r = run({20: {moves: [[9, 109]]}, 21: {moves: [[109, 9]]}});
  assert.equal(r[21].bank, 1.8);                 // sold for 4.8, bought for 6, sold for 6, bought for 5
});
test("line-up and captain follow the transfer, and an impossible one is dropped", () => {
  const draft = {20: {moves: [[11, 111]]}, 21: {moves: [[11, 110]]}}, r = run(draft);
  assert.equal(r[20].cap, 111); assert.equal(r[20].ids[10], 111);
  assert.deepEqual(F.prune(draft, r), [[21, 11, 110]]); assert.deepEqual(draft[21].moves, []);
});
test("points with each chip", () => {
  const p = (chip, hits = 0) => F.points({gw: 20, ids, cap: 11, chip, hits}, () => 2);
  assert.deepEqual([p(null), p("3xc"), p("bboost"), p(null, 1)], [24, 26, 32, 20]);
});
test("one chip of each kind in each half of the season", () => {
  assert.ok(F.chipsLeft(20, [["wildcard", 8], ["3xc", 19]], {}).includes("3xc"));
  assert.deepEqual(F.chipsLeft(22, [["bboost", 20]], {21: {chip: "3xc"}}), ["wildcard", "freehit"]);
  assert.ok(F.chipsLeft(21, [], {21: {chip: "3xc"}}).includes("3xc"));
});

test("chips: play in the best week in sight, if it adds enough for this squad", () => {
  const say = (rows, now = 20, taken) => Object.fromEntries(Object.entries(F.chipAdvice(rows, now, taken)).map(([k, v]) => [k, v.say + (v.gw ?? "")]));
  assert.deepEqual(say({bboost: [[20, 13], [21, 9]], "3xc": [[20, 6], [21, 7]]}), {bboost: "play20", "3xc": "hold21"});
  assert.deepEqual(say({bboost: [[20, 13], [23, 14]]}), {bboost: "wait23"});
  assert.deepEqual(say({bboost: [[20, 13], [21, 12.5]], freehit: [[20, 20], [21, 1]]}), {freehit: "play20", bboost: "wait21"});      // one chip a week
  assert.deepEqual(say({bboost: [[20, 13], [21, 5]]}, 20, [20]), {bboost: "hold21"});
});
test("chips: near the end of the season the best week left is enough", () => {
  assert.equal(F.chipAdvice({"3xc": [[36, 6], [37, 5], [38, 4]]}, 36)["3xc"].say, "play");
  assert.equal(F.chipAdvice({"3xc": [[17, 6], [18, 5], [19, 4], [20, 30]]}, 17)["3xc"].say, "play");      // the first set ends in GW19
});
