"use strict";
/* Your own minutes for a player, in place of the planner's. No page code here, so it can be tested alone.
   g: one row per match, [gameweek, opponent, home, points, minutes, ...points by part, 10+ chance, blank chance]
   z: the same match if the player starts, [chance to start in %, minutes, ...points by part, 10+ chance, blank chance] */
const FPLMinutes = {
  /* the match row with the minutes you expect */
  match(g, z, minutes) {
    const parts = g.slice(5, -2), full = z.slice(2, -2), end = g.length, out = [...g], now = g[4];
    let mix;
    if (minutes <= now) { const r = now ? minutes / now : 0; mix = (a, b) => a * r; }             // less likely to play: everything shrinks
    else { const t = Math.min(1, (minutes - now) / Math.max(1, z[1] - now)), more = Math.max(1, minutes / Math.max(z[1], now, 1));   // closer to a certain start
      mix = (a, b, plays) => (a + (b - a) * t) * (plays ? 1 : more); }
    parts.forEach((a, k) => out[5 + k] = mix(a, full[k], k === 0));
    out[3] = out.slice(5, -2).reduce((a, b) => a + b, 0); out[4] = minutes;
    out[end - 2] = Math.min(1, mix(g[end - 2], z.at(-2))); out[end - 1] = 1 - Math.min(1, mix(1 - g[end - 1], 1 - z.at(-1), true));
    return out;
  },

  /* change a player's rows in place. fix: {gameweek: minutes per match}, or nothing to go back to the planner's own */
  apply(p, fix) {
    p.g0 ??= p.g.map(g => [...g]);
    p.fixed = false;
    p.g.forEach((g, k) => { const own = fix?.[g[0]], use = own !== undefined && p.z?.[k];
      const row = use ? FPLMinutes.match(p.g0[k], p.z[k], own) : p.g0[k];
      if (use) p.fixed = true; row.forEach((v, i) => g[i] = v); });
  },

  /* read what was typed: 0 to 90, or null when it is not a number */
  read(text) { const n = parseFloat(String(text).replace(",", ".")); return Number.isFinite(n) ? Math.round(Math.max(0, Math.min(90, n))) : null; },
};
if (typeof module !== "undefined") module.exports = FPLMinutes;
