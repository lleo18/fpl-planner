"""Checks the planner before it goes online, and keeps the hourly updates going when a change is broken.

    python -m fpl.publish --check      test the code you have, put nothing online

On GitHub this runs every hour and after every change (.github/workflows/refresh.yml):
  - New code must pass the tests, make fresh data and open every page without errors. Then it goes online.
  - If it doesn't, the last code that worked makes the fresh data instead, and the change is on hold.
  - Code that is online already has passed, so the tests aren't repeated and can't stop an update.
Which code is online is written in web/alerts.json. sync/worker.js reads it there and warns the planner's owner.
"""
import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone

from . import settings as S

SITE = "https://lleo18.github.io/fpl-planner/"
TIPS = "config/tips.json"
PY = sys.executable


def ok(*command, minutes=7):
    """Run one step. Its output goes to the log."""
    print("\n>", *command, flush=True)
    try:
        return subprocess.run(command, cwd=S.ROOT, timeout=minutes * 60).returncode == 0
    except subprocess.TimeoutExpired:
        print(f"Stopped after {minutes} minutes", flush=True)
        return False


def git(*command):
    done = subprocess.run(["git", *command], cwd=S.ROOT, capture_output=True, text=True, encoding="utf-8")
    return done.stdout.strip() if done.returncode == 0 else None


def online():
    """What the planner that is online now says about its own code."""
    try:
        request = urllib.request.Request(f"{SITE}alerts.json?{os.environ.get('GITHUB_RUN_ID', '')}",
                                         headers={"User-Agent": "Mozilla/5.0 (fpl-tool)"})
        with urllib.request.urlopen(request, timeout=30) as reply:
            return json.load(reply).get("code") or {}
    except (OSError, ValueError, AttributeError):
        return {}


def attempt(new):
    """Make the whole planner in web/. Returns what went wrong, or None. new: this code hasn't been online yet."""
    if not ok(PY, "-m", "pip", "install", "-q", "-r", "requirements.txt", *(["pytest"] if new else [])):
        return "the Python packages could not be installed"
    if new:
        tests = sorted(str(f.relative_to(S.ROOT)) for f in (S.ROOT / "tests").glob("*.test.js"))
        # both run, so that the log shows everything that is broken
        if not all([ok(PY, "-m", "pytest", "-q", "tests"), ok("node", "--test", *tests)]):
            return "a test failed"
    if not ok(PY, "-m", "fpl.run"):
        return "making the predictions stopped in an error"
    if os.environ.get("GITHUB_ACTIONS"):      # a new address for every file, so that a browser never mixes old and new ones
        page = S.WEB / "index.html"
        page.write_text(re.sub(r'(<script src="[a-z-]+\.js)"', rf'\1?v={os.environ["GITHUB_RUN_ID"]}"',
                               page.read_text(encoding="utf-8")), encoding="utf-8")
    # code that has been online is stopped only by a front page that doesn't open, not by a fault on a smaller page
    if not ok("node", "tests/pages.js", *([] if new else ["week"]), minutes=3):
        return "a page doesn't open properly" if new else "the front page doesn't open"
    return None


def sign(commit, held):
    """Write into web/alerts.json which code this is, and which change is on hold."""
    path = S.WEB / "alerts.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["code"] = dict(commit=commit, held=held)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def title(commit):
    """The change in words: for a merged pull request its title, which is the first line under the subject."""
    subject, _, body = (git("log", "-1", "--format=%s%n%b", commit) or "").partition("\n")
    first = body.strip().split("\n")[0]
    return (first if subject.startswith("Merge pull request") and first else subject)[:120]


def with_old_code(live, new):
    """Fresh data with the code that worked last. The newest expert tips come along if they work."""
    for tips in (True, False):
        if git("checkout", "-f", "--detach", live) is None:
            return "the earlier version could not be opened"
        if tips and (git("diff", "--quiet", live, new, "--", TIPS) is not None or git("checkout", new, "--", TIPS) is None):
            continue      # no newer tips
        why = attempt(new=False)
        if not why:
            return None
    return why


def main():
    new = git("rev-parse", "HEAD")
    live = online().get("commit")
    if not (isinstance(live, str) and re.fullmatch("[0-9a-f]{40}", live) and git("merge-base", "--is-ancestor", live, new) is not None):
        live = None
    if new == live:
        why = attempt(new=False)
        if why:
            sys.exit(f"\nNothing was put online: {why}. The planner stays as it was after the last update.")
        return sign(live, None)
    why = attempt(new=True)
    if not why:
        return sign(new, None)
    if not live:
        sys.exit(f"\nNothing was put online: {why}, and it isn't known which earlier version worked.")
    held = dict(commit=new, title=title(new), why=why)
    print(f"\n::warning::On hold: {held['title']} ({why}). Updating with the last version that worked, {live[:7]}.", flush=True)
    old = with_old_code(live, new)
    if old:
        sys.exit(f"\nNothing was put online. New version: {why}. Last version that worked: {old}.")
    sign(live, held)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write("held=yes\n")


if __name__ == "__main__":
    if "--check" in sys.argv:
        problem = attempt(new=True)
        sys.exit(f"\nNot ready to go online: {problem}." if problem else None)
    if not os.environ.get("GITHUB_ACTIONS"):
        sys.exit("This switches between versions of the code, so it runs only on GitHub. Use: python -m fpl.publish --check")
    main()
