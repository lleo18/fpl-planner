"""Step 4: test the model on gameweeks that have already been played.

For every gameweek we pretend it is the deadline: the model sees only older
matches and the injury news of that moment, and we compare with what happened.
Run:  python -m fpl.backtest
"""
import numpy as np
import pandas as pd

from . import settings as S
from .history import build, fixtures, snapshots
from .model import predict


def walk(matches, fix, snaps, season, gws, cfg=None, edge_weight=0.0):
    rows = []
    prev = {g: x for g, x in snaps.groupby("gw")}
    for g in gws:
        f = fix[fix.gw == g]
        now = f.date.min() - pd.Timedelta(minutes=90)
        s = prev.get(g - 1)
        if s is None or f.empty:
            continue
        actual = matches[(matches.season == season) & (matches.gw == g)]
        club = actual.groupby("player").team.first()
        pool = pd.DataFrame({"player": s.player, "pos": s.pos, "price": s.now_cost,
                             "status": s.status, "chance": s.chance_of_playing_next_round,
                             "news": s.news, "fpl": pd.to_numeric(s.ep_next, errors="coerce"),
                             "ppg": s.points_per_game, "form": s.form})
        pool["team"] = pool.player.map(club)
        pool = pool.dropna(subset=["team"]).astype({"team": int})
        d, _ = predict(matches[matches.date < now], f, now, pool, cfg, edge_weight)
        d = d.groupby("player").agg(pos=("pos", "first"), xpts=("xpts", "sum"), price=("price", "first"),
                                    xmin=("minutes", "sum"),
                                    haul=("haul", "max"), blank=("blank", "min"), fpl=("fpl", "first"),
                                    ppg=("ppg", "first"), form=("form", "first"),
                                    edge=("edge", "mean"))
        real = actual.groupby("player")[["points", "minutes"]].sum()
        rows.append(d.join(real, how="inner").assign(gw=g).reset_index())
    return pd.concat(rows, ignore_index=True)


def score(r, col="xpts"):
    """Error and ranking quality among players with a realistic chance to play."""
    r = r[r.xmin >= 30]
    rank = r.groupby("gw")[[col, "points"]].apply(lambda x: x[col].rank().corr(x.points.rank()))
    top = r.groupby("gw").apply(lambda x: x.nlargest(20, col).points.mean(), include_groups=False)
    return dict(rmse=np.sqrt(((r[col] - r.points) ** 2).mean()), mae=(r[col] - r.points).abs().mean(),
                corr=r[col].corr(r.points), rank=rank.mean(), top20=top.mean(), n=len(r))


def report(r):
    rows = {"this model": score(r), "FPL's own expected points": score(r, "fpl"),
            "points per game": score(r, "ppg"), "form (last 30 days)": score(r, "form")}
    return pd.DataFrame(rows).T.round(3)


def main():
    m, fix, snaps = build()
    last = int(snaps.gw.max())
    r = walk(m, fix, snaps, S.SEASON, range(4, last + 1))
    print(f"{S.SEASON}, gameweeks 4-{last}, players expected to play 30+ minutes\n")
    print(report(r).to_string())


if __name__ == "__main__":
    main()
