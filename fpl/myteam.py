"""Your squad. Read only: nothing here can change your real FPL team.

FPL shows a squad publicly only after the deadline. Until then the squad in
config/my_team.json is used, and the web app lets you edit it by hand.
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


def from_api(last_gw, elements):
    """elements: FPL id -> dict(code, now_cost, cost_change_start)"""
    base = f"entry/{S.ENTRY_ID}/"
    picks = api(f"{base}event/{last_gw}/picks/")
    if picks and picks.get("active_chip") == "freehit":      # squad returns to the week before
        picks = api(f"{base}event/{last_gw - 1}/picks/")
    history, moves = api(f"{base}history/"), api(f"{base}transfers/")
    if not picks or not history or moves is None:
        return None
    bought = {}
    undone = {c["event"] for c in history["chips"] if c["name"] == "freehit"}      # free hit buys don't stay
    for t in sorted((t for t in moves if t["event"] not in undone), key=lambda t: t["time"]):
        bought[t["element_in"]] = t["element_in_cost"] / 10
    squad = []
    for p in picks["picks"]:
        e = elements[p["element"]]
        paid = bought.get(p["element"], (e["now_cost"] - e["cost_change_start"]) / 10)
        squad.append(dict(player=e["code"], sell=selling_price(paid, e["now_cost"] / 10),
                          captain=p["is_captain"], vice=p["is_vice_captain"]))
    return dict(gw=last_gw + 1, bank=picks["entry_history"]["bank"] / 10, chip=None,
                free_transfers=free_transfers(history["current"], history["chips"], last_gw + 1),
                source="FPL", squad=squad)


def load(next_gw, elements):
    saved = json.loads(S.MY_TEAM.read_text(encoding="utf-8")) if S.MY_TEAM.exists() else None
    if elements and (saved is None or saved["gw"] < next_gw):
        live = from_api(next_gw - 1, elements)
        if live:
            S.MY_TEAM.write_text(json.dumps(live, indent=1), encoding="utf-8")
            return live
    return saved
