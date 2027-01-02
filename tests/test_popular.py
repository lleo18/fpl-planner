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
