"""Step 2: build one tidy table with a row per player per match."""
import numpy as np
import pandas as pd

from . import settings as S
from . import sources

POS = {"Goalkeeper": "GKP", "Defender": "DEF", "Midfielder": "MID", "Forward": "FWD",
       "GK": "GKP", "GKP": "GKP", "DEF": "DEF", "MID": "MID", "FWD": "FWD"}
RENAME = {"expected_goals": "xg", "expected_assists": "xa", "goals_scored": "goals",
          "total_points": "points", "defensive_contribution": "defcon"}
STATS = ["minutes", "starts", "goals", "assists", "xg", "xa", "saves", "bonus",
         "yellow_cards", "red_cards", "defcon", "points"]


def past_season(season):
    d = sources.vaastav(season, "gws/merged_gw.csv").rename(columns=RENAME)
    d = d[d.position.isin(POS)].copy()                # drops 2024-25 manager cards
    teams = sources.vaastav(season, "teams.csv")
    players = sources.vaastav(season, "players_raw.csv")
    code_of_id = teams.set_index("id").code
    code_of_name = teams.set_index("name").code
    d["player"] = d.element.map(players.set_index("id").code)
    d["team"] = d.team.map(code_of_name)
    d["opp"] = d.opponent_team.map(code_of_id)
    d["pos"] = d.position.map(POS)
    d["home"] = d.was_home.astype(str).eq("True")
    d["date"] = pd.to_datetime(d.kickoff_time, utc=True)
    # `team` is the club at season end; correct it from the match itself
    pair = d.groupby(["fixture", "home"]).team.agg(lambda x: x.mode().iloc[0])
    d["team"] = pd.MultiIndex.from_frame(d[["fixture", "home"]]).map(pair)
    d["team_goals"] = np.where(d.home, d.team_h_score, d.team_a_score)
    d["price"] = d.value / 10
    d["gw"] = d.GW
    if "defcon" not in d:
        d["defcon"] = np.nan
    d["season"] = season
    return d


def fixtures(season, max_age_hours=None):
    frames = [sources.core(season, f"By Gameweek/GW{g}/fixtures.csv", max_age_hours)
              for g in range(1, 39)]
    f = pd.concat([x for x in frames if len(x)])
    f = f[f.tournament == "prem"].copy()
    f["gw"] = f.gameweek.astype(int)
    f["date"] = pd.to_datetime(f.kickoff_time, utc=True, format="ISO8601")
    f = f.rename(columns={"home_team": "home", "away_team": "away"})
    f["done"] = f.finished.astype(str).eq("True")
    return f[["gw", "date", "home", "away", "home_score", "away_score", "done"]].astype(
        {"home": int, "away": int}).sort_values("date").reset_index(drop=True)


def snapshots(season, gws, latest_age=None, fix=None):
    """What FPL showed for each player after each gameweek (status, price, news)."""
    frames = []
    for g in gws:
        age = latest_age if g >= max(gws) - 1 else None
        if fix is not None and age is None:      # was our copy saved before the gameweek settled?
            days = (pd.Timestamp.now(tz="UTC") - fix[fix.gw == g].date.max()).days
            age = max(days - 3, 0) * 24
        d = sources.core(season, f"By Gameweek/GW{g}/player_gameweek_stats.csv", age)
        d["gw"] = g
        frames.append(d)
    s = pd.concat(frames)
    codes = sources.core(season, "players.csv", latest_age).set_index("player_id")
    s["player"] = s.id.map(codes.player_code)
    s["pos"] = s.id.map(codes.position).map(POS)
    return s[s.player.notna()].astype({"player": int})


def current_season(snaps, fix, max_age_hours, season):
    """Turn gameweek totals into match rows (a double gameweek is split evenly)."""
    clubs = sources.core(season, "team_history.csv", max_age_hours)
    codes = sources.core(season, "players.csv", max_age_hours).set_index("player_id").player_code
    clubs["player"] = clubs.player_id.map(codes)
    d = snaps.merge(clubs[["player", "gw", "team_code"]], on=["player", "gw"])
    d = d.rename(columns=RENAME | {"team_code": "team", "now_cost": "price"})
    done = fix[fix.done]
    sides = pd.concat([
        done.assign(team=done.home, opp=done.away, team_goals=done.home_score, at_home=True),
        done.assign(team=done.away, opp=done.home, team_goals=done.away_score, at_home=False)])
    sides = sides[["gw", "date", "team", "opp", "team_goals", "at_home"]].rename(
        columns={"at_home": "home"})
    d = d.merge(sides, on=["gw", "team"])
    matches = d.groupby(["player", "gw"]).opp.transform("size")
    for c in STATS:
        d[c] = d[c] / matches
    d["season"] = season
    return d


def build(max_age_hours=6, season=None, past=None):
    """Returns (matches, fixtures, snapshots of this season). An earlier season can be rebuilt for tests."""
    season, past = season or S.SEASON, S.PAST_SEASONS if past is None else past
    keep = ["season", "gw", "date", "player", "pos", "team", "opp", "home", "price",
            "team_goals"] + STATS
    fix = fixtures(season, max_age_hours)
    played = sorted(fix[fix.done].gw.unique())
    snaps = snapshots(season, played, max_age_hours, fix)
    parts = [past_season(s)[keep] for s in past]
    parts.append(current_season(snaps, fix, max_age_hours, season)[keep])
    m = pd.concat(parts, ignore_index=True)
    m[STATS] = m[STATS].apply(pd.to_numeric)
    m = m.dropna(subset=["player", "team", "opp"]).astype({"player": int, "team": int, "opp": int})
    # Did FPL list the player as out before this match? Then a blank says little about form.
    prev = snaps[["player", "gw", "status"]].assign(gw=snaps.gw + 1, season=season)
    m = m.merge(prev, on=["player", "gw", "season"], how="left")
    m["was_out"] = m.status.isin(["i", "s", "u", "n"]) & (m.minutes == 0)
    return m.drop(columns="status").sort_values("date").reset_index(drop=True), fix, snaps
