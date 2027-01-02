// node --test tests/prices.test.js
const test = require("node:test"), assert = require("node:assert"), P = require("../web/prices.js"), {sellPrice} = require("../web/teams.js");
const info = {nights: ["2027-01-02T00:00:00Z", "2027-01-03T00:00:00Z", "2027-01-04T00:00:00Z"]}, now = new Date("2027-01-01T20:00:00Z");
const f = (ahead, lock, i = info, t = now) => P.forecast({c: 6, pc: [0, ahead, lock]}, i, t);

test("the first night over the line counts", () => {
  assert.deepEqual(f([80, 104, 130]), {dir: 1, at: new Date(info.nights[1])});
  assert.deepEqual(f([-101, -120, -130]), {dir: -1, at: new Date(info.nights[0])});
});
test("close and quiet players, and a paused forecast", () => {
  assert.deepEqual(f([80, 88, 94.6]), {dir: 1, pct: 95});
  assert.equal(f([10, 40, 70]), null); assert.equal(P.forecast({c: 6}, info, now), null);
  assert.deepEqual(f([120], null, {...info, paused: true}), {dir: 1, at: new Date(info.nights[0])});      // progress so far is all there is
});
test("a locked price can't change before the lock ends", () => {
  assert.deepEqual(f([120, 125, 130], "2027-01-02T12:00:00Z"), {dir: 1, at: new Date(info.nights[1])});
  assert.equal(f([120, 125, 130], "2027-01-09T12:00:00Z"), null);
});
test("no warning about a night that has passed", () => assert.equal(f([120, 125, 130], null, info, new Date("2027-01-02T00:30:00Z")), null));
test("selling price moves by FPL's half rule", () => {
  const s = (paid, c, dir) => P.sellChange(c, sellPrice(paid, c), paid, dir, sellPrice);
  assert.deepEqual([s(7.5, 7.5, -1), s(7.5, 7.6, -1), s(7.5, 7.7, -1)], [-.1, 0, -.1]);
  assert.deepEqual([s(7.5, 7.5, 1), s(7.5, 7.6, 1), s(7.5, 7.3, 1)], [0, .1, .1]);
  assert.equal(P.sellChange(7.5, 7.5, undefined, -1, sellPrice), -.1); assert.equal(P.sellChange(7.7, 7.6, undefined, -1, sellPrice), null);
});
test("short of money after a rise, a fall, or both", () => {
  const a = {at: new Date(info.nights[0])}, b = {at: new Date(info.nights[1])};
  assert.deepEqual(P.short(0, [{f: a, by: -.1}]), {at: a.at, by: .1});
  assert.equal(P.short(.1, [{f: a, by: -.1}]), null);
  assert.deepEqual(P.short(.1, [{f: b, by: -.1}, {f: a, by: -.1}]), {at: b.at, by: .1});
  assert.equal(P.short(0, [{f: {dir: 1, pct: 95}, by: -.1}]), null);
  assert.equal(P.short(0, [{f: null, by: -.1}]), null);
});
