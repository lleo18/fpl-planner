import json
import subprocess

import pytest

from fpl import publish


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """A small project with two versions: "old" is online, "new" was just merged and brings new tips."""
    def git(*a):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=tmp_path, check=True,
                              capture_output=True, text=True).stdout.strip()
    (tmp_path / "web").mkdir(), (tmp_path / "config").mkdir()
    git("init", "-q")
    commits = {}
    for name in ("old", "new"):
        (tmp_path / "code.txt").write_text(name)
        (tmp_path / "config" / "tips.json").write_text(name)
        git("add", "code.txt", "config")
        git("commit", "-qm", "Merge pull request #1 from x/y\n\nNew colours" if name == "new" else "First")
        commits[name] = git("rev-parse", "HEAD")
    monkeypatch.setattr(publish.S, "ROOT", tmp_path)
    monkeypatch.setattr(publish.S, "WEB", tmp_path / "web")
    monkeypatch.setattr(publish, "online", lambda: {"commit": commits["old"]})
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))

    def run(works):
        """works(code, tips, new) says whether an attempt succeeds"""
        tried = []

        def attempt(new):
            now = ((tmp_path / "code.txt").read_text(), (tmp_path / "config" / "tips.json").read_text(), new)
            tried.append(now)
            (tmp_path / "web" / "alerts.json").write_text('{"news":null}')
            return None if works(*now) else "a test failed"
        monkeypatch.setattr(publish, "attempt", attempt)
        publish.main()
        return tried, json.loads((tmp_path / "web" / "alerts.json").read_text())["code"], (tmp_path / "out").exists()
    run.commits, run.git = commits, git
    return run


def test_new_code_that_passes_goes_online(repo):
    tried, code, held = repo(lambda *a: True)
    assert tried == [("new", "new", True)] and code == dict(commit=repo.commits["new"], held=None) and not held


def test_broken_code_is_held_and_the_old_code_updates_with_new_tips(repo):
    tried, code, held = repo(lambda code, tips, new: code == "old")
    assert tried == [("new", "new", True), ("old", "new", False)] and held
    assert code == dict(commit=repo.commits["old"], held=dict(commit=repo.commits["new"], title="New colours", why="a test failed"))


def test_tips_that_break_the_old_code_are_left_out(repo):
    tried, code, _ = repo(lambda code, tips, new: (code, tips) == ("old", "old"))
    assert tried[-1] == ("old", "old", False) and code["commit"] == repo.commits["old"]


def test_code_that_is_online_is_not_tested_again(repo, monkeypatch):
    monkeypatch.setattr(publish, "online", lambda: {"commit": repo.commits["new"]})
    assert repo(lambda code, tips, new: not new)[0] == [("new", "new", False)]


def test_nothing_goes_online_when_nothing_works(repo, monkeypatch):
    with pytest.raises(SystemExit, match="Nothing was put online"):
        repo(lambda *a: False)
    repo.git("checkout", "-qf", repo.commits["new"])
    monkeypatch.setattr(publish, "online", lambda: {"commit": "--evil"})          # not a version of this project
    with pytest.raises(SystemExit, match="isn't known"):
        repo(lambda code, *a: code == "old")
