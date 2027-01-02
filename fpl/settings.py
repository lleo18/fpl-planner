"""All the numbers you may want to change live here."""
from pathlib import Path

# How far a player's record against one opponent moves his prediction (0 = badge only).
# Tests on 2025/26 and 2026/27 showed that using it makes predictions slightly worse.
RECORD_WEIGHT = 0.0

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"          # downloaded files (cache)
OUT = ROOT / "data" / "powerbi"      # tidy tables for Power BI
WEB = ROOT / "web"                   # the web app
MY_TEAM = ROOT / "config" / "my_team.json"
LAST_TEAM = ROOT / "data" / "my_team.json"     # the newest squad FPL has shown

ENTRY_ID = 4180202                   # your FPL team ID
OWNER = "Leo's team"                 # its name in the web app
SEASON = "2026-27"
LAST_SEASON = "2025-26"
PAST_SEASONS = ["2022-23", "2023-24", "2024-25", "2025-26"]
WORTH_IT = 0.5                       # a transfer must add this many points, or the advice is to save it
# The transfer plan leans a little towards players many managers own: this many points a week for every tenfold in
# ownership (1% = 0, 10% = one step, 100% = two). Gained points in replays of all seven seasons tested, 2020/21 to
# 2026/27. Predictions, line-up and captain are not touched. 0 = off. The same number is in web/teams.js.
CROWD = 0.3
# A bench player gets only part of it: about how often one was needed, for rotation or a missing starter, in the same
# replays. This did as well there as counting the bench in full. Also in web/teams.js.
CROWD_BENCH = {"GKP": 0.1, "DEF": 0.3, "MID": 0.3, "FWD": 0.3}
HORIZON = 8                          # gameweeks to predict ahead

# Chance to play from gameweek 2 ahead: 1 = all learned (fpl/minutes.py), 0 = all from the average of recent line-ups
LEARNED_LATER = 0.5

# FPL scoring (2026/27)
GOAL = {"GKP": 10, "DEF": 6, "MID": 5, "FWD": 4}
CLEAN_SHEET = {"GKP": 4, "DEF": 4, "MID": 1, "FWD": 0}
ASSIST = 3
DEFCON_POINTS = 2
DEFCON_NEEDED = {"GKP": 999, "DEF": 10, "MID": 12, "FWD": 12}

# Model settings, tuned on 2025/26 and checked on 2026/27 (see backtest.py)
MODEL = dict(
    team_halflife=180,     # days until a team result counts half
    team_prior=5,          # "average team" matches mixed into each team
    player_halflife=75,   # days until a player's match counts half
    player_prior=7,        # "typical player at this price" matches mixed in
    minutes_halflife=2.5,  # team matches until a line-up counts half
    minutes_prior=0.35,
    out_weight=0.03,        # how much a match missed through injury counts against a player
    return_pull=0.3,       # first 4 matches after injury: 0 = judge line-ups as seen, 1 = old role
    goal_weight=0.0,       # 0 = judge players by chances (xG), 1 = by goals scored
    fixture_power=1.0,     # below 1.0 softens how much an easy or hard fixture matters
)
