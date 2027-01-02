"""Runs every step: download, predict, plan, and write the files that the web
app and Power BI read.   python -m fpl.run
"""
import hashlib
import json
import os
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import backtest, experts, history, minutes, model, myteam, optimise, saved, season, sources, trees, videos
from . import settings as S

PARTS = {"pts_minutes": "minutes", "pts_goals": "goals", "pts_assists": "assists",
         "pts_cs": "clean sheet", "pts_conceded": "goals conceded", "pts_saves": "saves",
         "pts_defcon": "defensive actions", "pts_bonus": "bonus", "pts_cards": "cards",
         "pts_record": "opponent record", "pts_learned": "learned correction"}


def player_pool(snaps, matches, live):
    """One row per player with today's price, ownership and injury news."""
    s = snaps[snaps.gw == snaps.gw.max()].drop_duplicates("player")
    clubs = sources.core(S.SEASON, "players.csv", 6).set_index("player_code").team_code
    pool = pd.DataFrame({
        "player": s.player, "id": s.id, "name": s.web_name,
        "full_name": s.first_name.fillna("") + " " + s.second_name.fillna(""),
        "pos": s.pos, "price": s.now_cost, "owned": s.selected_by_percent, "status": s.status,
        "chance": s.chance_of_playing_next_round, "news": s.news.fillna(""), "form": s.form,
        "total": s.total_points, "ppg": s.points_per_game, "season_minutes": s.minutes,
        "season_xg": s.expected_goals, "season_xa": s.expected_assists, "fpl": s.ep_next, "tin": s.transfers_in_event,
        "tout": s.transfers_out_event, "pen": s.penalties_order, "corner": s.corners_and_indirect_freekicks_order})
    # season totals: the snapshot holds single-gameweek values for these
    season = matches[matches.season == S.SEASON].groupby("player")
    for col, stat in (("season_minutes", "minutes"), ("season_xg", "xg"), ("season_xa", "xa"), ("total", "points")):
        pool[col] = pool.player.map(season[stat].sum())
    pool["starts"] = pool.player.map(season.starts.sum())
    pool["team"] = pool.player.map(clubs)
    if live:
        e = pd.DataFrame(live["elements"]).set_index("code")
        for col, key in (("status", "status"), ("news", "news"), ("team", "team_code"),
                         ("chance", "chance_of_playing_next_round"), ("form", "form"), ("fpl", "ep_next"),
                         ("tin", "transfers_in_event"), ("tout", "transfers_out_event"), ("pen", "penalties_order"),
                         ("corner", "corners_and_indirect_freekicks_order")):
            pool[col] = pool.player.map(e[key]).where(pool.player.isin(e.index), pool[col])
        pool["form"] = pd.to_numeric(pool.form)
        pool["price"] = pool.player.map(e.now_cost / 10).fillna(pool.price)
        pool["owned"] = pd.to_numeric(pool.player.map(e.selected_by_percent)).fillna(pool.owned)
    return pool.dropna(subset=["team"]).astype({"team": int}).reset_index(drop=True)


def main():
    now = pd.Timestamp(datetime.now(timezone.utc))
    print("1/5  Downloading data")
    matches, fix, snaps = history.build()
    live = sources.api("bootstrap-static/")
    print("     Live FPL prices and news:", "yes" if live else "not reachable, using the latest copy")
    teams = sources.core(S.SEASON, "teams.csv").set_index("code")
    weeks = sources.core(S.SEASON, "gameweek_summaries.csv", 6).sort_values("id")
    deadlines = dict(zip(weeks.id, pd.to_datetime(weeks.deadline_time, utc=True, format="ISO8601")))
    if live:
        deadlines = {e["id"]: pd.Timestamp(e["deadline_time"]) for e in live["events"]}
    next_gw = min((g for g, t in deadlines.items() if t > now), default=38)
    gws = list(range(next_gw, min(38, next_gw + S.HORIZON - 1) + 1))

    print(f"2/5  Predicting gameweeks {gws[0]}-{gws[-1]}")
    pool = player_pool(snaps, matches, live)
    tips = experts.tips(set(pool.player))
    if tips:
        flagged = {e["code"]: e.get("news_added") for e in live["elements"]} if live else {}
        pool = minutes.use_news(pool, tips["news"], tips["gw"], next_gw, now, flagged)
    upcoming = fix[fix.gw.isin(gws) & ~fix.done]
    pred, strength = model.predict(matches, upcoming, now, pool, edge_weight=S.RECORD_WEIGHT)

    print("3/5  Testing the model on past gameweeks")
    test = backtest.walk(matches, fix, snaps, S.SEASON, range(4, int(snaps.gw.max()) + 1),
                         weights=minutes.load(test=S.SEASON))
    scores = backtest.report(test)

    print("4/5  Planning transfers")
    elements = {e["id"]: e for e in live["elements"]} if live else None
    team = myteam.load(next_gw, elements)
    points = pred.groupby(["player", "gw"]).xpts.sum().unstack().fillna(0)
    points = {p: row.to_dict() for p, row in points.iterrows()}
    info = {r.player: dict(pos=r.pos, team=r.team, price=r.price)
            for r in pool.itertuples() if r.player in points}
    moves, rivals, chips = None, {}, None
    if team:
        squad = [p["player"] for p in team["squad"]]
        crowd = optimise.popular({r.player: r.owned for r in pool.itertuples()})
        triple = next_gw if team.get("chip") == "triple captain" and team["gw"] == next_gw else None
        moves = optimise.plan(
            info, points, gws[:5], squad, {p["player"]: p["sell"] for p in team["squad"]},
            team["bank"], team["free_transfers"],
            triple_gw=triple, extra=crowd)
        stay = optimise.plan(info, points, gws[:5], squad, {}, team["bank"],
                             team["free_transfers"], triple_gw=triple, max_moves=0)
        if moves and moves[0]["buy"]:        # how close is the call? saving the transfer, and the best other idea
            again = lambda **kw: optimise.plan(
                info, points, gws[:5], squad, {p["player"]: p["sell"] for p in team["squad"]},
                team["bank"], team["free_transfers"], triple_gw=triple, extra=crowd, **kw)
            gap = lambda a, b: dict(behind=round(a[0]["score"] - b[0]["score"], 1), pts=round(a[0]["worth"] - b[0]["worth"], 1), out=b[0]["out"], buy=b[0]["buy"])
            wait, other = again(wait=True), again(avoid=moves[0]["buy"])
            if wait and gap(moves, wait)["behind"] < S.WORTH_IT:      # too little to spend a transfer on
                rivals["skipped"] = dict(gain=max(0, gap(moves, wait)["behind"]), pts=gap(moves, wait)["pts"], out=moves[0]["out"], buy=moves[0]["buy"])
                moves = wait
            else:
                rivals = {name: gap(moves, x) for name, x in (("wait", wait), ("other", other)) if x}
        if moves and not triple:
            chips = optimise.chip_gains(info, points, gws[:5], squad, {p["player"]: p["sell"] for p in team["squad"]},
                                        team["bank"], team["free_transfers"], moves, extra=crowd)
        for week, same in zip(moves or [], stay or []):
            week["stay"] = same["points"]

    saved.keep(pred, pool, next_gw, now, moves)

    print("     Collecting expert tips")
    seen = experts.videos()
    people = list(zip(pool.player, pool.name.fillna(""), pool.full_name, pool.team.map(teams.name)))
    expert = dict(tips=tips, videos=experts.shown(experts.current(seen, next_gw, deadlines.get(next_gw - 1))),
                  spoken=videos.tips(seen, next_gw, people, set(pool.player[pool.chance <= 25])),
                  top=experts.top_managers(next_gw - 1, elements))

    print("5/5  Writing files for the web app and Power BI")
    record = model.opponent_record(matches)
    record = record[record.player.isin(pool.player)]
    write_powerbi(pool, pred, matches, teams, deadlines, record, team, moves, test, fix, strength)
    write_web(pool, pred, matches, teams, deadlines, gws, record, team, moves, scores, now, live, strength, expert, rivals, chips)
    write_alerts(live, deadlines, now)
    weeks_done = saved.history(matches, pool, next_gw, fix)
    saved.write_web(weeks_done)
    if not os.environ.get("GITHUB_ACTIONS"):                # the website doesn't need your Power BI tables
        for name, table in zip(("fact_my_pick", "fact_my_gameweek"), season.tables(weeks_done, pool)):
            if len(table):
                table.to_csv(S.OUT / f"{name}.csv", index=False, encoding="utf-8")
    print(f"\nDone. Next deadline: gameweek {next_gw}, {deadlines[next_gw]:%d %b %H:%M} UTC")


def write_powerbi(pool, pred, matches, teams, deadlines, record, team, moves, test, fix, strength):
    S.OUT.mkdir(parents=True, exist_ok=True)
    save = lambda d, name: d.to_csv(S.OUT / f"{name}.csv", index=False, encoding="utf-8")
    t = teams.reset_index()[["code", "name", "short_name"]]
    t.columns = ["team", "team_name", "team_short"]
    t["attack"] = t.team.map(strength["attack"]).round(3)
    t["defence"] = t.team.map(strength["defence"]).round(3)
    save(t, "dim_team")
    mine = {p["player"] for p in team["squad"]} if team else set()
    short = teams.short_name
    side = lambda opp, home: opp.map(short) + np.where(home.astype(bool), " (H)", " (A)")
    p = pool.assign(club=pool.team.map(teams.name), in_my_team=pool.player.isin(mine).astype(int),
                    label=pool.name + " (" + pool.team.map(teams.short_name) + ")")
    save(p.drop(columns=["id", *(c for c in trees.CROWD if c != "form")]).round(2), "dim_player")
    save(pd.DataFrame({"gw": list(deadlines), "deadline_utc": [d.strftime("%Y-%m-%d %H:%M:%S")
                                                             for d in deadlines.values()]}), "dim_gameweek")
    pred = pred.assign(opponent=side(pred.opp, pred.is_home))
    cols = ["player", "gw", "opponent", "team", "opp", "is_home", "minutes", "xpts", *PARTS, "x_goals",
            "x_assists", "cs", "team_xg", "opp_xg", "haul", "blank"]
    save(pred[cols].rename(columns={"cs": "clean_sheet_chance", "haul": "chance_10_plus", "blank": "chance_blank"}).astype({"is_home": int}).round(3),
         "fact_prediction")
    m = matches[(matches.season == S.SEASON) & matches.player.isin(pool.player)]
    m = m.assign(date=m.date.dt.strftime("%Y-%m-%d"), home=m.home.astype(int),
                 opponent=side(m.opp, m.home))
    save(m.drop(columns=["was_out", "pos", "team_goals", "season"]).round(3), "fact_match")
    record = record.assign(opponent=record.opp.map(short)).dropna(subset=["opponent"])
    save(record[["player", "opponent", "games", "points", "goals", "assists", "edge"]].round(2),
         "fact_vs_opponent")
    save(test[["player", "gw", "xpts", "points", "fpl", "xmin", "minutes"]].round(2),
         "fact_model_test")


def price_forecast(live):
    """FPL's own price forecast: when prices change next, and how close each player is.
    FPL calls a player "calibrating" while it has no forecast for him, as after a deadline.
    Then only the next night is judged, by his progress so far. On 1 January 2027 that was right for all 13 players over 100%."""
    config = (live or {}).get("game_config") or {}
    nights = config.get("settings", {}).get("price_change_deadlines") or []
    known = [e for e in (live or {}).get("elements", []) if e.get("price_change_projections")]
    ready = [e for e in known if not e.get("price_change_calibrating")]
    close = {}
    for e in known:
        progress = float(e.get("price_change_percent") or 0)
        ahead = [progress] if e.get("price_change_calibrating") else [
            float(x["projected_percent"] or 0) for x in sorted(e["price_change_projections"], key=lambda x: x["offset"])]
        if max(map(abs, ahead)) >= 50:
            close[e["code"]] = [progress, ahead, e.get("price_change_locked_until")]
    return dict(nights=nights, paused=not ready or not nights), close


def write_alerts(live, deadlines, now):
    """A small file for the alerts (sync/worker.js): coming deadlines, and everyone with a flag in FPL.
    The news is left out when FPL is closed, because the daily copy may be older than what was already told."""
    news = {e["id"]: [e["web_name"], int(e["chance_of_playing_next_round"] or 0), (e["news"] or "").strip().rstrip(".")]
            for e in live["elements"] if e["status"] != "a"} if live else None
    data = dict(updated=now.strftime("%Y-%m-%dT%H:%M:%SZ"), owner=S.ENTRY_ID,
                deadlines=[[int(g), t.strftime("%Y-%m-%dT%H:%M:%SZ")] for g, t in sorted(deadlines.items()) if t > now], news=news)
    (S.WEB / "alerts.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def write_web(pool, pred, matches, teams, deadlines, gws, record, team, moves, scores, now, live, strength, expert, rivals, chips):
    start = {e["code"]: (e["now_cost"] - e["cost_change_start"]) / 10 for e in live["elements"]} if live else {}
    code = teams.short_name.to_dict()
    price_info, price_close = price_forecast(live)
    r1, r2 = (lambda x: round(float(x), 1)), (lambda x: round(float(x), 2))
    by_player = dict(tuple(pred.groupby("player")))
    rec = {k: d for k, d in record.groupby("player")}
    recent = {k: d.tail(8) for k, d in matches[matches.season == S.SEASON].groupby("player")}
    sure = dict(tuple(model.if_starting(pred).groupby("player")))
    players = []
    for p in pool.itertuples():
        if p.player not in by_player:
            continue
        games = [[int(x.gw), code[x.opp], int(x.is_home), r2(x.xpts), round(x.minutes)]
                 + [r2(getattr(x, c)) for c in PARTS] + [r2(x.haul), r2(x.blank)] for x in by_player[p.player].itertuples()]
        # chance to start (%), then minutes, points by part, 10+ and blank chances if they do start
        starts = [[round(chance * 100), round(x.minutes)] + [r2(getattr(x, c)) for c in PARTS] + [r2(x.haul), r2(x.blank)]
                  for x, chance in zip(sure[p.player].itertuples(), by_player[p.player].p_start)] if p.status != "u" else []
        opponents = {g[1] for g in games}
        vs = [[code[x.opp], int(x.games), r1(x.points), int(x.goals), int(x.assists), r2(x.edge)]
              for x in rec[p.player].itertuples() if code.get(x.opp) in opponents
              ] if p.player in rec else []
        last = [[int(x.gw), code[x.opp], int(x.home), round(x.points), round(x.minutes),
                 round(x.goals), r2(x.xg), round(x.assists)]
                for x in recent[p.player].itertuples()] if p.player in recent else []
        players.append(dict(
            id=int(p.player), e=int(p.id), sp=start.get(p.player), n=p.name if isinstance(p.name, str) else p.full_name, f=p.full_name,
            t=code[p.team], p=p.pos, c=r1(p.price), o=r1(p.owned), s=p.status, news=p.news or "",
            tot=int(p.total), st=int(p.starts or 0), mins=int(p.season_minutes or 0),
            xg=r1(p.season_xg), xa=r1(p.season_xa), g=games, z=starts, vs=vs, last=last,
            **({"pc": price_close[p.player]} if p.player in price_close else {})))
    sides = pred.drop_duplicates(["team", "gw", "opp"]).sort_values("date")
    fx = {code[t]: [[int(x.gw), code[x.opp], int(x.is_home), r2(x.team_xg), r2(x.cs)]
                    for x in d.itertuples()] for t, d in sides.groupby("team")}
    fx_teams = sorted(pred.team.unique())
    # changes only when the page's own code does, so that an open page can offer a reload
    files = [f for f in sorted(S.WEB.glob("*")) if f.suffix in (".js", ".html") and f.name != "data.js"]
    version = hashlib.sha256(b"".join(f.read_bytes() for f in files)).hexdigest()[:12]
    (S.WEB / "version.json").write_text(json.dumps(dict(code=version)), encoding="utf-8")
    data = dict(
        code=version, updated=now.strftime("%Y-%m-%dT%H:%M:%SZ"), live=bool(live), gws=gws,
        deadline=deadlines[gws[0]].strftime("%Y-%m-%dT%H:%M:%SZ"), parts=list(PARTS.values()),
        teams={r.short_name: r.name_ for r in teams.rename(columns={"name": "name_"}).itertuples()},
        clubs={int(r.id): r.short_name for r in teams.itertuples()},      # FPL's club number -> short name
        fixtures=fx,
        strength={code[t]: [r2(strength["attack"][t]), r2(strength["defence"][t])] for t in fx_teams},
        players=players, prices=price_info, team=team, entry=S.ENTRY_ID, owner=S.OWNER, plan=moves, rivals=rivals, chips=chips, expert=expert, test=json.loads(scores.to_json(orient="index")))
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), default=int)
    S.WEB.mkdir(exist_ok=True)
    (S.WEB / "data.js").write_text("window.FPL = " + text + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
