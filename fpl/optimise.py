"""Step 5: plan transfers several gameweeks ahead with linear programming (pulp).

The solver picks squad, line-up, captain and transfers for every week at once,
so it knows when saving a transfer is worth more than using it now.
"""
import math

import pulp

from . import settings as S

LIMIT = {"GKP": 2, "DEF": 5, "MID": 5, "FWD": 3}
XI = {"GKP": (1, 1), "DEF": (3, 5), "MID": (2, 5), "FWD": (1, 3)}


def popular(owned):
    """Extra value a week of owning a player, from the share of managers who own him (percent)."""
    return {p: S.CROWD * math.log10(max(float(x), 0) + 0.1) for p, x in owned.items() if x == x}


def shortlist(players, points, gws, owned, per_pos=28):
    """Keep the solver fast: your squad, the best by points, and the best value."""
    total = {p: sum(points[p].get(g, 0) for g in gws) for p in players}
    keep = set(owned)
    for pos in LIMIT:
        group = [p for p in players if players[p]["pos"] == pos]
        keep |= set(sorted(group, key=lambda p: -total[p])[:per_pos])
        keep |= set(sorted(group, key=lambda p: -total[p] / players[p]["price"])[:10])
    return sorted(keep)


def plan(players, points, gws, squad, sell, bank, free, triple_gw=None, max_moves=2,
         bench=0.12, decay=0.92, keep_value=1.2, seconds=40, wait=False, avoid=(),
         extra=None):
    """players: id -> pos, team, price. points: id -> {gw: expected points}.

    wait: make no transfer in the first gameweek. avoid: players not to buy in the first gameweek.
    extra: id -> value a week of owning the player on top of his points, see popular().
    The first row's "score" is the plan's total worth, for comparing plans.
    """
    pool = shortlist(players, points, gws, squad)
    pr = pulp.LpProblem("transfers", pulp.LpMaximize)
    var = lambda name, cat="Binary": pulp.LpVariable.dicts(name, (pool, gws), 0, 1, cat)
    own, xi, cap, buy, out = var("own"), var("xi"), var("cap"), var("buy"), var("out")
    saved = pulp.LpVariable.dicts("saved", gws + [gws[-1] + 1], 0, 5)
    hits = pulp.LpVariable.dicts("hits", gws, 0, 3, "Integer")
    cash = pulp.LpVariable.dicts("cash", gws, 0)
    price = {p: players[p]["price"] for p in pool}
    get = {p: sell.get(p, price[p]) for p in pool}

    value = []
    like = extra or {}
    for i, g in enumerate(gws):
        w = decay ** i
        armband = 2 if g == triple_gw else 1
        for p in pool:
            x = points[p].get(g, 0)
            value.append(w * x * (xi[p][g] + armband * cap[p][g] + bench * (own[p][g] - xi[p][g])))
            value.append(w * like.get(p, 0) * own[p][g])
        value.append(-4 * w * hits[g])
    value.append(keep_value * saved[gws[-1] + 1])
    pr += pulp.lpSum(value)

    pr += saved[gws[0]] == free
    for i, g in enumerate(gws):
        prev = (lambda p: own[p][gws[i - 1]]) if i else (lambda p: 1 if p in squad else 0)
        for p in pool:
            pr += own[p][g] == prev(p) + buy[p][g] - out[p][g]
            pr += buy[p][g] + out[p][g] <= 1
            pr += xi[p][g] <= own[p][g]
            pr += cap[p][g] <= xi[p][g]
        moves = pulp.lpSum(buy[p][g] for p in pool)
        pr += moves <= (0 if wait and i == 0 else max_moves)
        if i == 0:
            pr += pulp.lpSum(buy[p][g] for p in avoid if p in pool) == 0
        pr += moves <= saved[g] + hits[g]            # every transfer is free or a hit
        pr += pulp.lpSum(xi[p][g] for p in pool) == 11
        pr += pulp.lpSum(cap[p][g] for p in pool) == 1
        for pos, n in LIMIT.items():
            group = [p for p in pool if players[p]["pos"] == pos]
            pr += pulp.lpSum(own[p][g] for p in group) == n
            pr += pulp.lpSum(xi[p][g] for p in group) >= XI[pos][0]
            pr += pulp.lpSum(xi[p][g] for p in group) <= XI[pos][1]
        for team in {players[p]["team"] for p in pool}:
            pr += pulp.lpSum(own[p][g] for p in pool if players[p]["team"] == team) <= 3
        before = cash[gws[i - 1]] if i else bank
        pr += cash[g] == before + pulp.lpSum(get[p] * out[p][g] - price[p] * buy[p][g] for p in pool)
        pr += saved[g + 1] <= saved[g] - moves + hits[g] + 1
    pr.solve(pulp.PULP_CBC_CMD(msg=0, timeLimit=seconds, gapRel=0.0005))
    if pulp.LpStatus[pr.status] != "Optimal":
        return None

    on = lambda v: v.value() > 0.5
    weeks = []
    for g in gws:
        lineup = [p for p in pool if on(xi[p][g])]
        captain = next(p for p in pool if on(cap[p][g]))
        pts = sum(points[p].get(g, 0) for p in lineup)
        pts += points[captain].get(g, 0) * (2 if g == triple_gw else 1)
        weeks.append(dict(gw=g, out=[p for p in pool if on(out[p][g])],
                          buy=[p for p in pool if on(buy[p][g])], captain=captain, xi=lineup,
                          hits=round(hits[g].value()), points=round(pts, 1),
                          bank=round(cash[g].value(), 1)))
    weeks[0]["score"] = round(pulp.value(pr.objective), 2)
    return weeks
