"""Reads a FILLED Allamanda_HPP template (.xlsx) into a fixture dict for the exact oracle.
   python3 tools/import_template.py file.xlsx [--json out.json]
Used to create FX-02 from the client's own data (no client Excel needed):
  filled template -> fixture -> oracle result -> compare with the app / database."""
import sys, json, pathlib
from fractions import Fraction as F
from openpyxl import load_workbook
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from abc_reference import hpp, reconciliation

def rows(ws, a, b, ncols):
    for r in range(a, b + 1):
        vals = [ws.cell(row=r, column=c).value for c in range(1, ncols + 1)]
        if vals[0] not in (None, ""):
            yield vals

def s(x):  # exact decimal string from an Excel number (avoid binary float artefacts)
    return str(F(str(x))) if not isinstance(x, str) else x

def load(path):
    wb = load_workbook(path, data_only=False)           # inputs only; formulas are ignored
    mode = wb["Pengaturan"]["B6"].value or "capacity"
    fx = dict(capacity_mode=mode, ingredients={}, products={}, recipe=[], activities={}, resource_costs=[],
              allocations=[], capacity={}, usage=[], volumes=[], units={}, rounding_step=int(wb["Pengaturan"]["B7"].value or 1))
    for n, unit, price, pack, waste, *_ in rows(wb["Bahan"], 5, 44, 7):
        fx["ingredients"][n] = dict(price=s(price), pack_qty_base=s(pack), waste_pct=s(waste or 0)); fx["units"][n] = unit
    for n, y, method, pct, vol in rows(wb["Menu"], 5, 44, 5):
        fx["products"][n] = dict(yield_qty=s(y), method=method, percent=s(pct or 0)); fx["volumes"].append(dict(product=n, units=s(vol or 0)))
    for m, i, q, *_ in rows(wb["Resep"], 5, 204, 3):
        fx["recipe"].append(dict(product=m, ingredient=i, qty_base=s(q)))
    for n, cls, drv, cap, *_ in rows(wb["Aktivitas"], 5, 16, 4):
        fx["activities"][n] = dict(cost_class=cls, driver=drv)
        if cap not in (None, ""): fx["capacity"][n] = s(cap)
    for n, amt, *_ in rows(wb["SumberDaya"], 5, 24, 2):
        fx["resource_costs"].append(dict(name=n, amount=s(amt)))
    for r, a, pct, *_ in rows(wb["Alokasi"], 5, 84, 3):
        fx["allocations"].append(dict(resource=r, activity=a, share_pct=s(pct)))
    for m, a, q, *_ in rows(wb["Pemakaian"], 5, 124, 3):
        fx["usage"].append(dict(product=m, activity=a, driver_qty_per_batch=s(q)))
    return fx

if __name__ == "__main__":
    fx = load(sys.argv[1])
    print(f"mode={fx['capacity_mode']}  menu={len(fx['products'])}  bahan={len(fx['ingredients'])}  aktivitas={len(fx['activities'])}")
    for p in fx["products"]:
        try:
            h = hpp(fx, p); print(f"  {p:28s} HPP/unit = {float(h['unit']):,.4f}")
        except (ValueError, KeyError) as e:
            print(f"  {p:28s} DITOLAK: {e}")
    try:
        rc = reconciliation(fx); print("  rekonsiliasi:", {k: float(v) for k, v in rc.items()})
    except ValueError as e:
        print("  rekonsiliasi DITOLAK:", e)
    if "--json" in sys.argv:
        pathlib.Path(sys.argv[sys.argv.index("--json") + 1]).write_text(json.dumps(fx, indent=2, ensure_ascii=False))
