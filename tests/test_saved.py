"""python -m pytest tests"""
import json

import pandas as pd

from fpl import saved
from fpl import settings as S

POOL = pd.DataFrame({"player": [111, 222], "id": [1, 2]})
NOW = pd.Timestamp("2027-01-05T17:41:00Z")


def test_double_gameweek_is_added_up_and_only_next_gameweek_kept(tmp_path, monkeypatch):
    monkeypatch.setattr(saved, "FOLDER", tmp_path)
    pred = pd.DataFrame({"player": [111, 111, 222, 111], "gw": [20, 20, 20, 21], "xpts": [3, 2.5, 1, 9], "minutes": [80, 70, 30, 90]})
    saved.keep(pred, POOL, 20, NOW, None)
    kept = json.loads((tmp_path / "gw20.json").read_text())
    assert kept["players"] == {"1": [5.5, 150], "2": [1.0, 30]} and kept["saved"] == "2027-01-05T17:41:00Z"


def test_a_missing_gameweek_is_left_empty_and_never_recalculated(monkeypatch):
    monkeypatch.setattr(saved, "read", lambda gw: dict(saved="then", players={"1": [5.5, 90]}) if gw == 2 else None)
    matches = pd.DataFrame({"season": S.SEASON, "gw": [1, 2], "player": [111, 111], "points": [2, 7], "minutes": [90, 80]})
    w = saved.history(matches, POOL, 4, pd.DataFrame({"gw": [1, 2, 3], "done": [True, True, False]}))
    assert w[1] == dict(saved=None, predicted=False, players={1: [None, 2, 90]})
    assert w[2]["players"][1] == [5.5, 7, 80] and w[2]["saved"] == "then"
    assert w[3] == dict(saved=None, predicted=False, players={})


def test_an_unfinished_gameweek_has_no_points_yet(monkeypatch):
    monkeypatch.setattr(saved, "read", lambda gw: dict(saved="then", players={"1": [5.5, 90]}))
    matches = pd.DataFrame({"season": S.SEASON, "gw": [1, 2], "player": [111, 111], "points": [2, 7], "minutes": [90, 80]})
    fix = pd.DataFrame({"gw": [1, 1, 2, 2], "done": [True, False, True, False]})          # one match of gameweek 1 was moved away
    w = saved.history(matches, POOL, 3, fix)
    assert w[1]["players"][1] == [5.5, 2, 90] and w[2]["players"][1] == [5.5, None, None]
    assert saved.history(matches, POOL, 3, fix.assign(done=True))[2]["players"][1] == [5.5, 7, 80]
