// node --test tests/teams.test.js
const test = require("node:test"), assert = require("node:assert"), F = require("../web/teams.js");
const week = (event, n) => ({event, event_transfers: n});

test("selling price gives half of the rise", () => {
  assert.equal(F.sellPrice(7.5, 7.8), 7.6); assert.equal(F.sellPrice(7.5, 7.6), 7.5); assert.equal(F.sellPrice(7.5, 7.2), 7.2);
});
test("free transfers replay", () => {
  assert.equal(F.freeTransfers([week(1, 0), week(2, 0), week(3, 1)], [], 4), 2);
  assert.equal(F.freeTransfers([week(1, 0), week(2, 3)], [], 3), 1);
  assert.equal(F.freeTransfers([week(1, 0), week(2, 0), week(3, 9)], [{event: 3, name: "wildcard"}], 4), 2);
});
test("free hit buys don't change what was paid", () => {
  const picks = {entry_history: {bank: 5}, picks: [{element: 2, is_captain: true, is_vice_captain: false}]};
  const transfers = [{element_in: 2, element_in_cost: 60, event: 2, time: "1"}, {element_in: 2, element_in_cost: 63, event: 3, time: "2"}];
  const t = F.fromApi({picks, transfers, history: {current: [week(1, 0), week(2, 1), week(3, 1)], chips: [{event: 3, name: "freehit"}]}}, () => ({id: 22, c: 6.3, sp: 5.5}), 4);
  assert.deepEqual([t.squad[0].sell, t.bank, t.gw], [6.1, .5, 4]);
});
test("the last gameweek counts even when FPL's season list lags", () => {
  const latest = {active_chip: null, entry_history: {bank: 5, event_transfers: 2}, picks: []};
  const t = F.fromApi({picks: latest, transfers: [], history: {current: [week(1, 0), week(2, 0)], chips: []}}, () => null, 4);
  assert.equal(t.free_transfers, 1);
});
test("owning a popular player is worth a little extra", () => {
  assert.ok(Math.abs(F.popular(10) - .3) < .01 && Math.abs(F.popular(.9)) < .001 && F.popular(50) > F.popular(5) && F.popular(undefined) < 0);
  const player = (pos, like) => ({id: 1, pos, team: "A", price: 5, sell: 5, x: [4], mine: true, like}), read = (p, v) => +F.problem({players: [p], weeks: 1, bank: 0, free: 1}).match(new RegExp(`\\+ (\\S+) ${v}0_0`))[1];
  const adds = (pos, v) => read(player(pos, .5), v) - read(player(pos, 0), v), near = (x, y) => assert.ok(Math.abs(x - y) < 1e-4, `${x} is not ${y}`);
  near(adds("MID", "o"), .15); near(adds("GKP", "o"), .05);                        // on the bench: only as often as he is needed
  near(adds("MID", "o") + adds("MID", "l"), .5); near(adds("GKP", "o") + adds("GKP", "l"), .5);      // in the eleven: all of it
});
