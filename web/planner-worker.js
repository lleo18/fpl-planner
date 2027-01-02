/* Solves the transfer plan in the background, so that the page stays usable. */
importScripts("vendor/highs.js", "teams.js");
const WORTH_IT = .5;      // a transfer must add this many points, or the advice is to save it (also in fpl/settings.py)
onmessage = async e => {
  try {
    const highs = await Module({locateFile: f => "vendor/" + f}), run = text => highs.solve(text, {output_flag: false, time_limit: 45, mip_rel_gap: 0.001});
    if (e.data.compare) return postMessage({status: "Optimal", chips: FPLTeam.chipWeeks(run, e.data)});
    const r = FPLTeam.solve(run, e.data), first = r.weeks?.[0], rivals = {}, gap = x => ({behind: r.objective - x.objective, pts: r.points - x.points, out: x.weeks[0].out, buy: x.weeks[0].buy});
    if (!first?.buy.length || ["wildcard", "freehit"].includes(e.data.chips?.[0])) return postMessage({...r, rivals});
    const wait = FPLTeam.solve(run, {...e.data, wait: true});
    if (wait.weeks && gap(wait).behind < WORTH_IT) return postMessage({...wait, rivals: {skipped: {gain: Math.max(0, gap(wait).behind), pts: gap(wait).pts, out: first.out, buy: first.buy}}});
    if (wait.weeks) rivals.wait = gap(wait);
    postMessage({...r, rivals, more: true});
    const other = FPLTeam.solve(run, {...e.data, avoid: first.buy}); if (other.weeks) rivals.other = gap(other);
    postMessage({...r, rivals});
  } catch (error) { postMessage({status: "Error", text: String(error)}); }
};
