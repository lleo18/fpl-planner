"""Keeps the last prediction made before each deadline, so it can be compared with what happened.

Every run writes the next gameweek to data/saved. On GitHub the workflow then stores that file in the branch
"predictions", where it stays as it was at the deadline. Older gameweeks are worked out again by backtest.py
from what was known at the time, and are marked as such.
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
    try:
        path = download(f"{BRANCH}gw{gw}.json", f"saved/gw{gw}.json")
    except (urllib.error.HTTPError, OSError):
        path = EXTRA / f"gw{gw}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def history(test, matches, pool, next_gw):
    """Every past gameweek: what was predicted and what each player got.
    {gw: {saved: time or None, players: {FPL id: [predicted, points, minutes]}}}; points are None until known."""
    ids = pool.set_index("player").id.astype(int).to_dict()
    real = matches[matches.season == S.SEASON].groupby(["gw", "player"])[["points", "minutes"]].sum()
    again = {g: dict(zip(d.player, d.xpts)) for g, d in test.groupby("gw")}
    out = {}
    for gw in range(1, next_gw):
        kept = read(gw)
        x = {int(e): v[0] for e, v in kept["players"].items()} if kept else {
            ids[p]: round(float(v), 2) for p, v in again.get(gw, {}).items() if p in ids}
        now = real.loc[gw] if gw in real.index.get_level_values(0) else pd.DataFrame(columns=["points", "minutes"])
        got = {ids[p]: (int(r.points), int(r.minutes)) for p, r in now.iterrows() if p in ids}
        out[gw] = dict(saved=kept["saved"] if kept else None, predicted=bool(x),
                       players={e: [x.get(e), *got.get(e, (None, None))] for e in sorted(set(x) | set(got))})
    return out


def write_web(weeks):
    (S.WEB / "saved.json").write_text(json.dumps(weeks, separators=(",", ":")), encoding="utf-8")
