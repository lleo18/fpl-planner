"""Your own gameweeks for Power BI: what you picked, what was predicted and what happened."""
import json

import pandas as pd

from . import settings as S
from .sources import api


def picks(gw):
    """Your squad in one finished gameweek. It never changes afterwards, so it is downloaded once."""
    path = S.RAW / "squads" / f"{S.ENTRY_ID}-gw{gw}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    data = api(f"entry/{S.ENTRY_ID}/event/{gw}/picks/")
    if data:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")
    return data


def tables(weeks, pool):
    """Two tables: one row per player you had in a gameweek, and one row per gameweek."""
    code = pool.set_index("id").player.to_dict()
    mine, total = [], []
    for gw, week in weeks.items():
        if all(v[1] is None for v in week["players"].values()):      # not finished yet
            continue
        data = picks(gw)
        if not data:
            continue
        for p in data["picks"]:
            x, points, minutes = week["players"].get(p["element"], (None, None, None))
            mine.append(dict(gw=gw, player=code.get(p["element"]), position=p["position"], multiplier=p["multiplier"],
                             captain=int(p["is_captain"]), predicted=x, points=points, minutes=minutes))
        h = data["entry_history"]
        total.append(dict(gw=gw, points=h["points"] - h["event_transfers_cost"], hit=h["event_transfers_cost"],
                          transfers=h["event_transfers"], bench_points=h["points_on_bench"], overall_rank=h["overall_rank"],
                          chip=data["active_chip"] or "", predictions="saved" if week["saved"] else "recalculated"))
    return pd.DataFrame(mine).dropna(subset=["player"]).astype({"player": int}) if mine else pd.DataFrame(), pd.DataFrame(total)
