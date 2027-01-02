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


def best_eleven(squad, players, x):
    """The legal line-up with the most predicted points. x: id -> points."""
    best = sorted(squad, key=lambda p: -x[p])
    eleven = [p for pos in XI for p in [q for q in best if players[q]["pos"] == pos][:XI[pos][0]]]
    return sorted(eleven + [p for p in best if p not in eleven and players[p]["pos"] != "GKP"][:11 - len(eleven)])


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
         extra=None, wildcard=None):
    """players: id -> pos, team, price. points: id -> {gw: expected points}.

    wait: make no transfer in the first gameweek. avoid: players not to buy in the first gameweek.
    extra: id -> value a week of a starter on top of his points, see popular(). On the bench he gets a part of it.
    wildcard: the week (0 = first) with a wildcard, when every transfer is free.
    The first row's "score" is the plan's total worth, for comparing plans. "worth" is the same without extra.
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

    value, liked = [], []
    like = extra or {}
    for i, g in enumerate(gws):
        w = decay ** i
        armband = 2 if g == triple_gw else 1
        for p in pool:
            x = points[p].get(g, 0)
            value.append(w * x * (xi[p][g] + armband * cap[p][g] + bench * (own[p][g] - xi[p][g])))
            need = S.CROWD_BENCH[players[p]["pos"]]
            liked.append(w * like.get(p, 0) * (need * own[p][g] + (1 - need) * xi[p][g]))
        value.append(-4 * w * hits[g])
    value.append(keep_value * saved[gws[-1] + 1])
    worth = pulp.lpSum(value)
    pr += worth + pulp.lpSum(liked)

    pr += saved[gws[0]] == free
    for i, g in enumerate(gws):
        prev = (lambda p: own[p][gws[i - 1]]) if i else (lambda p: 1 if p in squad else 0)
        for p in pool:
            pr += own[p][g] == prev(p) + buy[p][g] - out[p][g]
            pr += buy[p][g] + out[p][g] <= 1
            pr += xi[p][g] <= own[p][g]
            pr += cap[p][g] <= xi[p][g]
        moves = pulp.lpSum(buy[p][g] for p in pool)
        pr += moves <= (15 if i == wildcard else 0 if wait and i == 0 else max_moves)
        if i == 0:
            pr += pulp.lpSum(buy[p][g] for p in avoid if p in pool) == 0
        if i != wildcard:
            pr += moves <= saved[g] + hits[g]        # every transfer is free or a hit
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
        pr += saved[g + 1] <= (saved[g] if i == wildcard else saved[g] - moves + hits[g] + 1)
    pr.solve(pulp.PULP_CBC_CMD(msg=0, timeLimit=seconds, gapRel=0.0005))
    if pulp.LpStatus[pr.status] != "Optimal":
        return None

    on = lambda v: v.value() > 0.5
    weeks = []
    for g in gws:
        lineup = best_eleven([p for p in pool if on(own[p][g])], players, {p: points[p].get(g, 0) for p in pool})
        captain = max(lineup, key=lambda p: points[p].get(g, 0))
        pts = sum(points[p].get(g, 0) for p in lineup)
        pts += points[captain].get(g, 0) * (2 if g == triple_gw else 1)
        weeks.append(dict(gw=g, out=[p for p in pool if on(out[p][g])],
                          buy=[p for p in pool if on(buy[p][g])], captain=captain, xi=lineup,
                          hits=round(hits[g].value()), points=round(pts, 1),
                          bank=round(cash[g].value(), 1)))
    weeks[0]["score"] = round(pulp.value(pr.objective), 2)
    weeks[0]["worth"] = round(pulp.value(worth), 2)
    return weeks


def chip_gains(players, points, gws, squad, sell, bank, free, weeks, extra=None):
    """What a wildcard (over all the weeks) and a free hit (in that week) would add to the plan `weeks`, for each week
    they could be played: {"wildcard": [[week, points], ...], "freehit": ...}. Popularity is left out of the gain."""
    args = (players, points, gws, squad, sell, bank, free)
    plain = plan(*args, extra=extra)
    wild = [(k, plan(*args, extra=extra, wildcard=k)) for k in range(len(gws))]
    have, left, hit = set(squad), bank, []
    for k, w in enumerate(weeks):
        have, left = have - set(w["out"]) | set(w["buy"]), w["bank"]
        one = lambda **kw: plan(players, points, [gws[k]], sorted(have), sell, max(0, left), 1, bench=0, keep_value=0, **kw)
        new, old = one(wildcard=0), one(wait=True)
        if new and old:
            hit.append([k, round(new[0]["worth"] - old[0]["worth"], 1)])
    return dict(wildcard=[[k, round(w[0]["worth"] - plain[0]["worth"], 1)] for k, w in wild if w and plain], freehit=hit)
