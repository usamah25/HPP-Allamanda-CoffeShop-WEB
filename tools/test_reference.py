"""Self-tests of the oracle: (A) hand-calculated numbers, (B) invariants on 5000 random cases."""
import random, unittest
from fractions import Fraction as F
from abc_reference import *
from fixtures import FX01

class HandCalculated(unittest.TestCase):
    """Numbers below were calculated by hand in docs/02 section 6 (independent of the code)."""
    def test_unit_costs(self):
        self.assertEqual(F(300000, 1000) * 18, 5400)
        self.assertEqual(F(80000, 1000) * 50, 4000)

    def test_pools_and_rates_capacity_mode(self):
        r = activity_rates(FX01)
        self.assertEqual({k: v["pool"] for k, v in r.items()},
            {"Persiapan bahan": 1650000, "Mesin kopi": 2400000, "Pembuatan minuman": 5600000, "Pengemasan": 350000})
        self.assertEqual({k: v["rate"] for k, v in r.items()},
            {"Persiapan bahan": 100, "Mesin kopi": 300, "Pembuatan minuman": 250, "Pengemasan": 40})
        self.assertEqual({k: v["consumed"] for k, v in r.items()},
            {"Persiapan bahan": 12500, "Mesin kopi": 7500, "Pembuatan minuman": 20000, "Pengemasan": 7500})

    def test_product_hpp_capacity_mode(self):
        a = hpp(FX01, "Es Kopi Gula Aren")
        self.assertEqual((a["material"], a["labor"], a["overhead"], a["unit"]), (11115, 950, 340, 12405))
        c = hpp(FX01, "Cafe Latte")   # 5400 + 12000 + 10/0.95*120 + 400 + 1290
        self.assertEqual(c["material"], F(5400 + 12000 + 400) + F(1200, 1) / F(95, 100))
        self.assertEqual(c["labor"] + c["overhead"], 1290)
        self.assertEqual(hpp(FX01, "Americano")["unit"], 6000 + 940)

    def test_reconciliation_capacity_mode(self):
        rc = reconciliation(FX01)
        self.assertEqual((rc["resource_total"], rc["allocated_total"], rc["absorbed_total"], rc["unused_total"]),
                         (10000000, 10000000, 8800000, 1200000))

    def test_absorb_all_mode(self):
        r = activity_rates(FX01, "absorb_all")
        self.assertEqual({k: v["rate"] for k, v in r.items()},
            {"Persiapan bahan": 132, "Mesin kopi": 320, "Pembuatan minuman": 280, "Pengemasan": F(140, 3)})
        rc = reconciliation(FX01, "absorb_all")
        self.assertEqual((rc["absorbed_total"], rc["unused_total"]), (10000000, 0))

    def test_pricing(self):
        self.assertEqual(price_suggest(20000, "markup", 25)["suggested"], 25000)
        self.assertEqual(price_suggest(20000, "margin", 20)["suggested"], 25000)
        self.assertEqual(price_suggest(20000, "margin", 25)["suggested"], 26667)
        self.assertEqual(price_suggest(20000, "margin", 25, 100)["suggested"], 26700)
        self.assertEqual(price_suggest(12405, "markup", 80)["suggested"], 22329)
        for bad in [("margin", 100), ("margin", -1), ("markup", -5)]:
            with self.assertRaises(ValueError): price_suggest(1000, *bad)

class Invariants(unittest.TestCase):
    def random_fixture(self, rnd):
        acts = {f"A{i}": dict(cost_class=rnd.choice(["labor", "overhead"]), driver="d") for i in range(rnd.randint(1, 5))}
        prods = {f"P{i}": dict(yield_qty=str(rnd.choice([1, 1, 2, 5, 10]))) for i in range(rnd.randint(1, 4))}
        ings = {f"I{i}": dict(price=str(rnd.randint(100, 500000)), pack_qty_base=str(rnd.choice([100, 250, 750, 1000, 3000])),
                              waste_pct=str(rnd.choice(["0", "0", "0.02", "0.05", "0.1"]))) for i in range(rnd.randint(2, 6))}
        res, allocs = [], []
        for i in range(rnd.randint(1, 6)):
            res.append(dict(name=f"R{i}", amount=str(rnd.randint(1, 20000000))))
            chosen = rnd.sample(list(acts), rnd.randint(1, len(acts)))
            left = 10000  # percent in 1/100 steps => exact total 100.00
            for j, a in enumerate(chosen):
                s = left if j == len(chosen) - 1 else rnd.randint(1, max(1, left - (len(chosen) - j - 1)))
                left -= s
                allocs.append(dict(resource=f"R{i}", activity=a, share_pct=str(F(s, 100))))
        usage = [dict(product=p, activity=a, driver_qty_per_batch=str(rnd.randint(1, 8))) for p in prods for a in acts if rnd.random() < .8]
        vols = [dict(product=p, units=str(rnd.randint(50, 5000))) for p in prods]
        recipe = [dict(product=p, ingredient=i, qty_base=str(rnd.randint(1, 200))) for p in prods for i in rnd.sample(list(ings), rnd.randint(1, len(ings)))]
        fx = dict(ingredients=ings, products=prods, recipe=recipe, activities=acts, resource_costs=res,
                  allocations=allocs, usage=usage, volumes=vols, capacity={})
        for a in acts:
            cons = sum(F(v["units"]) / F(prods[v["product"]]["yield_qty"]) * F(u["driver_qty_per_batch"])
                       for v in vols for u in usage if u["product"] == v["product"] and u["activity"] == a)
            fx["capacity"][a] = str(max(1, int(cons * F(rnd.choice([100, 110, 130, 200]), 100)) + 1))
        return fx

    def test_random(self):
        rnd = random.Random(20261128)
        for n in range(5000):
            fx = self.random_fixture(rnd)
            for mode in ("capacity", "absorb_all"):
                rates = activity_rates(fx, mode)
                rc = reconciliation(fx, mode)
                # 1. all resource cost is allocated to activities, exactly
                self.assertEqual(rc["resource_total"], rc["allocated_total"])
                # 2. absorbed + unused = pool (nothing lost, nothing invented)
                self.assertEqual(rc["absorbed_total"] + rc["unused_total"], rc["allocated_total"])
                # 3. absorb_all: no unused cost for any activity that is consumed
                if mode == "absorb_all":
                    for r in rates.values():
                        if r["consumed"] > 0: self.assertEqual(r["unused"], 0)
                else:
                    for r in rates.values():  # capacity >= consumed by construction
                        self.assertGreaterEqual(r["unused"], 0)
                # 4. cost carried by all units produced = absorbed cost
                carried = F(0)
                for v in fx["volumes"]:
                    y = F(fx["products"][v["product"]]["yield_qty"])
                    for u in fx["usage"]:
                        if u["product"] == v["product"] and rates[u["activity"]]["rate"] is not None:
                            carried += F(v["units"]) / y * F(u["driver_qty_per_batch"]) * rates[u["activity"]]["rate"]
                self.assertEqual(carried, rc["absorbed_total"])
                # 5. hpp per unit * yield = batch cost
                for p in fx["products"]:
                    try: h = hpp(fx, p, mode)
                    except ValueError: continue
                    self.assertEqual(h["unit"] * F(fx["products"][p]["yield_qty"]), h["batch"])
                    self.assertEqual(h["batch"], h["material"] + h["labor"] + h["overhead"])
            # 6. doubling resource costs doubles activity cost, material unchanged
            fx2 = dict(fx, resource_costs=[dict(r, amount=str(F(r["amount"]) * 2)) for r in fx["resource_costs"]])
            for p in fx["products"]:
                try: a, b = hpp(fx, p), hpp(fx2, p)
                except ValueError: continue
                self.assertEqual(b["material"], a["material"])
                self.assertEqual(b["labor"] + b["overhead"], 2 * (a["labor"] + a["overhead"]))

    def test_pricing_identities(self):
        rnd = random.Random(7)
        for _ in range(5000):
            cost = F(rnd.randint(1, 10**7), rnd.choice([1, 3, 7, 100]))
            g = F(rnd.randint(0, 9900), 100)
            raw = price_suggest(cost, "margin", g)["raw"]
            self.assertEqual((raw - cost) / raw, g / 100)                       # margin definition
            self.assertEqual(raw, price_suggest(cost, "markup", g / (100 - g) * 100)["raw"])  # equivalence
            for step in (1, 100, 500, 1000):
                s = price_suggest(cost, "margin", g, step)["suggested"]
                self.assertEqual(s % step, 0)
                self.assertGreaterEqual(s, raw - F(1, 10**6) * step)          # never below raw (beyond 1e-6 guard)
                self.assertLess(s - raw, step + 1)

if __name__ == "__main__":
    unittest.main(verbosity=2)
