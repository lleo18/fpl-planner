/* Solves the transfer plan in the background, so that the page stays usable. */
importScripts("vendor/highs.js", "teams.js");
onmessage = async e => {
  try {
    const highs = await Module({locateFile: f => "vendor/" + f});
    const r = highs.solve(FPLTeam.problem(e.data), {output_flag: false, time_limit: 45, mip_rel_gap: 0.002});
    postMessage({status: r.Status, objective: r.ObjectiveValue, weeks: FPLTeam.weeks(r.Columns, e.data.players, e.data.weeks)});
  } catch (error) { postMessage({status: "Error", text: String(error)}); }
};
