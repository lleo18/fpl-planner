"""Step 1: download. Every file is cached in data/raw.

Sources
  FPL Core Insights (GitHub)  current season, refreshed twice a day
  vaastav (GitHub)            earlier seasons, match by match
  Official FPL API            your own team, plus live prices and injury news
"""
import json
import time
import urllib.error
import urllib.request
from urllib.parse import quote

import pandas as pd

from . import settings as S

CORE = "https://raw.githubusercontent.com/olbauday/FPL-Core-Insights/main/data/"
VAASTAV = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/"
API = "https://fantasy.premierleague.com/api/"


def download(url, name, max_age_hours=None):
    """Return the local path of a file, downloading it when missing or too old."""
    path = S.RAW / name
    if path.exists():
        age = (time.time() - path.stat().st_mtime) / 3600
        if max_age_hours is None or age < max_age_hours:
            return path
    path.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (fpl-tool)"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                path.write_bytes(response.read())
            return path
        except urllib.error.HTTPError:
            raise
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 * (attempt + 1))


def core(season, file, max_age_hours=None):
    folder = f"{season[:4]}-20{season[-2:]}"          # 2026-27 -> 2026-2027
    path = download(CORE + quote(f"{folder}/{file}"), f"core/{folder}/{file}", max_age_hours)
    return pd.read_csv(path, low_memory=False)


def vaastav(season, file):
    return pd.read_csv(download(VAASTAV + f"{season}/{file}", f"vaastav/{season}/{file}"),
                       low_memory=False)


def api(path):
    """Read the official FPL API. Returns None when it cannot be reached."""
    request = urllib.request.Request(API + path, headers={"User-Agent": "Mozilla/5.0 (fpl-tool)"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except (OSError, ValueError):
        return None
