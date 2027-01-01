"""Picks tips out of FPL videos with Google's Gemini, which YouTube's owner lets read public videos.

It needs a free Gemini key in GEMINI_KEY and is skipped without one. Each video is read once and the
answer is kept in data/videos. Free use is limited to 8 hours of video a day, so few are read per run.
"""
import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

from . import settings as S

STORE = S.ROOT / "data" / "videos"
MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]    # the next one is used when one is busy
URL = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
BUSY = {429, 500, 503, 504}
MINUTES = 6                                              # stop starting new requests after this
PER_RUN, PER_DAY, PER_VIDEO = 2, 10, 12
SKIP = re.compile(r"#|\blive\b|stream|wrapped", re.I)     # shorts, and streams that last for hours
KINDS = ["buy", "hold", "sell", "avoid", "captain"]
PROMPT = f"""This is a Fantasy Premier League video. List the clearest pieces of advice the presenter gives about
players for the coming gameweek, at most {PER_VIDEO}. Only include what the presenter actually says. Leave out
sponsors, players only mentioned in passing, and results of past gameweeks. For each one give the player's
surname, the player's club, the kind of advice, the reason in your own words (at most 20 words, no quotes),
and the time in seconds where it is said. Also give the gameweek number the advice is for."""
TEXT, WHOLE = {"type": "STRING"}, {"type": "INTEGER"}
SHAPE = {"type": "OBJECT", "required": ["gameweek", "tips"], "properties": {
    "gameweek": WHOLE,
    "tips": {"type": "ARRAY", "items": {
        "type": "OBJECT", "required": ["player", "club", "kind", "reason", "seconds"],
        "properties": {"player": TEXT, "club": TEXT, "kind": {"type": "STRING", "enum": KINDS},
                       "reason": TEXT, "seconds": WHOLE}}}}}


def ask(video, key, model=MODELS[0]):
    """Send one YouTube link to Gemini and return its answer."""
    body = {"contents": [{"parts": [{"fileData": {"fileUri": video["url"]}}, {"text": f"{PROMPT}\nThe video's title, which often names the captain or a sale: {video['title']}"}]}],
            "generationConfig": {"responseMimeType": "application/json", "responseSchema": SHAPE,
                                 "mediaResolution": "MEDIA_RESOLUTION_LOW", "temperature": 0}}
    request = urllib.request.Request(URL.format(model), json.dumps(body).encode(), {
        "Content-Type": "application/json", "x-goog-api-key": key})
    with urllib.request.urlopen(request, timeout=150) as reply:
        parts = json.load(reply)["candidates"][0]["content"]["parts"]
    answer = json.loads("".join(p.get("text", "") for p in parts if not p.get("thought")))
    return dict(gameweek=int(answer["gameweek"]), tips=list(answer["tips"]))


def ask_any(video, key, stop):
    """Try each model in turn while Google says the one before is busy."""
    for model in MODELS:
        try:
            return ask(video, key, model)
        except urllib.error.HTTPError as error:
            if error.code not in BUSY or model == MODELS[-1] or time.time() > stop:
                raise
            print(f"     {model} is busy, trying the next one")


def explain(error):
    """Google's own words for a refusal, and whether the video itself may be the problem."""
    if not isinstance(error, urllib.error.HTTPError):
        return str(error), not isinstance(error, OSError)
    try:
        text = json.load(error)["error"]["message"]
    except (OSError, ValueError, KeyError, TypeError):
        text = str(error)
    return text[:300], error.code == 400 and "API key" not in text


def plain(text):
    text = str(text).replace("ø", "o").replace("Ø", "O").replace("ß", "ss")
    text = unicodedata.normalize("NFD", text)
    return " ".join(re.findall(r"[a-z]+", "".join(c for c in text if not unicodedata.combining(c)).lower()))


def find(name, club, people):
    """The one player who fits a name and club, or None when it isn't clear. people: (id, name, full name, club)"""
    want, club = set(plain(name).split()), set(plain(club).split())
    if not want:
        return None
    fits = [p for p in people if want <= set(plain(f"{p[1]} {p[2]}").split())]
    if len(fits) > 1:
        fits = [p for p in fits if club and club & set(plain(p[3]).split())] or fits
    if len(fits) > 1:
        fits = [p for p in fits if plain(p[1]) == plain(name)] or fits
    return fits[0][0] if len(fits) == 1 else None


def rows(video, answer, gw, people, out_injured=()):
    """Turn an answer into tips, dropping another gameweek, an unclear player, or a pick who won't play.

    Gemini can mishear a name. A captain or buy tip for a player who is out is most likely that.
    """
    if answer["gameweek"] != gw:
        return []
    out, seen = [], set()
    for t in answer["tips"][:PER_VIDEO]:
        player, kind = find(t.get("player", ""), t.get("club", ""), people), t.get("kind")
        reason = " ".join(str(t.get("reason", "")).split())
        if player is None or kind not in KINDS or not reason or (player, kind) in seen:
            continue
        if player in out_injured and kind in ("buy", "captain"):
            continue
        seen.add((player, kind))
        at = max(0, int(t.get("seconds") or 0))
        out.append(dict(player=player, name=t["player"], kind=kind, text=reason[:200], date=video["date"],
                        who=f"{video['channel']} at {at // 60}:{at % 60:02d}", channel=video["channel"],
                        url=f"{video['url']}&t={at}s", auto=True))
    return out


def tips(videos, gw, people, out_injured=()):
    """Tips from recent videos. Never stops the run: a video that fails is tried again next time."""
    key, now = os.environ.get("GEMINI_KEY"), datetime.now(timezone.utc)
    oldest = (now - timedelta(days=5)).strftime("%Y-%m-%d")
    STORE.mkdir(parents=True, exist_ok=True)
    today = sum(time.time() - f.stat().st_mtime < 86400 for f in STORE.glob("*.json"))
    room, found = min(PER_RUN, PER_DAY - today), []
    stop = time.time() + MINUTES * 60
    for video in videos:
        if SKIP.search(video["title"]) or video["date"] < oldest:
            continue
        saved = STORE / f"{video['url'].split('=')[-1]}.json"
        failed = saved.with_suffix(".failed")               # one line per try, gives up after three
        tries = len(failed.read_text().splitlines()) if failed.exists() else 0
        if not saved.exists() and key and room > 0 and tries < 3 and time.time() < stop:
            room -= 1
            try:
                saved.write_text(json.dumps(ask_any(video, key, stop)), encoding="utf-8")
                print(f"     Read video: {video['channel']}")
            except (OSError, ValueError, KeyError, IndexError, TypeError) as error:
                why, video_problem = explain(error)
                print(f"     Could not read a video from {video['channel']}: {why}")
                if video_problem:
                    failed.write_text("x\n" * (tries + 1))
        if saved.exists():
            answer = json.loads(saved.read_text(encoding="utf-8"))
            good = rows(video, answer, gw, people, out_injured)
            print(f"     {video['channel']}, GW{answer['gameweek']}: {len(good)} of {len(answer['tips'])} tips kept")
            for tip in good:
                print(f"       {tip['url'].split('&t=')[-1]:>6} {tip['kind']} {tip['name']}: {tip['text']}")
            found += good
    return found
