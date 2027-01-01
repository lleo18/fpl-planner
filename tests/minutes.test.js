const assert = require("assert"), M = require("../web/minutes.js");
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/* parts here: appearance, goals, clean sheet */
const row = () => [20, "ARS", 1, 3, 45, 1, 1.5, .5, .1, .7], start = [50, 80, 1.9, 2.7, 1, .2, .5];

let x = M.match(row(), start, 0);                       // out: nothing at all
near(x[3], 0); near(x[8], 0); near(x[9], 1); assert.equal(x[4], 0);
x = M.match(row(), start, 80);                          // certain to start
near(x[3], 5.6); near(x[8], .2); near(x[9], .5);
x = M.match(row(), start, 90);                          // plays longer than usual, but appearance points stay
near(x[5], 1.9); near(x[6], 2.7 * 90 / 80);
x = M.match(row(), start, 45); near(x[3], 3);
assert(M.match(row(), start, 60)[3] > 3);

const hurt = [20, "ARS", 1, 0, 0, 0, 0, 0, 0, 1];       // the planner says out, you know better
near(M.match(hurt, start, 80)[3], 5.6);

const p = {g: [row(), [21, ...row().slice(1)]], z: [start, start]}, same = p.g[0];
M.apply(p, {20: 0}); assert(p.fixed); near(p.g[0][3], 0); near(p.g[1][3], 3); assert.equal(p.g[0], same);
M.apply(p, {20: 80}); near(p.g[0][3], 5.6);              // always from the planner's own numbers
M.apply(p); assert(!p.fixed); assert.deepEqual(p.g[0], row());

assert.equal(M.read("72,4"), 72); assert.equal(M.read("200"), 90); assert.equal(M.read("-5"), 0); assert.equal(M.read(""), null);
console.log("minutes: ok");
