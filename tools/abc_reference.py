"""Exact reference ("oracle") implementation of the Allamanda HPP / ABC spec (docs/02).

Uses fractions.Fraction => no floating point error at all. The Postgres functions must
reproduce these numbers. Do not "optimise" this file; clarity and exactness only.
"""
from fractions import Fraction as F
import math

FORMULA_VERSION = 1


def fr(x):
    return x if isinstance(x, F) else F(str(x))


def round_half_up(x, digits):
    k = 10 ** digits
    return F(math.floor(x * k + F(1, 2)), k)


# ---------- Stage 1 + 2: resources -> activity pools -> rates ----------
def activity_rates(fx, mode=None):
    """fx: dict with activities, resource_costs, allocations, capacity, products, usage, volumes."""
    mode = mode or fx.get("capacity_mode", "capacity")
    pools = {a: F(0) for a in fx["activities"]}
    for rc in fx["resource_costs"]:
        shares = [al for al in fx["allocations"] if al["resource"] == rc["name"]]
        if sum(fr(s["share_pct"]) for s in shares) != 100:
            raise ValueError(f"allocation of '{rc['name']}' must total exactly 100")
        for s in shares:
            pools[s["activity"]] += fr(rc["amount"]) * fr(s["share_pct"]) / 100
    consumed = {a: F(0) for a in fx["activities"]}
    for v in fx.get("volumes", []):
        y = fr(fx["products"][v["product"]]["yield_qty"])
        for u in fx["usage"]:
            if u["product"] == v["product"]:
                consumed[u["activity"]] += fr(v["units"]) / y * fr(u["driver_qty_per_batch"])
    out = {}
    for a, meta in fx["activities"].items():
        cap = fr(fx["capacity"][a]) if a in fx.get("capacity", {}) else None
        if mode == "absorb_all":
            rate = pools[a] / consumed[a] if consumed[a] > 0 else None
        else:
            rate = pools[a] / cap if cap and cap > 0 else None
        absorbed = rate * consumed[a] if rate is not None else F(0)
        out[a] = dict(cost_class=meta["cost_class"], pool=pools[a], capacity=cap,
                      consumed=consumed[a], rate=rate, absorbed=absorbed,
                      unused=pools[a] - absorbed)
    return out


# ---------- Product cost ----------
def hpp(fx, product, mode=None):
    p = fx["products"][product]
    items = [r for r in fx["recipe"] if r["product"] == product]
    if not items:
        raise ValueError("recipe needs at least 1 ingredient")
    material = F(0)
    for r in items:
        ing = fx["ingredients"][r["ingredient"]]
        waste = fr(ing.get("waste_pct", 0))
        unit_cost = fr(ing["price"]) / fr(ing["pack_qty_base"])
        material += fr(r["qty_base"]) / (1 - waste) * unit_cost
    rates = activity_rates(fx, mode)
    labor = overhead = F(0)
    for u in fx["usage"]:
        if u["product"] != product:
            continue
        r = rates[u["activity"]]
        if r["rate"] is None:
            if fr(u["driver_qty_per_batch"]) > 0:
                raise ValueError(f"driver capacity/volume missing for {u['activity']}")
            continue
        cost = r["rate"] * fr(u["driver_qty_per_batch"])
        if r["cost_class"] == "labor":
            labor += cost
        else:
            overhead += cost
    batch = material + labor + overhead
    y = fr(p["yield_qty"])
    return dict(material=material, labor=labor, overhead=overhead, batch=batch, unit=batch / y)


# ---------- Pricing ----------
def price_suggest(unit_cost, method, percent, step=1):
    unit_cost, percent, step = fr(unit_cost), fr(percent), int(step)
    if unit_cost < 0 or step < 1:
        raise ValueError("invalid input")
    if method == "markup":
        if percent < 0:
            raise ValueError("markup must be >= 0")
        raw = unit_cost * (1 + percent / 100)
    else:
        if percent < 0 or percent >= 100:
            raise ValueError("margin must be >= 0 and < 100")
        raw = unit_cost / (1 - percent / 100)
    suggested = F(math.ceil(round_half_up(raw / step, 6))) * step
    return dict(raw=raw, suggested=suggested, profit=suggested - unit_cost)


# ---------- Reconciliation ----------
def reconciliation(fx, mode=None):
    rates = activity_rates(fx, mode)
    total_resources = sum(fr(r["amount"]) for r in fx["resource_costs"])
    pools = sum(r["pool"] for r in rates.values())
    absorbed = sum(r["absorbed"] for r in rates.values())
    unused = sum(r["unused"] for r in rates.values())
    return dict(resource_total=total_resources, allocated_total=pools,
                absorbed_total=absorbed, unused_total=unused)
