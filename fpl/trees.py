"""A second opinion on the predictions, from many small decision trees.

lineups:    chance to start and to play. Averaged half and half with fpl/minutes.py.
correction: what the points model tends to miss. Added to its points as its own part.

The trees were learned with LightGBM from 2023/24, 2024/25 and 2025/26 (FPL's own table as it stood before every
deadline) and are saved as plain numbers in config/trees.json, so nothing extra has to be installed. They have never
seen 2026/27, which keeps the test on this season honest.
"""
import functools
import json

import numpy as np
import pandas as pd

from . import settings as S

FILE = S.ROOT / "config" / "trees.json"
POS = dict(GKP=0, DEF=1, MID=2, FWD=3)
CROWD = ["tin", "tout", "form", "fpl", "pen", "corner"]       # extra columns of the player table


@functools.lru_cache(1)
def load():
    return json.loads(FILE.read_text(encoding="utf-8"))


def value(model, d):
    """Add up the trees for every row of d. A tree is [column, limit, left, right, result]; a negative branch ends in
    result number -(branch + 1)."""
    x = d[model["columns"]].astype(float).fillna(0).values
    total, rows = np.zeros(len(x)), np.arange(len(x))
    for column, limit, left, right, result in model["trees"]:
        column, limit, left, right = map(np.asarray, (column, limit, left, right))
        at = np.zeros(len(x), int)
        while (go := at >= 0).any():
            k = at[go]
            at[go] = np.where(x[rows[go], column[k]] <= limit[k], left[k], right[k])
        total += np.asarray(result)[-at - 1]
    return total


def crowd(pool):
    """What other managers do, one row per player. Columns FPL didn't show count as nothing."""
    p = pool.drop_duplicates("player").set_index("player")
    col = lambda name, empty=0.0: (pd.to_numeric(p[name], errors="coerce") if name in p
                                   else pd.Series(np.nan, p.index)).fillna(empty).astype(float)
    bought, sold, owned = col("tin"), col("tout"), col("owned") + 0.3
    share = 1000 / max(bought.sum(), 1)
    net = (bought - sold) * share
    return pd.DataFrame(dict(
        net=np.sign(net) * np.sqrt(net.abs()), sold=(sold * share / owned).clip(upper=30),
        bought=(bought * share / owned).clip(upper=50), form=col("form"), fpl=col("fpl"),
        set_pieces=((col("pen", 9) <= 1) | (col("corner", 9) <= 2)) * 1.0))


def lineups(d, pool, gw, trees=None):
    """Chance to start and to play. d: what fpl/minutes.py works with, after minutes.chances(). gw: the next gameweek."""
    trees = trees or load()
    x = d.drop(columns=[c for c in ("form", "fpl") if c in d]).join(crowd(pool), on="player")
    x["place"], x["season_part"] = x.pos.map(POS), gw / 38
    chance = lambda what: np.where(x.barred, 0, 1 / (1 + np.exp(-value(trees[what], x))))
    start, play = chance("start"), chance("play")
    return start, np.maximum(play, start)


def correction(d, ts, trees=None):
    """Points to add to each match. d: the predictions, ts: the clubs' strength."""
    x = d.assign(attack=d.team.map(ts["attack"]), defence=d.team.map(ts["defence"]), place=d.pos.map(POS),
                 ahead=d.gw - d.gw.min())
    return np.where(d.minutes >= 5, value((trees or load())["points"], x), 0)
