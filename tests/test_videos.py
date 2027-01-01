import io
import json

from fpl import videos

PEOPLE = [(1, "Wirtz", "Florian Wirtz", "Liverpool"), (2, "James", "Reece James", "Chelsea"),
          (3, "James", "Daniel James", "Leeds"), (4, "Ødegaard", "Martin Ødegaard", "Arsenal"),
          (5, "Silva", "Bernardo Silva", "Man City"), (6, "Silva", "Eli Silva", "Bournemouth")]
VIDEO = dict(channel="C", title="GW19 tips", date="2999-01-01", url="https://www.youtube.com/watch?v=abc")
TIP = dict(player="Wirtz", club="Liverpool", kind="buy", reason="Good fixture", seconds=75)


def test_names_are_matched_only_when_clear():
    assert videos.find("Odegaard", "Arsenal", PEOPLE) == 4
    assert videos.find("James", "Leeds United", PEOPLE) == 3
    assert videos.find("James", "", PEOPLE) is None
    assert videos.find("Silva", "Bournemouth", PEOPLE) == 6
    assert videos.find("Nobody", "Arsenal", PEOPLE) is None


def test_rows_link_to_the_moment_and_skip_other_gameweeks():
    answer = dict(gameweek=19, tips=[TIP, TIP, {**TIP, "kind": "maybe"}])
    got = videos.rows(VIDEO, answer, 19, PEOPLE)
    assert len(got) == 1 and got[0]["url"].endswith("&t=75s") and got[0]["who"] == "C at 1:15"
    assert videos.rows(VIDEO, answer, 20, PEOPLE) == []


def test_each_video_is_read_once(monkeypatch, tmp_path):
    calls = []

    def reply(request, timeout):
        calls.append(request)
        text = json.dumps(dict(gameweek=19, tips=[TIP]))
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": text}]}}]}).encode())
    monkeypatch.setattr(videos, "STORE", tmp_path)
    monkeypatch.setattr(videos.urllib.request, "urlopen", reply)
    monkeypatch.setenv("GEMINI_KEY", "k")
    short = {**VIDEO, "title": "Tips #shorts", "url": VIDEO["url"] + "2"}
    for _ in range(2):
        assert len(videos.tips([VIDEO, short], 19, PEOPLE)) == 1
    assert len(calls) == 1


def test_no_key_and_failures_are_harmless(monkeypatch, tmp_path):
    monkeypatch.setattr(videos, "STORE", tmp_path)
    monkeypatch.delenv("GEMINI_KEY", raising=False)
    assert videos.tips([VIDEO], 19, PEOPLE) == []

    def broken(request, timeout):
        raise OSError("quota")
    monkeypatch.setattr(videos.urllib.request, "urlopen", broken)
    monkeypatch.setenv("GEMINI_KEY", "k")
    assert videos.tips([VIDEO], 19, PEOPLE) == [] and not list(tmp_path.iterdir())


def test_a_busy_model_is_replaced_by_the_next(monkeypatch):
    used = []

    def ask(video, key, model):
        used.append(model)
        if len(used) == 1:
            raise videos.urllib.error.HTTPError("u", 503, "busy", {}, None)
        return "answer"
    monkeypatch.setattr(videos, "ask", ask)
    assert videos.ask_any(VIDEO, "k", videos.time.time() + 60) == "answer"
    assert used == videos.MODELS[:2]


def test_a_captain_who_is_injured_is_taken_as_misheard():
    answer = dict(gameweek=19, tips=[{**TIP, "kind": "captain"}, {**TIP, "kind": "sell"}])
    assert [t["kind"] for t in videos.rows(VIDEO, answer, 19, PEOPLE, {1})] == ["sell"]
