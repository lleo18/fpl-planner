from fpl import optimise


def test_plan_prefers_the_popular_of_two_equal_players():
    players, points, squad = {}, {}, []
    for pos, n in optimise.LIMIT.items():
        for k in range(n + 2):
            i = f"{pos}{k}"
            players[i] = dict(pos=pos, team=f"{pos}{k}", price=5.0)
            points[i] = {1: 6.0 if pos == "MID" and k >= n else 3.0, 2: 6.0 if pos == "MID" and k >= n else 3.0}
            if k < n:
                squad.append(i)
    for hit, other in (("MID5", "MID6"), ("MID6", "MID5")):
        liked = optimise.popular({hit: 50.0, other: 1.0})
        week = optimise.plan(players, points, [1, 2], squad, {}, 0, 1, max_moves=1, extra=liked)[0]
        assert week["buy"] == [hit]
        assert week["points"] == 11 * 3 + 3 + 6          # what it predicts stays the same: the new man plays and is captain


def test_popularity_counts_less_on_the_bench_and_never_in_the_worth():
    players = {f"{pos}{k}": dict(pos=pos, team=f"{pos}{k}", price=5.0) for pos, n in optimise.LIMIT.items() for k in range(n)}
    points = {p: {1: 3.0} for p in players}
    for bench, part in (("GKP1", 0.1), ("DEF4", 0.3)):
        points = {p: {1: 1.0 if p == bench else 3.0} for p in players}
        run = lambda extra: optimise.plan(players, points, [1], list(players), {}, 0, 1, max_moves=0, extra=extra)[0]
        plain, liked = run(None), run({bench: 1.0})
        assert abs(liked["score"] - plain["score"] - part) < 0.02
        assert liked["worth"] == plain["worth"] == plain["score"]


def test_wildcard_rebuilds_the_squad_and_keeps_the_saved_transfers():
    players, points, squad = {}, {}, []
    for pos, n in optimise.LIMIT.items():
        for k in range(2 * n):
            i = f"{pos}{k}"
            players[i], points[i] = dict(pos=pos, team=i, price=5.0), {1: 3.0 if k < n else 5.0, 2: 3.0 if k < n else 5.0}
            squad += [i] if k < n else []
    week = optimise.plan(players, points, [1, 2], squad, {}, 0, 1, wildcard=0)
    assert len(week[0]["buy"]) == 15 and week[0]["hits"] == 0 and week[1]["buy"] == []
    gains = optimise.chip_gains(players, points, [1, 2], squad, {}, 0, 1, optimise.plan(players, points, [1, 2], squad, {}, 0, 1))
    assert gains["freehit"][0][0] == 0 and gains["freehit"][0][1] > gains["freehit"][1][1] > 0
    assert gains["wildcard"][0][1] > gains["wildcard"][1][1]
