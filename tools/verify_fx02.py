"""Three-tier FX-02 validation & reconciliation verification tool (US-504, D-21).

Strictly separates three non-mixable verification tiers:
  Tier 1 (Machine):  Python exact oracle vs PostgreSQL (<= Rp0.000001; exact identities:
                     resource_total = allocated_total + unallocated_total,
                     allocated_total = absorbed_total + unused_total).
  Tier 2 (Template): Independent Excel formula template vs oracle (<= Rp1 per menu).
  Tier 3 (Business): Field/backtest reference (ASUMSI <= 5% pending Q-21) and oral
                     estimates (explanatory variance table only — NEVER machine proof).

Usage:
  # Tool self-test using illustrative FX-01 data (NOT real FX-02 field validation):
  python3 tools/verify_fx02.py --self-test-fx01 [--sql-out /tmp/selftest.sql]

  # Real FX-02 fixture JSON (or filled developer template .xlsx):
  python3 tools/verify_fx02.py path/to/fx02.json [--tier2-json excel_hpp.json]
                               [--business-ref field_ref.json] [--sql-out verify_fx02.sql]
"""
import argparse
from decimal import Decimal, getcontext
from fractions import Fraction as F
import json
import pathlib
import sys
import uuid

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from abc_reference import activity_rates, fr, hpp
from fixtures import FX01

getcontext().prec = 50

TIER1_MACHINE_TOLERANCE = F(1, 1_000_000)  # <= Rp0.000001
TIER2_EXCEL_TOLERANCE = F(1, 1)            # <= Rp1
DEFAULT_TIER3_BUSINESS_TOLERANCE_PCT = F(5, 1)  # 5% ASUMSI (pending Q-21)

FX01_UNITS = {
    "Kopi": "g",
    "Gula aren": "g",
    "Es batu": "g",
    "Susu": "ml",
    "Air mineral": "ml",
    "Sirup karamel": "ml",
}


def dec(value, places=12):
    x = fr(value)
    q = (Decimal(x.numerator) / Decimal(x.denominator)).quantize(Decimal(1).scaleb(-places))
    return f"{q:f}"


def evaluate_reconciliation_with_unallocated(fx, mode=None):
    """Exact reconciliation supporting BOTH fully allocated and partially allocated fixtures.

    Unlike abc_reference.reconciliation() (which requires 100% allocation on every resource cost
    for frozen FX-01), Tier 1 universal identities MUST hold even when some resource costs are
    still unallocated:
      1. resource_total  == allocated_total + unallocated_total
      2. allocated_total == absorbed_total  + unused_total
    """
    mode = mode or fx.get("capacity_mode", "capacity")
    pools = {a: F(0) for a in fx["activities"]}
    resource_total = F(0)
    allocated_total = F(0)
    unallocated_total = F(0)

    for rc in fx["resource_costs"]:
        amt = fr(rc["amount"])
        resource_total += amt
        shares = [al for al in fx["allocations"] if al["resource"] == rc["name"]]
        if not shares:
            unallocated_total += amt
            continue
        total_pct = sum(fr(s["share_pct"]) for s in shares)
        if total_pct != 100:
            raise ValueError(f"allocation of '{rc['name']}' must total 100% or be empty (got {total_pct}%)")
        allocated_total += amt
        for s in shares:
            pools[s["activity"]] += amt * fr(s["share_pct"]) / 100

    consumed = {a: F(0) for a in fx["activities"]}
    for v in fx.get("volumes", []):
        y = fr(fx["products"][v["product"]]["yield_qty"])
        for u in fx["usage"]:
            if u["product"] == v["product"]:
                consumed[u["activity"]] += fr(v["units"]) / y * fr(u["driver_qty_per_batch"])

    absorbed_total = F(0)
    unused_total = F(0)
    rates_out = {}
    for a, meta in fx["activities"].items():
        cap = fr(fx["capacity"][a]) if a in fx.get("capacity", {}) else None
        if mode == "absorb_all":
            rate = pools[a] / consumed[a] if consumed[a] > 0 else None
        else:
            rate = pools[a] / cap if cap and cap > 0 else None
        absorbed = rate * consumed[a] if rate is not None else F(0)
        unused = pools[a] - absorbed
        absorbed_total += absorbed
        unused_total += unused
        rates_out[a] = dict(
            cost_class=meta["cost_class"],
            pool=pools[a],
            capacity=cap,
            consumed=consumed[a],
            rate=rate,
            absorbed=absorbed,
            unused=unused,
        )

    id1_diff = resource_total - (allocated_total + unallocated_total)
    id2_diff = allocated_total - (absorbed_total + unused_total)
    return dict(
        mode=mode,
        resource_total=resource_total,
        allocated_total=allocated_total,
        unallocated_total=unallocated_total,
        absorbed_total=absorbed_total,
        unused_total=unused_total,
        resource_identity_exact=(id1_diff == 0),
        pool_identity_exact=(id2_diff == 0),
        rates=rates_out,
    )


def evaluate_tier1_oracle(fx, modes=("capacity", "absorb_all")):
    """Computes Tier 1 exact oracle outputs and verifies both universal reconciliation identities."""
    report = {}
    for mode in modes:
        rc = evaluate_reconciliation_with_unallocated(fx, mode)
        if not rc["resource_identity_exact"]:
            raise AssertionError("Tier 1 identity 1 failed: resource_total != allocated_total + unallocated_total")
        if not rc["pool_identity_exact"]:
            raise AssertionError("Tier 1 identity 2 failed: allocated_total != absorbed_total + unused_total")

        products_out = {}
        if rc["unallocated_total"] == 0:
            # Verify consistency with frozen abc_reference.hpp()
            for prod_name in fx["products"]:
                try:
                    h = hpp(fx, prod_name, mode)
                    products_out[prod_name] = {k: dec(v) for k, v in h.items()}
                except ValueError as err:
                    products_out[prod_name] = {"error": str(err)}
        report[mode] = dict(
            reconciliation={
                "resource_total": dec(rc["resource_total"]),
                "allocated_total": dec(rc["allocated_total"]),
                "unallocated_total": dec(rc["unallocated_total"]),
                "absorbed_total": dec(rc["absorbed_total"]),
                "unused_total": dec(rc["unused_total"]),
                "resource_identity_exact": rc["resource_identity_exact"],
                "pool_identity_exact": rc["pool_identity_exact"],
            },
            products=products_out,
        )
    return report


def evaluate_tier2_excel(oracle_products, excel_hpp_map, tolerance=TIER2_EXCEL_TOLERANCE):
    """Compares independent Excel template evaluated HPP values against oracle (Tier 2: <= Rp1)."""
    rows = []
    all_passed = True
    for name, expected_str in excel_hpp_map.items():
        if name not in oracle_products or "unit" not in oracle_products[name]:
            rows.append(dict(product=name, status="MISSING_IN_ORACLE", passed=False))
            all_passed = False
            continue
        oracle_val = fr(oracle_products[name]["unit"])
        excel_val = fr(expected_str)
        diff = abs(oracle_val - excel_val)
        passed = diff <= tolerance
        if not passed:
            all_passed = False
        rows.append(dict(
            product=name,
            oracle_unit=dec(oracle_val, 6),
            excel_unit=dec(excel_val, 6),
            abs_diff=dec(diff, 6),
            tolerance=dec(tolerance, 2),
            passed=passed,
        ))
    return dict(passed=all_passed, tolerance_rp=str(tolerance), rows=rows)


def evaluate_tier3_business(oracle_products, business_ref, tolerance_pct=DEFAULT_TIER3_BUSINESS_TOLERANCE_PCT):
    """Evaluates business/field references strictly separated from machine correctness (Tier 3).

    - agreed_references: hand calculations / cash backtests (compared against ASUMSI % tolerance).
    - oral_estimates: rough employee estimates (explanatory variance table ONLY, never pass/fail).
    """
    agreed_rows = []
    for name, ref_val in (business_ref.get("agreed_references") or {}).items():
        if name not in oracle_products or "unit" not in oracle_products[name]:
            continue
        app_val = fr(oracle_products[name]["unit"])
        target_val = fr(ref_val)
        diff = app_val - target_val
        pct_diff = (abs(diff) / target_val * 100) if target_val > 0 else F(0)
        agreed_rows.append(dict(
            product=name,
            app_hpp=dec(app_val, 2),
            agreed_ref=dec(target_val, 2),
            diff_rp=dec(diff, 2),
            diff_pct=dec(pct_diff, 2),
            within_assumption_tolerance=(pct_diff <= tolerance_pct),
        ))

    oral_rows = []
    for entry in (business_ref.get("oral_estimates") or []):
        name = entry["product"]
        if name not in oracle_products or "unit" not in oracle_products[name]:
            continue
        app_val = fr(oracle_products[name]["unit"])
        oral_val = fr(entry["estimate"])
        diff = app_val - oral_val
        oral_rows.append(dict(
            product=name,
            app_hpp=dec(app_val, 2),
            oral_estimate=dec(oral_val, 2),
            diff_rp=dec(diff, 2),
            explanation=entry.get("note", "Perkiraan lisan — bukan uji ketepatan mesin"),
        ))

    return dict(
        tolerance_status="ASUMSI (menunggu konfirmasi Q-21)",
        tolerance_pct=str(tolerance_pct),
        note="Tingkat 3 mengukur kualitas/kelengkapan data lapangan, BUKAN bukti benar/salah rumus mesin.",
        agreed_references=agreed_rows,
        oral_estimates=oral_rows,
    )


def generate_tier1_sql(fx, label, modes=("capacity", "absorb_all"), period="2026-11-01"):
    """Generates a rollback-safe SQL script verifying Tier 1 directly inside PostgreSQL."""
    ns = uuid.uuid5(uuid.NAMESPACE_DNS, f"allamanda.verify.{label}")
    u = lambda kind, name: str(uuid.uuid5(ns, f"{kind}:{name}"))
    q = lambda s: "'" + str(s).replace("'", "''") + "'"
    ws = u("ws", label)
    units = fx.get("units") or FX01_UNITS

    lines = [
        f"-- AUTO-GENERATED by tools/verify_fx02.py ({label}) — rollback-safe Tier 1 verification.",
        "begin;",
        f"insert into public.workspaces (id, name, rounding_step, capacity_mode) "
        f"values ('{ws}', {q('Verify ' + label)}, {int(fx.get('rounding_step', 1))}, 'capacity');",
    ]
    for name, ing in fx["ingredients"].items():
        unit = units.get(name, "g")
        lines.append(
            "insert into public.ingredients "
            "(id, workspace_id, name, base_unit, purchase_price, purchase_qty_base, waste_pct) values "
            f"('{u('ing', name)}', '{ws}', {q(name)}, {q(unit)}, {ing['price']}, "
            f"{ing['pack_qty_base']}, {ing.get('waste_pct', '0')});"
        )
    for name, prod in fx["products"].items():
        lines.append(
            f"insert into public.products (id, workspace_id, name, yield_qty) values "
            f"('{u('prod', name)}', '{ws}', {q(name)}, {prod['yield_qty']});"
        )
    for r in fx["recipe"]:
        lines.append(
            f"insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values "
            f"('{ws}', '{u('prod', r['product'])}', '{u('ing', r['ingredient'])}', {r['qty_base']});"
        )
    for name, act in fx["activities"].items():
        lines.append(
            f"insert into public.activities (id, workspace_id, name, cost_class, driver_name) values "
            f"('{u('act', name)}', '{ws}', {q(name)}, {q(act['cost_class'])}, {q(act['driver'])});"
        )
    for rc in fx["resource_costs"]:
        lines.append(
            f"insert into public.resource_costs (id, workspace_id, period, name, amount) values "
            f"('{u('res', rc['name'])}', '{ws}', '{period}', {q(rc['name'])}, {rc['amount']});"
        )
    for al in fx["allocations"]:
        lines.append(
            f"insert into public.resource_allocations (workspace_id, resource_cost_id, activity_id, share_pct) values "
            f"('{ws}', '{u('res', al['resource'])}', '{u('act', al['activity'])}', {al['share_pct']});"
        )
    for name, cap in fx.get("capacity", {}).items():
        lines.append(
            f"insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty) values "
            f"('{ws}', '{u('act', name)}', '{period}', {cap});"
        )
    for us in fx["usage"]:
        lines.append(
            f"insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch) values "
            f"('{ws}', '{u('prod', us['product'])}', '{u('act', us['activity'])}', {us['driver_qty_per_batch']});"
        )
    for vol in fx.get("volumes", []):
        lines.append(
            f"insert into public.production_volumes (workspace_id, product_id, period, units_produced) values "
            f"('{ws}', '{u('prod', vol['product'])}', '{period}', {vol['units']});"
        )

    lines += [
        "set constraints all immediate;",
        "create function pg_temp.chk_t1(lbl text, actual numeric, expected numeric) returns void language plpgsql as $f$",
        "begin",
        "  if actual is null or abs(actual - expected) > 0.000001 then",
        "    raise exception 'TIER-1 MISMATCH [%]: actual=% expected=%', lbl, actual, expected;",
        "  end if;",
        "end $f$;",
    ]

    tier1 = evaluate_tier1_oracle(fx, modes=modes)
    for mode in modes:
        rc = tier1[mode]["reconciliation"]
        lines.append(f"update public.workspaces set capacity_mode = '{mode}' where id = '{ws}';")
        lines.append("do $t$ declare v jsonb; begin")
        lines.append(f"  v := public.period_reconciliation('{ws}', '{period}');")
        # Universal Identity 1: resource_total = allocated_total + unallocated_total
        lines.append(
            f"  perform pg_temp.chk_t1('{mode} identity1 resource=alloc+unalloc', "
            "(v->>'resource_total')::numeric, "
            "(v->>'allocated_total')::numeric + (v->>'unallocated_total')::numeric);"
        )
        # Universal Identity 2: allocated_total = absorbed_total + unused_total
        lines.append(
            f"  perform pg_temp.chk_t1('{mode} identity2 alloc=absorbed+unused', "
            "(v->>'allocated_total')::numeric, "
            "(v->>'absorbed_total')::numeric + (v->>'unused_total')::numeric);"
        )
        for field in ("resource_total", "allocated_total", "unallocated_total", "absorbed_total", "unused_total"):
            lines.append(f"  perform pg_temp.chk_t1('{mode} recon {field}', (v->>'{field}')::numeric, {rc[field]});")
        for prod_name, p_res in tier1[mode]["products"].items():
            if "unit" not in p_res:
                continue
            lines.append(f"  v := public.hpp_calculate('{u('prod', prod_name)}', '{period}');")
            for k, sql_k in [
                ("material", "material_cost"),
                ("labor", "labor_cost"),
                ("overhead", "overhead_cost"),
                ("batch", "batch_cost"),
                ("unit", "unit_cost"),
            ]:
                lines.append(
                    f"  perform pg_temp.chk_t1('{mode} {prod_name} {k}', (v->>'{sql_k}')::numeric, {p_res[k]});"
                )
        lines.append("end $t$;")

    lines += [
        f"select 'ALL TIER-1 ENGINE CHECKS PASSED ({label})' as result;",
        "rollback;",
    ]
    return "\n".join(lines) + "\n"


def load_fixture_input(path):
    p = pathlib.Path(path)
    if p.suffix.lower() == ".json":
        return json.loads(p.read_text(encoding="utf-8"))
    if p.suffix.lower() == ".xlsx":
        try:
            import import_template
        except ImportError as exc:
            raise SystemExit(
                "Reading .xlsx requires openpyxl (`pip install openpyxl`) or pass a .json fixture."
            ) from exc
        return import_template.load(str(p))
    raise SystemExit(f"Unsupported fixture format: {p.suffix} (use .json or .xlsx)")


def main():
    parser = argparse.ArgumentParser(description="Allamanda HPP Three-Tier FX-02 Verifier (D-21)")
    parser.add_argument("fixture", nargs="?", help="Path to FX-02 fixture (.json or .xlsx)")
    parser.add_argument(
        "--self-test-fx01",
        action="store_true",
        help="Run tool self-test against illustrative FX-01 data (NOT real FX-02 field data)",
    )
    parser.add_argument("--tier2-json", help="Optional JSON map {product: excel_hpp_unit} for Tier 2 check (<= Rp1)")
    parser.add_argument("--business-ref", help="Optional JSON for Tier 3 agreed_references & oral_estimates")
    parser.add_argument("--sql-out", help="Write rollback-safe Tier 1 PostgreSQL verification script to path")
    parser.add_argument("--json-out", help="Write structured three-tier JSON report to path")
    args = parser.parse_args()

    if args.self_test_fx01:
        fx = dict(FX01, units=FX01_UNITS)
        label = "TOOL-SELFTEST-FX01-NOT-REAL-FX02"
        banner = "[SELF-TEST ALAT PADA DATA CONTOH FX-01 — BUKAN VALIDASI DATA NYATA FX-02]"
    elif args.fixture:
        fx = load_fixture_input(args.fixture)
        label = pathlib.Path(args.fixture).stem
        banner = f"[VALIDASI FIXTURE: {label}]"
    else:
        parser.error("Provide either a fixture path (.json/.xlsx) or --self-test-fx01.")

    modes = ("capacity", "absorb_all")
    tier1 = evaluate_tier1_oracle(fx, modes=modes)
    primary_mode = fx.get("capacity_mode", "capacity")

    report = dict(
        banner=banner,
        is_tool_selftest=bool(args.self_test_fx01),
        tier1_machine=dict(
            tolerance_rp="0.000001",
            identities=[
                "resource_total = allocated_total + unallocated_total",
                "allocated_total = absorbed_total + unused_total",
            ],
            results=tier1,
        ),
    )

    if args.tier2_json:
        excel_map = json.loads(pathlib.Path(args.tier2_json).read_text(encoding="utf-8"))
        report["tier2_excel_template"] = evaluate_tier2_excel(
            tier1[primary_mode]["products"], excel_map
        )

    if args.business_ref:
        bref = json.loads(pathlib.Path(args.business_ref).read_text(encoding="utf-8"))
        report["tier3_business_field"] = evaluate_tier3_business(
            tier1[primary_mode]["products"], bref
        )

    if args.sql_out:
        sql_text = generate_tier1_sql(fx, label=label, modes=modes)
        pathlib.Path(args.sql_out).write_text(sql_text, encoding="utf-8")

    if args.json_out:
        pathlib.Path(args.json_out).write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    print(banner)
    for m in modes:
        rc = tier1[m]["reconciliation"]
        print(
            f"  Tier 1 [{m}]: resource={rc['resource_total']} "
            f"allocated={rc['allocated_total']} unallocated={rc['unallocated_total']} "
            f"absorbed={rc['absorbed_total']} unused={rc['unused_total']} "
            f"(id1={rc['resource_identity_exact']}, id2={rc['pool_identity_exact']})"
        )
    if "tier2_excel_template" in report:
        t2 = report["tier2_excel_template"]
        print(f"  Tier 2 [Excel <= Rp{t2['tolerance_rp']}]: passed={t2['passed']}")
        if not t2["passed"]:
            sys.exit(2)
    if "tier3_business_field" in report:
        t3 = report["tier3_business_field"]
        print(
            f"  Tier 3 [{t3['tolerance_status']}]: "
            f"{len(t3['agreed_references'])} agreed refs, {len(t3['oral_estimates'])} oral estimates "
            "(BUKAN uji ketepatan mesin)"
        )


if __name__ == "__main__":
    main()
