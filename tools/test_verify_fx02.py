"""Unit tests for tools/verify_fx02.py (three-tier tolerance separation & universal identities)."""
from fractions import Fraction as F
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from fixtures import FX01
import verify_fx02 as v


class VerifyFx02Tests(unittest.TestCase):
    def test_tier1_universal_identities_hold_on_full_allocation_fx01(self):
        fx = dict(FX01, units=v.FX01_UNITS)
        res = v.evaluate_tier1_oracle(fx)

        cap = res["capacity"]["reconciliation"]
        self.assertTrue(cap["resource_identity_exact"])
        self.assertTrue(cap["pool_identity_exact"])
        self.assertEqual(cap["resource_total"], "10000000.000000000000")
        self.assertEqual(cap["allocated_total"], "10000000.000000000000")
        self.assertEqual(cap["unallocated_total"], "0.000000000000")
        self.assertEqual(cap["absorbed_total"], "8800000.000000000000")
        self.assertEqual(cap["unused_total"], "1200000.000000000000")
        self.assertEqual(res["capacity"]["products"]["Es Kopi Gula Aren"]["unit"], "12405.000000000000")

    def test_tier1_universal_identities_hold_with_unallocated_resource_cost(self):
        # Partial allocation: add an unallocated Rp1.500.000 cost.
        # resource_total (11.5M) != allocated_total (10M), yet BOTH universal identities hold:
        #   resource_total  = allocated_total + unallocated_total  (11.5M = 10M + 1.5M)
        #   allocated_total = absorbed_total  + unused_total       (10M   = 8.8M + 1.2M)
        fx_partial = dict(
            FX01,
            units=v.FX01_UNITS,
            resource_costs=list(FX01["resource_costs"]) + [{"name": "Internet", "amount": "1500000"}],
        )
        rc = v.evaluate_reconciliation_with_unallocated(fx_partial, mode="capacity")

        self.assertNotEqual(rc["resource_total"], rc["allocated_total"])
        self.assertEqual(rc["resource_total"], F(11_500_000))
        self.assertEqual(rc["allocated_total"], F(10_000_000))
        self.assertEqual(rc["unallocated_total"], F(1_500_000))
        self.assertEqual(rc["absorbed_total"], F(8_800_000))
        self.assertEqual(rc["unused_total"], F(1_200_000))
        self.assertTrue(rc["resource_identity_exact"])
        self.assertTrue(rc["pool_identity_exact"])

    def test_tier2_excel_tolerance_is_strictly_1_rupiah(self):
        oracle = {"Es Kopi Gula Aren": {"unit": "12405.000000000000"}}

        ok = v.evaluate_tier2_excel(oracle, {"Es Kopi Gula Aren": "12405.99"})
        self.assertTrue(ok["passed"])

        fail = v.evaluate_tier2_excel(oracle, {"Es Kopi Gula Aren": "12406.01"})
        self.assertFalse(fail["passed"])

    def test_tier3_oral_estimate_is_explanatory_only_and_never_mixes_with_machine_tier(self):
        oracle = {
            "Es Kopi Gula Aren": {"unit": "12405.000000000000"},
            "Americano": {"unit": "6940.000000000000"},
        }
        t3 = v.evaluate_tier3_business(
            oracle,
            {
                "agreed_references": {"Americano": "7000"},
                "oral_estimates": [
                    {
                        "product": "Es Kopi Gula Aren",
                        "estimate": "20000",
                        "note": "Angka perkiraan lisan karyawan di PRD — bukan uji mesin",
                    }
                ],
            },
        )

        self.assertIn("ASUMSI", t3["tolerance_status"])
        self.assertTrue(t3["agreed_references"][0]["within_assumption_tolerance"])
        self.assertEqual(len(t3["oral_estimates"]), 1)
        self.assertEqual(t3["oral_estimates"][0]["diff_rp"], "-7595.00")

    def test_generate_tier1_sql_contains_both_universal_identities_and_rollback(self):
        fx = dict(FX01, units=v.FX01_UNITS)
        sql = v.generate_tier1_sql(fx, label="UNIT-TEST")
        self.assertIn("identity1 resource=alloc+unalloc", sql)
        self.assertIn("identity2 alloc=absorbed+unused", sql)
        self.assertIn("0.000001", sql)
        self.assertIn("rollback;", sql)


if __name__ == "__main__":
    unittest.main(verbosity=2)
