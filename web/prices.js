"use strict";
/* Price change warnings from FPL's own forecast. No page code here, so it can be tested alone.
   FPL changes prices at midnight UK time and shows each player's progress in percent: above 100 means a rise is
   expected, below -100 a fall. It is a forecast, never a promise.
   info: {nights: [the next three changes], paused: FPL has no forecast, so only the next night is known, from progress so far}
   player: {c: price, pc: [progress now, [progress expected on each night], locked until]}; no pc = nothing close */
const FPLPrices = {
  LINE: 100, CLOSE: 90,

  /* -> {dir: 1 or -1, at: Date} when a change is expected, {dir, pct} when it is close, otherwise null */
  forecast(p, info, now = new Date()) {
    if (!p?.pc || !info) return null;
    const [, ahead, lock] = p.pc, nights = info.nights.map(n => new Date(n));
    const open = k => nights[k] && !(lock && new Date(lock) > nights[k]), k = ahead.findIndex((x, i) => Math.abs(x) >= FPLPrices.LINE && open(i));
    if (k >= 0) return nights[k] > now ? {dir: Math.sign(ahead[k]), at: nights[k]} : null;      // that night has passed: wait for new data
    const top = ahead.filter((_, i) => open(i) && nights[i] > now).sort((a, b) => Math.abs(b) - Math.abs(a))[0] || 0;
    return Math.abs(top) >= FPLPrices.CLOSE ? {dir: Math.sign(top), pct: Math.round(top)} : null;
  },

  /* how much your selling price moves, in £m. paid is what you bought him for. null = can't tell without it */
  sellChange(c, sell, paid, dir, sellPrice) {
    if (paid != null) return Math.round((sellPrice(paid, c + dir / 10) - sellPrice(paid, c)) * 10) / 10;
    return dir < 0 && sell >= c ? -.1 : null;
  },

  /* When would expected price changes make a transfer too expensive? moves: [{f: forecast, by: what it does to your money}]
     -> {at, by: how much you would be short}, or null. Unsure changes are left out. */
  short(left, moves) {
    const list = moves.filter(m => m.f?.at && m.by).sort((a, b) => a.f.at - b.f.at); let found = null;
    for (const m of list) { left = Math.round((left + m.by) * 10) / 10; if (left < 0) found = {at: found?.at || m.f.at, by: -left}; else found = null; }
    return found;
  },
};
if (typeof module !== "undefined") module.exports = FPLPrices;
