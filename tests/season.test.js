// node --test tests/season.test.js
const test = require("node:test"), assert = require("node:assert"), S = require("../web/season.js");
const TYPES = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 2, 3, 4];
const squad = (more = {}) => ({active_chip: null, automatic_subs: [], entry_history: {event_transfers_cost: 0}, picks: TYPES.map((t, i) => ({element: i + 1, position: i + 1, element_type: t, is_captain: i === 9, is_vice_captain: i === 10})), ...more});
const week = (change = {}) => ({saved: null, predicted: true, players: Object.fromEntries([...TYPES.map((_, i) => i + 1), 50].map(e => [e, change[e] || [4, 2, 90]]))});

test("the planner picks the best predicted line-up and captain from the same squad", () => {
  const r = S.review({5: week({6: [9, 10, 90], 15: [8, 6, 90], 9: [1, 0, 90]})}, {5: squad()}, []).rows[0];
  assert.equal(r.points, 30); assert.equal(r.plannerCap, 6); assert.equal(r.captain, -8);          // captain 2 against 10
  assert.equal(r.planner, 10 * 2 + 6 + 9 * 2); assert.equal(r.lineup, -6);                         // 15 in for 9
});
test("FPL's own substitutions are undone before judging", () => {
  const s = squad({automatic_subs: [{element_in: 13, element_out: 2}]}); [s.picks[1].position, s.picks[12].position] = [13, 2];
  const r = S.review({5: week({2: [4, 0, 0], 13: [4, 7, 90]})}, {5: s}, []).rows[0]; assert.equal(r.points, 29);
});
test("transfers are judged over up to four gameweeks, a free hit over one", () => {
  const w = {5: week(), 6: week({1: [4, 9, 90]}), 7: week(), 8: week({1: [4, 5, 90]}), 9: week({1: [4, 50, 90]})}, all = s => ({5: s, 6: squad(), 7: squad(), 8: squad(), 9: squad()}), move = [{event: 5, element_in: 1, element_out: 50, time: "1"}];
  const t = S.review(w, all(squad({entry_history: {event_transfers_cost: 4}})), move).rows[0].transfers; assert.deepEqual([t.net, t.weeks], [7 + 3 - 4, 4]);
  assert.equal(S.review(w, all(squad({active_chip: "freehit"})), move).rows[0].transfers.weeks, 1);
});
