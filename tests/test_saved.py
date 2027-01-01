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


def test_saved_numbers_win_over_recalculated_ones(monkeypatch):
    monkeypatch.setattr(saved, "read", lambda gw: dict(saved="then", players={"1": [5.5, 90]}) if gw == 2 else None)
    matches = pd.DataFrame({"season": S.SEASON, "gw": [1, 2], "player": [111, 111], "points": [2, 7], "minutes": [90, 80]})
    test = pd.DataFrame({"gw": [1, 2], "player": [111, 111], "xpts": [4.0, 4.0]})
    w = saved.history(test, matches, POOL, 4)
    assert w[1]["players"][1] == [4.0, 2, 90] and w[1]["saved"] is None
    assert w[2]["players"][1] == [5.5, 7, 80] and w[2]["saved"] == "then"
    assert w[3] == dict(saved=None, predicted=False, players={})
