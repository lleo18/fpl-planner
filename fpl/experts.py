"""The Expert tips tab: written tips, new videos and what the top managers own.

  config/tips.json   tips and team news, each with a name, a date and a link (written with Claude).
                     News can carry chance (percent to play) and back (date): see use_news in minutes.py
  YouTube            newest videos from the channels below, title and link only
  Official FPL API   the 50 highest-ranked managers' squads, public after each deadline
"""
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime

from . import settings as S
from .sources import api

TIPS = S.ROOT / "config" / "tips.json"
KINDS = {"buy", "hold", "sell", "avoid", "captain"}
SURE = {"manager", "reported", "rumour"}      # who the team news comes from
CHANNELS = {"Let's Talk FPL": "UCxeOc7eFxq37yW_Nc-69deA", "FPL Harry": "UCcPWnCj5AKC19HaySZjb25g",
            "FPL Mate": "UCweDAlFm2LnVcOqaFU4_AGA", "FPL Focal": "UC72QokPHXQ9r98ROfNZmaDw",
            "FPL Raptor": "UC54QLWzsMifTRjNQ02z5pCw", "FPL Family": "UCDG_EqOaaO1SSxEMZwfrSkg"}
FEED = "https://www.youtube.com/feeds/videos.xml?channel_id="
OVERALL = 314                                 # FPL's league of every manager
TOP = 50


def problem(row, known, news=False):
    """Why a tip or news item can't be shown, or None when it is fine."""
    for key in ("who", "date", "url", "text") + (("sure",) if news else ("kind",)):
        if not row.get(key):
            return f"no {key}"
    if not row["url"].startswith("https://"):
        return "link is not https"
    try:
        datetime.strptime(row["date"], "%Y-%m-%d")
    except ValueError:
        return "date is not YYYY-MM-DD"
    if row.get("player") not in known:
        return "unknown player"
    if news and row["sure"] not in SURE or not news and row["kind"] not in KINDS:
        return "unknown label"
    if news and row.get("chance") not in (None, 0, 25, 50, 75, 100):
        return "chance is not 0, 25, 50, 75 or 100"
    if news and row.get("back"):
        try:
            datetime.strptime(row["back"], "%Y-%m-%d")
        except ValueError:
            return "back is not YYYY-MM-DD"
    return None


def tips(known):
    """Read config/tips.json and leave out anything without a source."""
    if not TIPS.exists():
        return None
    data = json.loads(TIPS.read_text(encoding="utf-8"))
    for part in ("tips", "news"):
        good = []
        for row in data.get(part, []):
            why = problem(row, known, part == "news")
            if why:
                print(f"     Left out of {part}: {row.get('name', row.get('player'))} ({why})")
            else:
                good.append(row)
        data[part] = good
    return data


def read_feed(xml, channel):
    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
    return [dict(channel=channel, title=e.findtext("a:title", "", ns),
                 date=e.findtext("a:published", "", ns)[:10],
                 url="https://www.youtube.com/watch?v=" + e.findtext("yt:videoId", "", ns))
            for e in ET.fromstring(xml).findall("a:entry", ns)]


def videos(each=6):
    """Newest videos, at most six per channel. A channel that can't be reached is skipped."""
    found = []
    for channel, code in CHANNELS.items():
        request = urllib.request.Request(FEED + code, headers={"User-Agent": "Mozilla/5.0 (fpl-tool)"})
        try:
            with urllib.request.urlopen(request, timeout=20) as reply:
                found += read_feed(reply.read(), channel)[:each]
        except (OSError, ET.ParseError) as error:
            print(f"     No videos from {channel}: {error}")
    return sorted(found, key=lambda v: v["date"], reverse=True)


def current(found, gw, since=None):
    """Leave out videos made for an earlier gameweek: from before its deadline (since), or with only its number in the title."""
    def old(video):
        named = [int(n) for n in re.findall(r"\b(?:GW|gameweek)\s*(\d{1,2})\b", video["title"], re.I)]
        return named and max(named) < gw or since is not None and video["date"] < since.strftime("%Y-%m-%d")
    return [v for v in found if not old(v)]


def shown(found, limit=10, each=2):
    """The videos to list on the page: the newest, at most two per channel."""
    out, count = [], Counter()
    for video in found:
        count[video["channel"]] += 1
        if count[video["channel"]] <= each:
            out.append(video)
    return out[:limit]


def top_managers(gw, elements):
    """What the 50 highest-ranked managers owned, captained and bought in a gameweek."""
    table = api(f"leagues-classic/{OVERALL}/standings/?page_standings=1")
    if gw < 1 or not table or not elements:
        return None
    own, captain, bought, n = Counter(), Counter(), Counter(), 0
    for row in table["standings"]["results"][:TOP]:
        picks = api(f"entry/{row['entry']}/event/{gw}/picks/")
        if not picks:
            continue
        n += 1
        for p in picks["picks"]:
            own[p["element"]] += 1
            captain[p["element"]] += p["is_captain"]
        if picks.get("active_chip") not in ("wildcard", "freehit"):
            moves = api(f"entry/{row['entry']}/transfers/") or []
            bought.update({t["element_in"] for t in moves if t["event"] == gw})
    if n < TOP / 2:                           # too few answers to mean anything
        return None
    return dict(gw=gw, n=n, players=[[elements[i]["code"], own[i], captain[i], bought[i]]
                                     for i, _ in own.most_common() if i in elements])
