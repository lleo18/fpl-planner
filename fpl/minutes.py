"""Who will play? The chance that a player starts or comes on, for each gameweek ahead.

It looks at recent line-ups, injuries, FPL's flags, ownership, price and fit rivals for the same place.
How much each of these matters was learned from real line-ups in two seasons and is saved in
config/minutes.json. Learn again and see the test (takes about a minute):  python -m fpl.minutes
"""
import json
import re
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

from . import settings as S

DAY = pd.Timedelta(days=1)
FILE = S.ROOT / "config" / "minutes.json"
SEASONS = ["2025-26", "2026-27"]               # seasons with FPL's injury news saved before every deadline
AHEAD = 8                                      # one set of weights for each gameweek ahead
FORM = ["start_last", "start_6", "start_15", "play_3", "mins_last", "mins_before", "was_out",
        "seen_3", "seen_15", "never", "keeper", "owned", "price", "rivals_fit", "rivals_out"]
NEWS = ["flag_75", "flag_50", "flag_25", "flag_missed", "out_unknown", "out_before", "out_back", "out_later"]


def return_date(news, today):
    """The date in FPL's news, such as "Expected back 16 Jan" or "Suspended until 5 Jan"."""
    found = re.search(r"(?:back|until) (\d{1,2} \w{3})", str(news))
    if not found:
        return pd.NaT
    back = pd.to_datetime(f"{found[1]} {today.year}", format="%d %b %Y", utc=True)
    return back + pd.DateOffset(years=1) if back < today - 60 * DAY else back


def features(matches, now, pool):
    """One row per player with what is known now.

    pool: player, pos, team, price, owned, status, chance, news
    """
    m = matches[(now - matches.date) < 300 * DAY].copy()
    m["ago"] = m.groupby("player").cumcount(ascending=False)
    m = m[m.ago < 24]
    m["start"], m["play"] = (m.starts > 0) * 1.0, (m.minutes > 0) * 1.0
    d = pool.drop_duplicates("player").set_index("player")[
        ["pos", "team", "price", "owned", "status", "chance", "news"]].copy()

    def recent(stat, halflife):           # matches missed through injury hardly count
        w = 0.5 ** (m.ago / halflife) * np.where(m.was_out, 0.03, 1.0)
        total = w.groupby(m.player).sum()
        share = (w * m[stat]).groupby(m.player).sum() / total
        return share.reindex(d.index).fillna(0), total.reindex(d.index).fillna(0)

    back_then = lambda k, col: m[m.ago == k].set_index("player")[col].reindex(d.index).astype(float).fillna(0)
    d["start_last"], _ = recent("start", 1)
    d["start_6"], _ = recent("start", 6)
    d["start_15"], d["seen_15"] = recent("start", 15)
    d["play_3"], d["seen_3"] = recent("play", 2.5)
    d["mins_last"], d["mins_before"] = back_then(0, "minutes") / 90, back_then(1, "minutes") / 90
    d["was_out"] = back_then(0, "was_out")
    d["never"] = (d.start_6 < 0.02) * 1.0                # has not started lately
    d["keeper"] = (d.pos == "GKP") * 1.0
    d["price"] = np.log(d.price.astype(float))
    d["owned"] = np.log(pd.to_numeric(d.owned).fillna(0) + 0.1)
    chance = pd.to_numeric(d.chance).fillna(75)
    fit = np.select([d.status == "a", d.status == "d"], [1.0, chance / 100], 0.0)
    place = [d.team, d.pos]
    now_in, usual = recent("start", 2.5)[0] * fit, d.start_6
    d["rivals_fit"] = now_in.groupby(place).transform("sum") - now_in
    d["rivals_out"] = usual.groupby(place).transform("sum") - usual - d.rivals_fit
    for c in (75, 50, 25):
        d[f"flag_{c}"] = ((d.status == "d") & ((chance == c) | ((c == 25) & (chance == 0)))) * 1.0
    d["flag_missed"] = ((d.status == "d") & (d.mins_last == 0)) * 1.0      # a doubt who already missed a match
    d["back"] = pd.to_datetime([return_date(n, now) for n in d.news], utc=True)
    return d


def add_news(d):
    """Add what the injury news means for the match on each row. Needs the columns of features() and date."""
    hurt, late = d.status == "i", (d.date - d.back) / DAY
    d["out_unknown"] = (hurt & d.back.isna()) * 1.0
    d["out_before"] = (hurt & (late < 0)) * 1.0
    d["out_back"] = (hurt & (late >= 0) & (late < 14)) * 1.0
    d["out_later"] = (hurt & (late >= 14)) * 1.0
    # team news says out of the next match; FPL itself would mark such a player as injured
    d["barred"] = (d.status == "d") & (pd.to_numeric(d.chance) == 0) & (d.ahead == 0)
    # gone from the club, banned, or not allowed to play: no chance at all
    d["barred"] |= (d.status == "u") | (d.status.isin(["s", "n"]) & ((late < 0) | (d.back.isna() & (d.ahead == 0))))
    return d


def chances(d, weights):
    """Chance to start and to play at all. d: features() joined to matches, with date and ahead (0 = next gameweek)."""
    d = add_news(d)
    x = np.c_[np.ones(len(d)), d[FORM + NEWS].values.astype(float)]
    row = np.minimum(d.ahead.values, AHEAD - 1)
    out = {}
    for what in ("start", "play"):
        z = (x * np.array(weights[what])[row]).sum(1)
        out[what] = np.where(d.barred, 0, 1 / (1 + np.exp(-z)))
    return out["start"], np.maximum(out["play"], out["start"])


def load(test=None):
    """The saved weights. test: a season to leave out, so that testing on it stays honest."""
    saved = json.loads(FILE.read_text(encoding="utf-8"))
    return saved["without"].get(test, saved["weights"])


# ----------------------------------------------------------- team news
def use_news(pool, rows, tips_gw, next_gw, now, flagged):
    """Turn team news from config/tips.json into the same flags FPL uses, so the model treats them alike.

    chance: 0, 25, 50, 75 or 100 percent to play in the gameweek the tips are for
    back:   the date (YYYY-MM-DD) an injured player is expected back
    flagged: when FPL last changed each player's news. FPL wins if that is later than the team news.
    """
    pool = pool.copy()
    for n in rows:
        at = pool.index[pool.player == n["player"]]
        chance, back = n.get("chance"), pd.to_datetime(n.get("back"), utc=True)
        if chance is not None and tips_gw != next_gw:
            chance = None
        if not len(at) or n["sure"] == "rumour" or (chance is None and (pd.isna(back) or back < now)):
            continue
        i, said, fpl = at[0], n["date"], flagged.get(n["player"]) or ""
        status = pool.status[i]
        if status in ("u", "s", "n") or (status != "a" and fpl[:10] > said):
            continue
        known = 100 if status == "a" else 0 if status == "i" else pool.chance[i]
        if status != "a" and fpl[:10] == said and chance is not None and not pd.isna(known):
            chance = min(chance, known)                    # same day: believe the gloomier one
        text = f"{n['who']}: {n['text']}"
        if not pd.isna(back) and back > now:
            pool.loc[i, ["status", "chance"]] = ["i", 0]
            text += f" Expected back {back.day} {back:%b}"
        elif chance == 0:
            if status != "i":                              # out this time, date unknown: a doubt after that
                pool.loc[i, ["status", "chance"]] = ["d", 0]
        elif chance == 100:
            pool.loc[i, ["status", "chance"]] = ["a", 100]
            text = ""
        else:
            pool.loc[i, ["status", "chance"]] = ["d", chance]
        if chance != 0 or status != "i":
            pool.loc[i, "news"] = text
    return pool


# ------------------------------------------------------------- learning
def fit(x, y, calm=10.0):
    """Logistic regression. calm keeps the weights small, so that luck in the data matters less."""
    mid, size = x.mean(0), np.maximum(x.std(0), 1e-3)
    z = np.c_[np.ones(len(x)), (x - mid) / size]
    b, hold = np.zeros(z.shape[1]), np.r_[0, np.full(x.shape[1], calm)]
    for _ in range(25):
        p = 1 / (1 + np.exp(-z @ b))
        b += np.linalg.solve((z * (p * (1 - p))[:, None]).T @ z + np.diag(hold), z.T @ (y - p) - hold * b)
    return np.r_[b[0] - (b[1:] * mid / size).sum(), b[1:] / size]


def table(season, first=4):
    """What was known before every deadline of a season, next to who then played, up to 8 gameweeks ahead."""
    from .history import build
    past = [s for s in ["2022-23", "2023-24", "2024-25", "2025-26"] if s < season]
    matches, fix, snaps = build(season=season, past=past)
    played = matches[matches.season == season]
    real = played.groupby(["player", "gw"]).agg(club=("team", "first"), date=("date", "min"), minutes=("minutes", "mean"),
                                                starts=("starts", "mean")).reset_index()
    rows = []
    for g in range(first, int(snaps.gw.max()) + 1):
        now = fix[fix.gw == g].date.min() - pd.Timedelta(minutes=90)
        known = snapshot_pool(snaps[snaps.gw == g - 1], real[real.gw == g].set_index("player").club)
        d = features(matches[matches.date < now], now, known).reset_index()
        ahead = real[real.gw.between(g, g + AHEAD - 1)].assign(ahead=lambda r: r.gw - g)
        d = d.merge(ahead, on="player")
        rows.append(d[d.club == d.team].assign(asked=g))
    d = add_news(pd.concat(rows, ignore_index=True))
    return d[~d.barred], (matches, fix, snaps)


def snapshot_pool(s, club):
    """FPL's own table after a gameweek, in the shape the model reads."""
    pool = pd.DataFrame({"player": s.player, "pos": s.pos, "price": s.now_cost, "owned": s.selected_by_percent,
                         "status": s.status, "chance": s.chance_of_playing_next_round, "news": s.news,
                         "fpl": pd.to_numeric(s.ep_next, errors="coerce"), "ppg": s.points_per_game, "form": s.form,
                         "tin": s.transfers_in_event, "tout": s.transfers_out_event, "pen": s.penalties_order,
                         "corner": s.corners_and_indirect_freekicks_order})
    pool["team"] = pool.player.map(club)
    return pool.dropna(subset=["team"]).astype({"team": int})


def learn(d):
    out = {"start": [], "play": []}
    for k in range(AHEAD):
        a = d[d.ahead == k]
        x = a[FORM + NEWS].values.astype(float)
        out["start"].append(fit(x, (a.starts > 0).values * 1.0).round(4).tolist())
        out["play"].append(fit(x, (a.minutes > 0).values * 1.0).round(4).tolist())
    return out


def test(season):
    """Compare with the older line-up average on one season. The weights come only from the other season."""
    from . import backtest
    other = SEASONS[1 - SEASONS.index(season)]
    weights = learn(table(other)[0])
    d, (matches, fix, snaps) = table(season)
    weeks = range(4, int(snaps.gw.max()) + 1)
    old = backtest.walk(matches, fix, snaps, season, weeks, weights=False)
    new = backtest.walk(matches, fix, snaps, season, weeks, weights=weights)
    both = old.merge(new[["player", "gw", "xpts", "xmin", "p_start"]], on=["player", "gw"], suffixes=("", "_new"))
    both = both[(both.xmin >= 30) | (both.xmin_new >= 30)]           # the same players for both
    rows = {}
    for name, tail in (("line-up average (before)", ""), ("learned (now)", "_new")):
        r = both.assign(xpts=both["xpts" + tail], xmin=90)
        rows[name] = backtest.score(r) | {
            "minutes miss": (both["xmin" + tail] - both.minutes).abs().mean(),
            "start miss": ((both["p_start" + tail] - both.started) ** 2).mean()}
    return pd.DataFrame(rows).T.round(4), weights, d


def main():
    from .history import build
    build()                                                          # download first, then test side by side
    with ProcessPoolExecutor(2) as side_by_side:
        done = dict(zip(SEASONS, side_by_side.map(test, SEASONS)))
    print("Each season is tested with weights learned only from the other one.\n")
    for season, (scores, _, _) in done.items():
        print(season + "\n" + scores.to_string() + "\n")
    text = json.dumps({"about": "Learned by python -m fpl.minutes. One row of weights per gameweek ahead.",
                       "columns": ["base"] + FORM + NEWS, "seasons": SEASONS,
                       "weights": learn(pd.concat([d for _, _, d in done.values()])),
                       "without": {s: w for s, (_, w, _) in done.items()}}, indent=1)
    text = re.sub(r"\[[^\[\]]+\]", lambda x: " ".join(x[0].split()), text)       # one row per line
    FILE.write_text(text + "\n", encoding="utf-8")
    print(f"Saved the weights in {FILE.relative_to(S.ROOT)}")


if __name__ == "__main__":
    main()
