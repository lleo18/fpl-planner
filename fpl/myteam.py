"""Your squad. Read only: nothing here can change your real FPL team.

FPL shows a squad publicly only after the deadline. Until then the squad in
config/my_team.json is used, and the web app lets you edit it by hand.
FPL closes for a while after each deadline. Then the last squad it showed is kept.
"""
import json

from . import settings as S
from .sources import api


def selling_price(bought, now):
    """FPL gives you half of any price rise, rounded down to 0.1."""
    bought, now = round(bought * 10), round(now * 10)
    return (bought + (now - bought) // 2 if now > bought else now) / 10


def free_transfers(history, chips, next_gw):
    """Replay the season to count saved free transfers (maximum 5)."""
    used = {h["event"]: h["event_transfers"] for h in history}
    if not used:
        return 1
    chip = {c["event"]: c["name"] for c in chips}
    free = 1
    for gw in range(min(used) + 1, next_gw):
        if chip.get(gw) in ("wildcard", "freehit"):
            continue
        free = min(5, max(0, free - used.get(gw, 0)) + 1)
    return free


def with_latest(history, picks, gw):
    """The season list can lag behind the squad, so take the last gameweek from the squad itself."""
    weeks, chips = list(history["current"]), list(history["chips"])
    if all(h["event"] != gw for h in weeks):
        weeks.append(dict(event=gw, event_transfers=picks["entry_history"].get("event_transfers", 0)))
    if picks.get("active_chip") and all(c["event"] != gw for c in chips):
        chips.append(dict(event=gw, name=picks["active_chip"]))
    return dict(current=weeks, chips=chips)


def from_api(last_gw, elements):
    """elements: FPL id -> dict(code, now_cost, cost_change_start)"""
    base = f"entry/{S.ENTRY_ID}/"
    picks = latest = api(f"{base}event/{last_gw}/picks/")
    if picks and picks.get("active_chip") == "freehit":      # squad returns to the week before
        picks = api(f"{base}event/{last_gw - 1}/picks/")
    history, moves = api(f"{base}history/"), api(f"{base}transfers/")
    if not picks or not history or moves is None:
        return None
    history = with_latest(history, latest, last_gw)
    bought = {}
    undone = {c["event"] for c in history["chips"] if c["name"] == "freehit"}      # free hit buys don't stay
    for t in sorted((t for t in moves if t["event"] not in undone), key=lambda t: t["time"]):
        bought[t["element_in"]] = t["element_in_cost"] / 10
    squad = []
    for p in picks["picks"]:
        e = elements[p["element"]]
        paid = bought.get(p["element"], (e["now_cost"] - e["cost_change_start"]) / 10)
        squad.append(dict(player=e["code"], paid=paid, sell=selling_price(paid, e["now_cost"] / 10),
                          captain=p["is_captain"], vice=p["is_vice_captain"]))
    return dict(gw=last_gw + 1, bank=picks["entry_history"]["bank"] / 10, chip=None,
                free_transfers=free_transfers(history["current"], history["chips"], last_gw + 1),
                source="FPL", squad=squad, played=[[c["name"], c["event"]] for c in history["chips"]])


def read(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def load(next_gw, elements):
    mine = read(S.MY_TEAM)
    if mine and mine["gw"] >= next_gw:                    # entered by hand for this gameweek
        return mine
    live = from_api(next_gw - 1, elements) if elements else None
    if live:
        S.LAST_TEAM.parent.mkdir(parents=True, exist_ok=True)
        S.LAST_TEAM.write_text(json.dumps(live, indent=1), encoding="utf-8")
        return live
    print("     FPL isn't showing squads right now, so the last known squad is kept")
    return max((t for t in (mine, read(S.LAST_TEAM)) if t), key=lambda t: t["gw"], default=None)
