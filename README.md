# FPL planner

One set of predictions, two ways to use it: a web app for planning your team, and tables for Power BI.

    download  ->  predict  ->  plan transfers  ->  web app (web\index.html)
                                               ->  Power BI tables (data\powerbi)

## Start on Windows
1. Install Python from https://www.python.org/downloads/windows/ if you don't have it.
2. Unzip this folder to `C:\fpl-tool`.
3. Double-click `run.bat`. The first run downloads a few seasons of data and takes a few minutes.

Run it again whenever you want fresh numbers. For Power BI, follow `powerbi\GUIDE.md`.

## Online version
`.github/workflows/refresh.yml` runs the tool on GitHub every hour and puts `web/` online with GitHub Pages.
Before new code goes online, `fpl/publish.py` runs the tests, makes fresh data and opens every page in Chrome. If something
fails, the change is on hold and the last version that worked keeps updating every hour. Pull requests get the same checks.
Try them yourself with `python -m fpl.publish --check` (needs Node 22.13 or newer, and Chrome).
GitHub pauses scheduled runs after 60 days without a change to the project. If that happens, open the Actions
tab and turn the workflow back on.

## Files, in reading order
| File | What it does |
|---|---|
| `fpl/settings.py` | Your team ID, scoring rules and model settings |
| `fpl/sources.py` | Downloads the data |
| `fpl/history.py` | Makes one row per player per match |
| `fpl/model.py` | Predicts points |
| `fpl/trees.py` | Sharpens line-up chances and points with decision trees learned on three earlier seasons |
| `fpl/backtest.py` | Tests predictions on gameweeks already played |
| `fpl/optimise.py` | Plans transfers with linear programming |
| `fpl/myteam.py` | Reads your squad (it can't change it) |
| `fpl/experts.py` | Collects expert tips, new videos and the top 50 managers' squads |
| `fpl/videos.py` | Picks tips out of FPL videos with Google's Gemini (optional) |
| `fpl/saved.py` | Keeps the predictions made before each deadline |
| `fpl/run.py` | Runs everything in order |
| `fpl/publish.py` | Checks new code before it goes online, and falls back to the last version that worked |
| `relay/worker.js` | Fetches public teams and leagues for the web app |
| `sync/worker.js` | Keeps plans the same on all devices and sends alerts |
| `web/` | The web app: plain HTML and JavaScript |
| `config/my_team.json` | Your squad, selling prices, bank and free transfers |

## Your squad
FPL shows a squad publicly only after the deadline. The tool reads it from FPL then. FPL closes for a while after each
deadline, and until it opens the page keeps the last squad and says so. Before the deadline it uses
`config/my_team.json`, and you can try changes in the web app.

## Planning week by week
`web/plan.js` keeps transfers, line-up, captain and chip for each gameweek, and works out the squad, money and free
transfers that follow. Tests in `tests/plan.test.js`. The front page (Home) shows the solver's advice. A transfer must add at least
`WORTH_IT` points (`fpl/settings.py` and `web/planner-worker.js`), or the advice is to save it.
The plan leans a little towards players many managers own (`CROWD` in `fpl/settings.py` and `web/teams.js`). A bench player
gets only a part of it, about how often he is needed. Predictions, line-up and captain are not touched, and the points shown on Home leave it out.

Home also says when to play each chip (`chipAdvice` in `web/plan.js`): in its best gameweek in sight, if it adds at least 12 points to the
squad itself, or in the best one left near the end. There is no fixed calendar. Doubles count once FPL's fixtures show them.

To replace a player, open the player and choose the transfer. On a phone the list of replacements covers the screen, and the back button
closes it. The gameweeks counted can be changed there or above the pitch: it is the same setting.

## Friends' teams and mini-leagues
Anyone can open the online version and add their own team. Teams are saved only in that person's browser.
By hand works everywhere. Loading by team ID and comparing with a mini-league need the small service in `relay/`,
because FPL doesn't let other web pages read its data. Put its address in `web/config.js`.
The transfer plan for these teams is solved in the browser with [HiGHS](https://highs.dev) (`web/vendor`, MIT licence),
using the same rules as `fpl/optimise.py`.

## Sync and alerts
Under My team > Sync and alerts, anyone can connect their devices with a short code and turn on alerts: a reminder before each
deadline and a warning when a player in the squad gets injured. It needs the small service in `sync/`, which runs on Cloudflare.
- Each set of devices shares a long random key made in the browser. The service keeps only a fingerprint of it, so a team ID opens nothing.
- For every team, and for your own minutes, the newest edit wins (`web/sync.js`).
- `fpl/run.py` writes `web/alerts.json` every hour: the deadlines and every flagged player. The service reads it every 10 minutes.
- The owner of the planner also gets an alert if the hourly updates stop (after about 3 hours, or 2 when a deadline is near)
  or if a change is on hold.
- On an iPhone, alerts work only after the page is added to the Home Screen. `web/sw.js` shows them.

To set up the service: make a D1 database, make a Worker named `fpl-sync` with the code in `sync/worker.js`, bind the database as `DB`,
and add the Cron Trigger `*/10 * * * *`. Open the Worker's address to check all three. Its address goes in `web/config.js`. It makes its own
alert keys, so there are no secrets to save. Tests in `tests/sync.test.js`.

## Live
The Live page shows your squad's points during matches, a live mini-league table and which players to cheer for, next to
a Text TV screen with comments on your players. It needs the relay. While matches are on it asks FPL once a minute.
- `web/live.js`: expected bonus, automatic substitutions, captaincy and what counts as an event. Tests in `tests/live.test.js`.
- `web/comments.js`: the comments. Add your own lines there. No AI is used.
- `web/live-view.js`: the page.

FPL reports goals, cards, saves and chances (xG), but not missed sitters or when something happened. So a comment can say that a
player had chances worth 0.8 goals, and the minute is shown only if the page was open when it appeared.

## Season
The Season page compares your captains and line-ups with what the planner would have picked from the same squad, and shows what
your transfers gained (`web/season.js`). It works for friends' teams too. Below it is the test of the model itself.

## Newspaper and awards

After each gameweek the Newspaper page makes a front page about a mini-league, and Awards sums up its season. Both are
drawn in the browser as one picture to share. Names and squads stay in the browser and never come to this project.

- `web/paper.js`: picks the stories and the awards. Tests in `tests/paper.test.js`.
- `web/paper-lines.js`: the headlines and jokes. Add your own lines there. No AI is used.
- `web/paper-view.js`: draws the pictures and the pages.

## Expert tips
The tips and team news are in `config/tips.json`. Each needs a player, a name, a date and a link, or it is left out.
They are short summaries in our own words. Claude updates them a day
before and an hour before each deadline. The top 50 managers' squads and new YouTube videos refresh by themselves.

Tips from what is said in videos need a free Gemini key from https://aistudio.google.com/apikey. Save it on GitHub under
Settings > Secrets and variables > Actions as `GEMINI_KEY`. Never put it in a file: this project is public.

## Limits
- Expert tips don't change the predictions.
- Predictions don't know line-ups, press conferences or a new manager's plans.
- Opponents are rated on attack and defence, not by playing position: that was tested and didn't improve predictions.
- Bonus points use past bonus, so this season's rule changes show up gradually.
- The plan for your own team makes at most two transfers a gameweek. It plans around the chips you choose. Home advises on chips, but the plan leaves the choice to you.
- Plans use today's prices for future gameweeks.

## Data
[FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights) and
[vaastav/Fantasy-Premier-League](https://github.com/vaastav/Fantasy-Premier-League).

## Who will play
`fpl/minutes.py` predicts each player's chance to start from recent line-ups, FPL's injury flags, ownership, price and
rivals for the place. Half of the answer comes from `fpl/trees.py`, which also reads the managers' transfers in and out:
those carry late team news. The trees sit in `config/trees.json`, learned on 2023/24 to 2025/26. They never saw 2026/27.
`python -m fpl.minutes` learns the weights again and prints the test on both seasons.
Team news in `config/tips.json` can carry `chance` (0, 25, 50, 75 or 100 percent to play in that gameweek) and `back`
(the date an injured player returns). Those feed the predictions. Rumours never do.
In the web app, open a player to put in your own minutes. They are kept in that browser, and on the devices you have connected.
