"""Keeps the last prediction made before each deadline, so it can be compared with what happened.

Every run writes the next gameweek to data/saved. On GitHub the workflow then stores that file in the branch
"predictions", where it stays as it was at the deadline. GW4-19 are from before the saving started: they were worked
out once, on 1 Jan 2027, from what was known at each deadline, and are in config/saved.
A past prediction is never worked out again, or your season would change whenever the model does.
"""
import json
import urllib.error

import pandas as pd

from . import settings as S
from .sources import download

BRANCH = "https://raw.githubusercontent.com/lleo18/fpl-planner/predictions/"
FOLDER = S.ROOT / "data" / "saved"
EXTRA = S.ROOT / "config" / "saved"          # gameweeks from before the saving started


def keep(pred, pool, gw, now, moves):
    """Write the next gameweek's predictions. The next run replaces them until the deadline has passed."""
    d = pred[pred.gw == gw].groupby("player")[["xpts", "minutes"]].sum()
    ids = pool.set_index("player").id
    players = {int(ids[p]): [round(float(x.xpts), 2), round(float(x.minutes))] for p, x in d.iterrows()}
    FOLDER.mkdir(parents=True, exist_ok=True)
    (FOLDER / f"gw{gw}.json").write_text(json.dumps(
        dict(gw=int(gw), saved=now.strftime("%Y-%m-%dT%H:%M:%SZ"), players=players,
             plan=moves[0] if moves else None), separators=(",", ":"), default=int), encoding="utf-8")


def read(gw):
    """A saved gameweek whose deadline has passed, or None."""
    path = EXTRA / f"gw{gw}.json"
    if not path.exists():
        try:
            path = download(f"{BRANCH}gw{gw}.json", f"saved/gw{gw}.json")
        except (urllib.error.HTTPError, OSError):
            return None
    return json.loads(path.read_text(encoding="utf-8"))


def history(matches, pool, next_gw, fix):
    """Every past gameweek: what was predicted and what each player got.
    {gw: {saved: time or None, players: {FPL id: [predicted, points, minutes]}}}; points are None until the
    gameweek's last match is over, so that nobody is judged on half a gameweek."""
    ids = pool.set_index("player").id.astype(int).to_dict()
    real = matches[matches.season == S.SEASON].groupby(["gw", "player"])[["points", "minutes"]].sum()
    left = set(fix.gw[~fix.done]) & {next_gw - 1}          # an older one is settled, even if a match was moved away
    out = {}
    for gw in range(1, next_gw):
        kept = read(gw)
        x = {int(e): v[0] for e, v in kept["players"].items()} if kept else {}
        now = real.loc[gw] if gw in real.index.get_level_values(0) and gw not in left else pd.DataFrame(columns=["points", "minutes"])
        got = {ids[p]: (int(r.points), int(r.minutes)) for p, r in now.iterrows() if p in ids}
        out[gw] = dict(saved=kept["saved"] if kept else None, predicted=bool(x),
                       players={e: [x.get(e), *got.get(e, (None, None))] for e in sorted(set(x) | set(got))})
    return out


def write_web(weeks):
    (S.WEB / "saved.json").write_text(json.dumps(weeks, separators=(",", ":")), encoding="utf-8")
