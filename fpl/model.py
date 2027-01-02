"""Step 3: predict points.

expected points = minutes played x chance of goals, assists, clean sheets,
                  saves, defensive contributions and bonus x FPL scoring rules

Everything is learned only from matches before `now`, so the same code can be
tested honestly on gameweeks that have already been played.
"""
import re

import numpy as np
import pandas as pd

from . import minutes
from . import settings as S
from . import trees

DAY = pd.Timedelta(days=1)
K = np.arange(0, 13)
LOGFACT = np.cumsum(np.log(np.maximum(K, 1)))


def poisson(lam):
    """Chance of 0, 1, 2 ... 12 events; one row per value in lam."""
    lam = np.maximum(np.asarray(lam, float), 1e-6)[:, None]
    return np.exp(K * np.log(lam) - lam - LOGFACT)


# ---------------------------------------------------------------- teams
def team_strength(matches, now, cfg):
    """Attack and defence of each club, where 1.0 is league average."""
    t = matches.groupby(["date", "team", "opp", "home"], as_index=False).agg(
        xg=("xg", "sum"), goals=("team_goals", "first"))
    t = t[(now - t.date) < 700 * DAY]
    t["y"] = np.where(t.xg > 0, 0.7 * t.xg + 0.3 * t.goals, t.goals)
    t["w"] = 0.5 ** ((now - t.date) / DAY / cfg["team_halflife"])
    mean = np.average(t.y, weights=t.w)
    home = np.average(t.y[t.home], weights=t.w[t.home]) / mean
    venue = np.where(t.home, home, 2 - home)
    clubs = pd.Index(sorted(set(t.team) | set(t.opp)))
    attack = pd.Series(1.0, clubs)
    defence = pd.Series(1.0, clubs)
    # clubs with little history here are promoted: assume weaker than average
    seen = t.groupby("team").w.sum().reindex(clubs).fillna(0)
    old = t[t.date < now - 330 * DAY].groupby("team").size().reindex(clubs).fillna(0)
    p_att, p_def = np.where(old > 0, 1.0, 0.8), np.where(old > 0, 1.0, 1.2)
    k = cfg["team_prior"]
    for _ in range(25):
        exp = mean * venue * defence[t.opp].values
        attack = ((t.w * t.y).groupby(t.team).sum().reindex(clubs).fillna(0) + k * mean * p_att) / (
            (t.w * exp).groupby(t.team).sum().reindex(clubs).fillna(0) + k * mean)
        exp = mean * venue * attack[t.team].values
        defence = ((t.w * t.y).groupby(t.opp).sum().reindex(clubs).fillna(0) + k * mean * p_def) / (
            (t.w * exp).groupby(t.opp).sum().reindex(clubs).fillna(0) + k * mean)
    return dict(mean=mean, home=home, attack=attack, defence=defence, seen=seen)


def goals_for(ts, team, opp, home):
    """Expected goals of `team` against `opp`."""
    a = ts["attack"].reindex(team).fillna(0.8).values
    d = ts["defence"].reindex(opp).fillna(1.2).values
    return ts["mean"] * a * d * np.where(home, ts["home"], 2 - ts["home"])


# -------------------------------------------------------------- players
def _shrunk(num, den, prior, k):
    return (num + k * prior) / (den + k)


def player_rates(matches, now, ts, cfg):
    """Per-90 rates of each player, pulled towards similar players when data is thin."""
    m = matches[(now - matches.date) < 900 * DAY].copy()
    m["n90"] = m.minutes / 90
    m["w"] = 0.5 ** ((now - m.date) / DAY / cfg["player_halflife"])
    mix = cfg["goal_weight"]
    m["xg"] = (1 - mix) * m.xg + mix * m.goals
    m["att"] = goals_for(ts, m.team, m.opp, m.home) / ts["mean"]        # how easy to score
    m["conc"] = goals_for(ts, m.opp, m.team, ~m.home) / ts["mean"]      # how busy at the back
    last = m.groupby("player").tail(1).set_index("player")
    out = pd.DataFrame({"pos": last.pos, "price": last.price})
    g = lambda s: s.groupby(m.player).sum()
    n = g(m.w * m.n90)
    opportunity = {"xg": m.att, "xa": m.att, "saves": m.conc}
    rate_k = {"xg": 1.0, "xa": 1.0, "saves": 0.6, "bonus": 2.0, "yellow_cards": 2.0,
              "red_cards": 6.0, "defcon": 0.5}
    for stat, mult in rate_k.items():
        ok = m[stat].notna()
        exposure = (m.w * m.n90 * opportunity.get(stat, 1.0)).where(ok, 0)
        num, den = g((m.w * m[stat]).fillna(0)), g(exposure)
        # prior: average player of that position and price
        prior = pd.Series(0.0, out.index)
        for pos, idx in out.groupby("pos").groups.items():
            w, x = den[idx].values, np.log(out.price[idx].values)
            if w.sum() <= 0:
                continue
            y = np.divide(num[idx].values, w, out=np.zeros_like(w), where=w > 0)
            slope, base = np.polyfit(x, y, 1, w=np.sqrt(np.minimum(w, 20)))
            level = np.average(y, weights=w)
            prior[idx] = np.clip(base + slope * x, 0.3 * level, 6 * level)
        out[stat] = _shrunk(num, den, prior, cfg["player_prior"] * mult)
    out["n90"] = n
    # Defensive contributions: how often the player reaches the threshold
    need = m.pos.map(S.DEFCON_NEEDED)
    full = (m.minutes >= 60) & m.defcon.notna()
    hits, games = g((m.w * (m.defcon >= need)).where(full, 0)), g(m.w.where(full, 0))
    need = out.pos.map(S.DEFCON_NEEDED)
    spread = np.sqrt(1.6 * out.defcon.clip(lower=0.5))
    z = 1.7 * (out.defcon * 0.95 - need + 0.5) / spread
    guess = 1 / (1 + np.exp(-z.clip(-30, 30)))
    out["defcon_hit"] = _shrunk(hits, games, guess, 6)
    # FPL gives more assists than xA suggests (rebounds, won penalties)
    out["xa"] *= out.pos.map((m.w * m.assists).groupby(m.pos).sum()
                             / (m.w * m.xa).groupby(m.pos).sum()).fillna(1)
    return out


def minutes_model(matches, now, cfg):
    """Chance to start / come on, and how long the player then stays on."""
    m = matches[(now - matches.date) < 300 * DAY].copy()
    m["ago"] = m.groupby("player").cumcount(ascending=False)
    m = m[m.ago < 24]
    m["w"] = 0.5 ** (m.ago / cfg["minutes_halflife"]) * np.where(m.was_out, cfg["out_weight"], 1.0)
    m["w_long"] = 0.5 ** (m.ago / 10)
    g = lambda s: s.groupby(m.player).sum()
    start, sub = m.starts > 0, (m.starts == 0) & (m.minutes > 0)
    k = cfg["minutes_prior"]
    out = pd.DataFrame({"start": (g(m.w * start) + k * 0.25) / (g(m.w) + k)})
    out["sub"] = (g(m.w * sub) + k * 0.15) / (g(m.w) + k)
    gk = m.groupby("player").pos.last() == "GKP"
    out["mins_start"] = (g(m.w_long * m.minutes * start) + 2 * 78) / (g(m.w_long * start) + 2)
    out["p60_start"] = (g(m.w_long * (start & (m.minutes >= 60))) + 2 * 0.88) / (
        g(m.w_long * start) + 2)
    out["mins_sub"] = (g(m.w_long * m.minutes * sub) + 2 * 20) / (g(m.w_long * sub) + 2)
    # Just back from injury: move part of the way to his role before he got hurt
    last_out = m[m.was_out].groupby("player").ago.min()
    m["out_ago"] = m.player.map(last_out)
    games = m[m.minutes > 0]
    back = games[games.ago < games.out_ago].groupby("player").size()
    usual = games[games.ago > games.out_ago].groupby("player").starts.agg(
        lambda x: (x > 0).tail(8).mean())
    who = back.index[back <= 4].intersection(usual.index)
    pull = cfg["return_pull"]
    out.loc[who, "start"] += pull * (usual[who] - out.start[who]).clip(lower=0)
    out.loc[gk, ["mins_start", "p60_start"]] = [89.5, 0.99]
    return out


def availability(status, chance, news, kickoffs, today):
    """Chance that a player is fit for each kickoff, from the FPL status and news."""
    n = len(kickoffs)
    if status == "a":
        return np.ones(n)
    if status in ("u", "n"):
        return np.zeros(n)
    if status == "d":
        fit = np.ones(n)
        fit[0] = 0.75 if pd.isna(chance) else chance / 100
        if n > 1:
            fit[1] = 0.5 + fit[0] / 2
        return fit
    found = re.search(r"(?:back|until) (\d{1,2} \w{3})", str(news))
    if found:
        back = pd.to_datetime(f"{found[1]} {today.year}", format="%d %b %Y", utc=True)
        if back < today - 60 * DAY:
            back = back + pd.DateOffset(years=1)
        late = [(k - back) / DAY for k in kickoffs]
        after = 1.0 if status == "s" else 0.8
        return np.array([0 if d < 0 else after if d < 10 else 1.0 for d in late])
    weeks = np.array([(k - today) / DAY / 7 for k in kickoffs])     # unknown return date
    return np.clip((weeks - 2) * 0.12, 0, 0.6)


# -------------------------------------------------------------- history
def opponent_record(matches):
    """How a player has done against each club, compared with his own normal level."""
    m = matches[matches.minutes >= 45].copy()
    m["diff"] = m.points - m.groupby(["player", "season"]).points.transform("mean")
    r = m.groupby(["player", "opp"]).agg(
        games=("points", "size"), points=("points", "mean"), goals=("goals", "sum"),
        assists=("assists", "sum"), diff=("diff", "mean")).reset_index()
    r["edge"] = r["diff"] * r.games / (r.games + 8)     # few games: believe it less
    return r


# ------------------------------------------------------ upside and risk
def simulate(d, sims=1500, seed=7):
    """Play every match many times to see how the points spread around the average.

    Returns the chance of a big score (10+ points) and of a blank (2 or fewer).
    """
    rng = np.random.default_rng(seed)
    out = np.zeros((len(d), 2))
    for a in range(0, len(d), 1000):                      # in blocks, to save memory
        x = d.iloc[a:a + 1000]
        col = lambda name: x[name].values[:, None]
        size = (len(x), sims)
        u = rng.random(size)
        starts, plays = u < col("p_start"), u < col("p_play")
        full = starts & (rng.random(size) < col("p60_start"))
        time = np.where(starts, col("mins_start"), np.where(plays, col("mins_sub"), 0)) / 90
        share = time / np.maximum(col("minutes") / 90, 1e-6)
        goals = rng.poisson(col("x_goals") * share)
        assists = rng.poisson(col("x_assists") * share)
        against = rng.poisson(np.broadcast_to(col("opp_xg"), size))
        pos = x.pos.values
        back = np.isin(pos, ["GKP", "DEF"])[:, None]
        value = lambda table: np.array([table[p] for p in pos])[:, None]
        clean = full & (against == 0)
        pts = plays * 1 + full * 1 + goals * value(S.GOAL) + assists * S.ASSIST
        pts = pts + clean * value(S.CLEAN_SHEET) - back * full * (against // 2)
        pts = pts + full * (rng.random(size) < col("defcon_hit")) * S.DEFCON_POINTS
        saves = rng.poisson(np.broadcast_to(np.where(pos == "GKP", x.saves, 0)[:, None], size))
        pts = pts + full * (saves // 3)
        pts = pts - plays * (rng.random(size) < col("yellow_cards"))
        # bonus goes mostly to scorers, assisters and clean sheets
        merit = plays * (0.15 + 2 * goals + assists + 0.7 * (clean & back))
        scale = col("pts_bonus") / np.maximum(merit.mean(1, keepdims=True), 1e-6)
        pts = pts + np.minimum(rng.poisson(np.minimum(merit * scale, 6)), 3)
        out[a:a + 1000] = np.c_[(pts >= 10).mean(1), (pts <= 2).mean(1)]
    return out


# --------------------------------------------------------------- points
def add_points(d, mean, cfg, edge_weight=0.0):
    """Turn the chance to play and the match ahead into points, part by part."""
    p_sub = d.p_play - d.p_start
    d["minutes"] = d.p_start * d.mins_start + p_sub * d.mins_sub
    p60 = d.p_start * d.p60_start
    n90 = d.minutes / 90
    pos = d.pos
    boost = (d.team_xg / mean) ** cfg["fixture_power"]
    d["x_goals"] = d.xg * n90 * boost
    d["x_assists"] = d.xa * n90 * boost
    conceded = poisson(d.opp_xg)
    d["cs"] = conceded[:, 0] ** 1.0
    d["pts_minutes"] = d.p_play + p60
    d["pts_goals"] = d.x_goals * pos.map(S.GOAL)
    d["pts_assists"] = d.x_assists * S.ASSIST
    d["pts_cs"] = d.cs * p60 * pos.map(S.CLEAN_SHEET)
    lost = (conceded * (K // 2)).sum(1) * p60
    d["pts_conceded"] = -np.where(pos.isin(["GKP", "DEF"]), lost, 0)
    saves = poisson(d.saves * d.opp_xg / mean)
    d["pts_saves"] = np.where(pos == "GKP", (saves * (K // 3)).sum(1) * p60, 0)
    d["pts_defcon"] = d.defcon_hit * p60 * S.DEFCON_POINTS
    solid = np.where(pos.isin(["GKP", "DEF"]), d.cs / np.exp(-mean), boost)
    d["pts_bonus"] = d.bonus * n90 * np.clip(solid, 0.4, 2.0) ** 0.7
    d["pts_cards"] = -(d.yellow_cards + 3 * d.red_cards) * n90
    d["pts_record"] = (d.edge.fillna(0) * edge_weight * d.minutes / 90).clip(-0.4, 0.4)
    parts = [c for c in d if c.startswith("pts_")]
    d["xpts"] = d[parts].sum(axis=1)
    d[["haul", "blank"]] = simulate(d)
    return d


def predict(matches, fix, now, pool, cfg=None, edge_weight=0.0, weights=None, learned=None):
    """One row per player per upcoming match.

    pool: one row per player with player, pos, team, price, status, chance, news
    fix:  upcoming matches with gw, date, home, away
    learned: other trees than the saved ones, or False for none (see trees.py)
    """
    cfg = cfg or S.MODEL
    ts = team_strength(matches, now, cfg)
    rates = player_rates(matches, now, ts, cfg).drop(columns=["pos", "price"])
    mins = minutes_model(matches, now, cfg)
    sides = pd.concat([
        fix.assign(team=fix.home, opp=fix.away, is_home=True),
        fix.assign(team=fix.away, opp=fix.home, is_home=False)])[
            ["gw", "date", "team", "opp", "is_home"]].sort_values("date")
    sides["team_xg"] = goals_for(ts, sides.team, sides.opp, sides.is_home)
    sides["opp_xg"] = goals_for(ts, sides.opp, sides.team, ~sides.is_home)
    p = pool.join(rates, on="player").join(mins, on="player")
    fill = p.groupby("pos")[["xg", "xa", "saves", "bonus", "yellow_cards", "red_cards",
                             "defcon", "defcon_hit"]].transform("median")
    p = p.fillna(fill).fillna({"start": 0.05, "sub": 0.05, "mins_start": 78, "p60_start": 0.85,
                               "mins_sub": 20, "n90": 0})
    d = p.merge(sides, on="team").sort_values(["player", "date"]).reset_index(drop=True)
    fit = np.ones(len(d))
    hurt = d[d.status != "a"]
    for _, rows in hurt.groupby("player"):
        r = rows.iloc[0]
        fit[rows.index] = availability(r.status, r.chance, r.news, list(rows.date), now)
    d["fit"] = fit

    d["p_start"] = d.start * d.fit
    d["p_play"] = np.minimum(d.start + d["sub"], 0.99) * d.fit
    if weights is not False:
        seen = minutes.features(matches, now, pool)
        x = d[["player", "date"]].join(seen, on="player").assign(ahead=d.gw - d.gw.min())
        start, play = minutes.chances(x, weights or minutes.load())
        # the learned chances win clearly for the next gameweek; further ahead the middle of the two is best
        trust = np.where(x.ahead == 0, 1.0, S.LEARNED_LATER)
        d["p_start"] = trust * start + (1 - trust) * d.p_start
        d["p_play"] = np.minimum(trust * play + (1 - trust) * d.p_play, 0.99)
        if learned is not False:
            start, play = trees.lineups(x, pool, d.gw.min(), learned)
            d["p_start"] = (d.p_start + start) / 2
            d["p_play"] = np.minimum((d.p_play + play) / 2, 0.99)
    rec = opponent_record(matches)
    d = d.merge(rec.rename(columns={"games": "vs_games", "points": "vs_points", "goals": "vs_goals",
                                    "assists": "vs_assists"}).drop(columns="diff"),
                on=["player", "opp"], how="left")
    d = add_points(d, ts["mean"], cfg, edge_weight)
    d["pts_learned"] = 0.0 if learned is False else trees.correction(d, ts, learned)
    d["xpts"] += d.pts_learned
    d.attrs.update(goals=float(ts["mean"]), edge_weight=edge_weight)
    return d, ts


def if_starting(pred, cfg=None):
    """The same matches, but as if the player is certain to start. The web app uses these when you correct minutes."""
    more = np.minimum(pred.mins_start / pred.minutes.clip(lower=1), 2)       # the correction grows with the minutes
    sure = pred.assign(p_start=1.0, p_play=1.0, pts_learned=pred.pts_learned * more)
    mean = pred.attrs["goals"]
    return add_points(sure, mean, cfg or S.MODEL, pred.attrs["edge_weight"])
