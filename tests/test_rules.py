import numpy as np
import pandas as pd

from fpl import minutes, myteam, optimise, run
from fpl.model import availability, poisson

DAY = pd.Timedelta(days=1)
NOW = pd.Timestamp("2026-12-31 12:00", tz="UTC")


def test_selling_price_gives_half_of_the_rise():
    assert myteam.selling_price(7.5, 7.8) == 7.6
    assert myteam.selling_price(7.5, 7.6) == 7.5
    assert myteam.selling_price(7.5, 7.2) == 7.2


def test_free_transfers_replay():
    week = lambda gw, n: {"event": gw, "event_transfers": n}
    assert myteam.free_transfers([week(1, 0), week(2, 0), week(3, 1)], [], 4) == 2
    assert myteam.free_transfers([week(g, 0) for g in range(1, 10)], [], 10) == 5
    assert myteam.free_transfers([week(1, 0), week(2, 3)], [], 3) == 1            # a hit
    wc = [{"event": 3, "name": "wildcard"}]
    assert myteam.free_transfers([week(1, 0), week(2, 0), week(3, 9)], wc, 4) == 2


def test_team_from_api(monkeypatch):
    replies = {
        "event/18/picks/": {"active_chip": None, "entry_history": {"bank": 5}, "picks": [
            {"element": 1, "is_captain": True, "is_vice_captain": False},
            {"element": 2, "is_captain": False, "is_vice_captain": True}]},
        "history/": {"current": [{"event": 1, "event_transfers": 0},
                                 {"event": 2, "event_transfers": 1}], "chips": []},
        "transfers/": [{"element_in": 2, "element_in_cost": 60, "event": 2, "time": "2026-09-01"}]}
    monkeypatch.setattr(myteam, "api", lambda path: replies[path.split("/", 2)[2]])
    team = myteam.from_api(18, {1: dict(code=11, now_cost=54, cost_change_start=4),
                                2: dict(code=22, now_cost=63, cost_change_start=0)})
    assert [p["sell"] for p in team["squad"]] == [5.2, 6.1]
    assert team["bank"] == 0.5 and team["gw"] == 19


def test_last_gameweek_counts_when_the_season_list_lags():
    history = {"current": [{"event": 1, "event_transfers": 0}, {"event": 2, "event_transfers": 0}], "chips": []}
    picks = {"active_chip": None, "entry_history": {"event_transfers": 2}}
    full = myteam.with_latest(history, picks, 3)
    assert myteam.free_transfers(full["current"], full["chips"], 4) == 1


def test_last_known_squad_is_kept_while_fpl_is_closed(monkeypatch, tmp_path):
    monkeypatch.setattr(myteam.S, "MY_TEAM", tmp_path / "mine.json")
    monkeypatch.setattr(myteam.S, "LAST_TEAM", tmp_path / "data" / "last.json")
    (tmp_path / "mine.json").write_text('{"gw": 19}')
    shown = {"gw": 20}
    monkeypatch.setattr(myteam, "from_api", lambda gw, elements: shown)
    assert myteam.load(19, {1: 1}) == {"gw": 19}          # entered by hand, still current
    assert myteam.load(20, {1: 1}) == {"gw": 20}
    shown = None
    assert myteam.load(21, {1: 1}) == {"gw": 20}          # FPL is closed: not back to the old one


def test_availability():
    kicks = [NOW + 2 * DAY, NOW + 6 * DAY, NOW + 17 * DAY]
    assert list(availability("d", 75, "Knock", kicks, NOW))[0] == 0.75
    assert list(availability("s", 0, "Suspended until 5 Jan", kicks, NOW)) == [0, 1, 1]
    assert list(availability("i", 0, "Knee injury - Expected back 16 Jan", kicks, NOW)) == [0, 0, 0.8]
    assert availability("u", 0, "Has joined Getafe", kicks, NOW).sum() == 0


def test_poisson_adds_to_one():
    assert np.allclose(poisson([0.5, 1.4, 3]).sum(1), 1, atol=1e-4)


def test_plan_is_legal():
    rng = np.random.default_rng(1)
    pos = ["GKP"] * 12 + ["DEF"] * 30 + ["MID"] * 30 + ["FWD"] * 18
    players = {i: dict(pos=p, team=i % 20, price=round(4 + rng.random() * 6, 1)) for i, p in enumerate(pos)}
    points = {i: {g: rng.random() * 6 for g in (1, 2, 3)} for i in players}
    squad = [0, 1, 12, 13, 14, 15, 16, 42, 43, 44, 45, 46, 72, 73, 74]
    weeks = optimise.plan(players, points, [1, 2, 3], squad, {}, 1.0, 1)
    now = set(squad)
    for w in weeks:
        now = (now - set(w["out"])) | set(w["buy"])
        assert len(now) == 15 and set(w["xi"]) <= now and len(w["xi"]) == 11 and w["bank"] >= -1e-6
        assert [sum(players[i]["pos"] == p for i in now) for p in ("GKP", "DEF", "MID", "FWD")] == [2, 5, 5, 3]
        teams = [players[i]["team"] for i in now]
        assert max(teams.count(t) for t in teams) <= 3


# ----------------------------------------------------------- minutes
def news_pool(**change):
    row = dict(player=1, pos="MID", team=3, price=7.0, owned=10.0, status="a", chance=None, news="")
    return pd.DataFrame([row | change])


def heard(pool, gw=20, fpl=None, **news):
    row = dict(player=1, who="Manager", date="2026-12-31", sure="manager", text="Words.") | news
    return minutes.use_news(pool, [row], gw, 20, NOW, {1: fpl}).iloc[0]


def test_team_news_becomes_a_flag():
    assert tuple(heard(news_pool(), chance=50)[["status", "chance"]]) == ("d", 50)
    assert tuple(heard(news_pool(status="d", chance=25, news="x"), chance=100)[["status", "chance", "news"]]) == ("a", 100, "")
    out = heard(news_pool(), back="2027-01-20")
    assert out.status == "i" and minutes.return_date(out.news, NOW) == pd.Timestamp("2027-01-20", tz="UTC")


def test_team_news_that_must_not_count():
    assert heard(news_pool(), chance=0, sure="rumour").status == "a"
    assert heard(news_pool(), chance=0, gw=19).status == "a"                                    # an old gameweek
    assert heard(news_pool(status="s", chance=0, news="x"), chance=100).status == "s"           # banned stays banned
    later = heard(news_pool(status="d", chance=25, news="x"), fpl="2027-01-01T09:00:00Z", chance=100)
    assert later.chance == 25                                                                   # FPL knew more
    same = heard(news_pool(status="d", chance=25, news="x"), fpl="2026-12-31T09:00:00Z", chance=75)
    assert same.chance == 25


def test_chance_to_play():
    days = pd.date_range("2026-10-01", periods=12, freq="7D", tz="UTC")
    base = dict(pos="MID", team=3, opp=4, was_out=False)
    m = pd.DataFrame([base | dict(player=p, date=d, minutes=90 * s, starts=s)
                      for d in days for p, s in ((1, 1), (2, 0), (3, 1), (4, 1))]).sort_values("date")
    pool = pd.concat([news_pool(player=1), news_pool(player=2), news_pool(player=3, status="d", chance=50),
                      news_pool(player=4, status="s", chance=0, news="Suspended until 16 Jan")])
    x = minutes.features(m, NOW, pool).reset_index()
    x = pd.concat([x.assign(date=NOW + pd.Timedelta(days=7 * k), ahead=k) for k in (0, 7)])
    start, play = minutes.chances(x, minutes.load())
    regular, bench, doubt, banned = start[:4]
    assert regular > 0.85 and 0.75 > doubt > bench and bench < 0.05 and banned == 0
    assert start[7] > 0.3 and (play >= start).all()                                             # back from the ban


def test_every_transfer_is_free_or_a_hit():
    pos = ["GKP"] * 6 + ["DEF"] * 12 + ["MID"] * 12 + ["FWD"] * 9
    players = {i: dict(pos=p, team=i % 20, price=5.0) for i, p in enumerate(pos)}
    squad = [0, 1, 6, 7, 8, 9, 10, 18, 19, 20, 21, 22, 30, 31, 32]
    points = {i: {g: 1 if i in squad else 4 for g in (1, 2)} for i in players}
    a, b = optimise.plan(players, points, [1, 2], squad, {}, 0, 1)
    assert a["hits"] == max(0, len(a["buy"]) - 1)
    assert b["hits"] == max(0, len(b["buy"]) - 1)        # one new free transfer, nothing borrowed
    still = optimise.plan(players, points, [1, 2], squad, {}, 0, 1, wait=True)
    assert still[0]["buy"] == [] and still[0]["score"] < a["score"]


def test_price_forecast():
    element = lambda code, calibrating, *ahead: dict(
        code=code, price_change_calibrating=calibrating, price_change_percent="12.5", price_change_locked_until=None,
        price_change_projections=[dict(offset=i, projected_percent=str(x), likelihood=0) for i, x in enumerate(ahead)])
    live = dict(elements=[element(1, False, 60, 90, 101.5), element(2, False, 0, 1, 2), element(3, True, 0, 0, 0)],
                game_config=dict(settings=dict(price_change_deadlines=["a", "b", "c"])))
    info, close = run.price_forecast(live)
    assert info == dict(nights=["a", "b", "c"], paused=False)
    assert close == {1: [12.5, [60, 90, 101.5], None]}
    live["elements"] = live["elements"][2:]
    assert run.price_forecast(live)[0]["paused"]                  # nobody has a forecast yet
    assert run.price_forecast(None)[0]["paused"]                  # FPL isn't answering


def test_plan_prefers_the_popular_of_two_equal_players():
    players, points, squad = {}, {}, []
    for pos, n in optimise.LIMIT.items():
        for k in range(n + 2):
            i = f"{pos}{k}"
            players[i] = dict(pos=pos, team=f"{pos}{k}", price=5.0)
            points[i] = {1: 6.0 if pos == "MID" and k >= n else 3.0, 2: 6.0 if pos == "MID" and k >= n else 3.0}
            if k < n:
                squad.append(i)
    for hit, other in (("MID5", "MID6"), ("MID6", "MID5")):
        liked = optimise.popular({hit: 50.0, other: 1.0})
        week = optimise.plan(players, points, [1, 2], squad, {}, 0, 1, max_moves=1, extra=liked)[0]
        assert week["buy"] == [hit]
        assert week["points"] == 11 * 3 + 3 + 6          # what it predicts stays the same: the new man plays and is captain
