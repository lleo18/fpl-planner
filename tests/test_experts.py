from datetime import datetime

from fpl import experts

TIP = dict(player=1, kind="buy", who="A", date="2026-12-31", url="https://a.b", text="Why")


def test_tips_need_a_source_and_a_known_player():
    assert experts.problem(TIP, {1}) is None
    assert experts.problem(TIP, {2}) == "unknown player"
    assert experts.problem({**TIP, "url": ""}, {1}) == "no url"
    assert experts.problem({**TIP, "url": "javascript:x"}, {1}) == "link is not https"
    assert experts.problem({**TIP, "date": "today"}, {1}) == "date is not YYYY-MM-DD"
    assert experts.problem({**TIP, "sure": "maybe"}, {1}, news=True) == "unknown label"


def test_video_feed():
    xml = """<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
      <entry><yt:videoId>abc</yt:videoId><title>GW19</title><published>2026-12-31T10:00:00+00:00</published></entry></feed>"""
    assert experts.read_feed(xml, "C") == [dict(channel="C", title="GW19", date="2026-12-31",
                                                url="https://www.youtube.com/watch?v=abc")]


def test_top_managers_counts(monkeypatch):
    monkeypatch.setattr(experts, "TOP", 1)
    replies = {"leagues-classic/314/standings/?page_standings=1": {"standings": {"results": [{"entry": 9}]}},
               "entry/9/event/18/picks/": {"active_chip": None, "picks": [
                   {"element": 5, "is_captain": True}, {"element": 6, "is_captain": False}]},
               "entry/9/transfers/": [{"element_in": 6, "event": 18}, {"element_in": 5, "event": 17}]}
    monkeypatch.setattr(experts, "api", replies.get)
    top = experts.top_managers(18, {5: {"code": 50}, 6: {"code": 60}})
    assert top["players"] == [[50, 1, 1, 0], [60, 1, 0, 1]]


def test_videos_for_an_earlier_gameweek_are_left_out():
    video = lambda title, date="2027-01-02": dict(title=title, date=date)
    found = [video("FPL GW19 Final Thoughts"), video("Gameweek 20 picks"), video("My team"), video("Best GW20 team", "2026-12-30"), video("GW19 review, GW20 plans")]
    assert [v["title"] for v in experts.current(found, 20, datetime(2027, 1, 1))] == ["Gameweek 20 picks", "My team", "GW19 review, GW20 plans"]
