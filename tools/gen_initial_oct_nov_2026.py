"""Generates supabase/migrations/0011_finalize_phase7_expenses_and_products.sql.

Additive FASE 7 finalization migration (leaves migrations 0001-0010 untouched):
1. Drops the retired `copy_expenses_to_period(uuid, date, jsonb)` RPC without
   modifying or deleting any historical rows.
2. Adds `ensure_default_product_activity_usage(p_workspace, p_product)` so newly
   added coffee, non-coffee, and food menus (e.g. Cireng, Red Velvet, Cappuccino)
   immediately receive sensible estimated operational usage behind the scenes
   without forcing owners to configure ABC manually.
3. Replaces `ensure_initial_oct_nov_2026_seed(p_workspace)` with a streamlined,
   presentation-ready primary-workspace dataset (`oct_nov_2026_v2`, `is_demo = false`,
   `source_type = 'seed_simulation'`):
   - Retains ALL 15 preset expense categories (plus 9 default 100% Stage-1 splits).
   - Focuses simulated operational expenses strictly on the 6 prioritized categories:
     Gas, Listrik, Sewa, Gaji, Air, and occasional Biaya Tak Terduga
     (1 transaction in Oct 2026, 2 transactions in Nov 2026).
   - Keeps raw material pricing strictly inside `ingredients` +
     `ingredient_price_history` + `recipe_items` (no mixed invoice clutter).
   - Covers 10 realistic coffee shop menus spanning Kopi (4), Non-Kopi (3), and
     Makanan (3, incl. Cireng Bumbu Rujak, Kentang Goreng, Butter Croissant).
   - Freezes 21 authoritative immutable snapshots via `public.save_calculation()`.
   - Verifies all exact totals, ABC pool allocations, and capacities using
     exact Python `Fraction` arithmetic before emitting SQL.
"""

from fractions import Fraction
import math
import pathlib

TAG = "Data awal:"

def q(s: str) -> str:
    return "'" + str(s).replace("'", "''") + "'"


INGREDIENT_CATEGORIES = [
    "Kopi & Teh",
    "Susu & Krimer",
    "Pemanis & Sirup",
    "Air, Es & Kemasan",
    "Makanan & Dapur",
    "Pastry & Bakery",
]

# (name, category, base_unit, pack_base, qty_input, unit_input, waste_pct, oct_price, nov_price)
INGREDIENTS = [
    ("Biji Kopi Espresso Blend", "Kopi & Teh", "g", 1000, 1, "kg", "0.02", 280000, 300000),
    ("Susu Fresh Milk Full Cream", "Susu & Krimer", "ml", 1000, 1, "L", "0.03", 22000, 23500),
    ("Gula Aren Cair Organik", "Pemanis & Sirup", "ml", 1000, 1, "L", "0.01", 48000, 48000),
    ("Bubuk Matcha Ceremonial", "Kopi & Teh", "g", 500, 500, "g", "0.02", 225000, 240000),
    ("Bubuk Cokelat Dark", "Kopi & Teh", "g", 1000, 1, "kg", "0.02", 135000, 135000),
    ("Teh Hitam Seduh (Loose Leaf)", "Kopi & Teh", "g", 500, 500, "g", "0.02", 55000, 55000),
    ("Konsentrat Lemon & Gula Cair", "Pemanis & Sirup", "ml", 1000, 1, "L", "0.01", 42000, 44000),
    ("Air Mineral Galon", "Air, Es & Kemasan", "ml", 19000, 19, "L", "0", 19000, 19000),
    ("Es Batu Kristal", "Air, Es & Kemasan", "g", 10000, 10, "kg", "0.10", 18000, 18000),
    ("Cup + Tutup PET 14 oz", "Air, Es & Kemasan", "pcs", 50, 50, "pcs", "0.02", 45000, 47500),
    ("Sedotan & Sleeve Cup", "Air, Es & Kemasan", "pcs", 100, 100, "pcs", "0", 25000, 25000),
    ("Paper Tray & Kemasan Makanan", "Air, Es & Kemasan", "pcs", 50, 50, "pcs", "0.02", 35000, 36000),
    ("Adonan Cireng Siap Goreng", "Makanan & Dapur", "g", 1000, 1, "kg", "0.02", 34000, 36000),
    ("Bumbu Rujak & Saus Sambal", "Makanan & Dapur", "ml", 1000, 1, "L", "0.02", 46000, 46000),
    ("Kentang Shoestring (Frozen)", "Makanan & Dapur", "g", 1000, 1, "kg", "0.03", 38000, 40000),
    ("Minyak Goreng Kemasan", "Makanan & Dapur", "ml", 2000, 2, "L", "0.05", 36000, 38000),
    ("Butter Croissant (Frozen)", "Pastry & Bakery", "pcs", 10, 10, "pcs", "0.05", 95000, 98000),
]

# (name, category, yield_qty, yield_label, description)
PRODUCTS = [
    ("Es Kopi Gula Aren", "Kopi", 1, "gelas", "Signature espresso 18g, susu fresh milk, dan gula aren organik."),
    ("Cafe Latte", "Kopi", 1, "gelas", "Espresso 18g dengan susu fresh milk creamy 180 ml."),
    ("Iced Americano", "Kopi", 1, "gelas", "Espresso 18g, air mineral dingin, dan es batu kristal."),
    ("Cappuccino", "Kopi", 1, "gelas", "Espresso 18g dengan foam susu fresh milk seimbang 150 ml."),
    ("Iced Matcha Latte", "Non-Kopi", 1, "gelas", "Matcha ceremonial 8g, fresh milk, dan sentuhan gula aren."),
    ("Iced Dark Chocolate", "Non-Kopi", 1, "gelas", "Dark chocolate 22g dengan susu fresh milk dan es kristal."),
    ("Lemon Tea", "Non-Kopi", 1, "gelas", "Seduhan teh hitam segar dengan konsentrat lemon dan es."),
    ("Cireng Bumbu Rujak", "Makanan", 1, "porsi", "1 porsi cireng renyah (150g) digoreng hangat dengan bumbu rujak."),
    ("Kentang Goreng", "Makanan", 1, "porsi", "1 porsi kentang shoestring (150g) dengan saus sambal."),
    ("Butter Croissant", "Makanan", 1, "pcs", "Croissant mentega dipanggang ulang menggunakan oven pantry."),
]

RECIPES = [
    ("Es Kopi Gula Aren", [("Biji Kopi Espresso Blend", 18), ("Susu Fresh Milk Full Cream", 120), ("Gula Aren Cair Organik", 25), ("Es Batu Kristal", 110), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Cafe Latte", [("Biji Kopi Espresso Blend", 18), ("Susu Fresh Milk Full Cream", 180), ("Es Batu Kristal", 90), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Iced Americano", [("Biji Kopi Espresso Blend", 18), ("Air Mineral Galon", 180), ("Es Batu Kristal", 120), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Cappuccino", [("Biji Kopi Espresso Blend", 18), ("Susu Fresh Milk Full Cream", 150), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Iced Matcha Latte", [("Bubuk Matcha Ceremonial", 8), ("Susu Fresh Milk Full Cream", 170), ("Gula Aren Cair Organik", 15), ("Es Batu Kristal", 100), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Iced Dark Chocolate", [("Bubuk Cokelat Dark", 22), ("Susu Fresh Milk Full Cream", 160), ("Gula Aren Cair Organik", 15), ("Es Batu Kristal", 100), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Lemon Tea", [("Teh Hitam Seduh (Loose Leaf)", 5), ("Konsentrat Lemon & Gula Cair", 35), ("Air Mineral Galon", 180), ("Es Batu Kristal", 110), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Cireng Bumbu Rujak", [("Adonan Cireng Siap Goreng", 150), ("Minyak Goreng Kemasan", 30), ("Bumbu Rujak & Saus Sambal", 35), ("Paper Tray & Kemasan Makanan", 1)]),
    ("Kentang Goreng", [("Kentang Shoestring (Frozen)", 150), ("Minyak Goreng Kemasan", 35), ("Bumbu Rujak & Saus Sambal", 25), ("Paper Tray & Kemasan Makanan", 1)]),
    ("Butter Croissant", [("Butter Croissant (Frozen)", 1), ("Paper Tray & Kemasan Makanan", 1)]),
]

# (name, cost_class, driver_name, monthly_capacity)
ACTIVITIES = [
    ("Persiapan Bahan & Dapur", "labor", "menit kerja", 12000),
    ("Peracikan Minuman & Bar", "labor", "menit barista", 14000),
    ("Operasi Mesin Espresso", "overhead", "shot espresso", 4000),
    ("Pemanasan Oven & Pantry", "overhead", "menit oven", 7500),
    ("Sanitasi & Cuci Bar", "overhead", "siklus cuci", 7000),
    ("Pengemasan & Serah Terima", "overhead", "unit kemasan", 7000),
]

CATEGORY_DEFAULT_ALLOCATIONS = {
    "Gaji & Upah Barista": [("Persiapan Bahan & Dapur", 30), ("Peracikan Minuman & Bar", 60), ("Sanitasi & Cuci Bar", 10)],
    "Listrik (PLN)": [("Operasi Mesin Espresso", 50), ("Pemanasan Oven & Pantry", 20), ("Sanitasi & Cuci Bar", 15), ("Pengemasan & Serah Terima", 15)],
    "Air (PDAM & Sanitasi)": [("Sanitasi & Cuci Bar", 80), ("Persiapan Bahan & Dapur", 20)],
    "Gas (LPG Dapur/Oven)": [("Pemanasan Oven & Pantry", 100)],
    "Sewa Area Produksi": [("Persiapan Bahan & Dapur", 25), ("Peracikan Minuman & Bar", 35), ("Operasi Mesin Espresso", 15), ("Pemanasan Oven & Pantry", 15), ("Pengemasan & Serah Terima", 10)],
    "Kebersihan & Sanitasi": [("Sanitasi & Cuci Bar", 100)],
    "Perawatan Mesin Rutin": [("Operasi Mesin Espresso", 100)],
    "Perlengkapan Operasional Non-Resep": [("Pengemasan & Serah Terima", 100)],
    "Penyusutan Peralatan": [("Operasi Mesin Espresso", 75), ("Pemanasan Oven & Pantry", 25)],
}

USAGE = {
    "Es Kopi Gula Aren": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "2.5"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Cafe Latte": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "3"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Iced Americano": [("Persiapan Bahan & Dapur", "1"), ("Peracikan Minuman & Bar", "1.5"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Cappuccino": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "3"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Iced Matcha Latte": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "2.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Iced Dark Chocolate": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "2.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Lemon Tea": [("Persiapan Bahan & Dapur", "1"), ("Peracikan Minuman & Bar", "1.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Cireng Bumbu Rujak": [("Persiapan Bahan & Dapur", "2"), ("Peracikan Minuman & Bar", "0.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "5"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Kentang Goreng": [("Persiapan Bahan & Dapur", "2"), ("Peracikan Minuman & Bar", "0.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "5"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Butter Croissant": [("Persiapan Bahan & Dapur", "1"), ("Peracikan Minuman & Bar", "0.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "4"), ("Sanitasi & Cuci Bar", "0.5"), ("Pengemasan & Serah Terima", "1")],
}

VOLUMES_OCT = {
    "Es Kopi Gula Aren": 1250,
    "Cafe Latte": 620,
    "Iced Americano": 710,
    "Cappuccino": 390,
    "Iced Matcha Latte": 460,
    "Iced Dark Chocolate": 380,
    "Lemon Tea": 410,
    "Cireng Bumbu Rujak": 420,
    "Kentang Goreng": 360,
    "Butter Croissant": 340,
}

VOLUMES_NOV = {
    "Es Kopi Gula Aren": 1340,
    "Cafe Latte": 680,
    "Iced Americano": 740,
    "Cappuccino": 420,
    "Iced Matcha Latte": 510,
    "Iced Dark Chocolate": 410,
    "Lemon Tea": 450,
    "Cireng Bumbu Rujak": 480,
    "Kentang Goreng": 400,
    "Butter Croissant": 380,
}

ALLOWED_SEED_EXPENSE_CATEGORIES = {
    "Gaji & Upah Barista",
    "Sewa Area Produksi",
    "Listrik (PLN)",
    "Air (PDAM & Sanitasi)",
    "Gas (LPG Dapur/Oven)",
    "Pengeluaran Tak Terduga & Lain-lain",
}

# Focused Oct 2026 operational expenses (9 tx = Rp18.310.000; 1 Biaya Tak Terduga = Rp350.000)
# (date, category, classification, name, amount, payment_method, notes)
EXPENSES_OCT = [
    ("2026-10-01", "Sewa Area Produksi", "abc_overhead", "Sewa Ruko Bulanan (Okt)", 6000000, "bank_transfer", "Sewa tempat usaha Allamanda Oktober 2026"),
    ("2026-10-05", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN #1 (Okt)", 1250000, "bank_transfer", "Token prabayar meteran bar & dapur"),
    ("2026-10-06", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang LPG 12 kg #1 (Okt)", 220000, "cash", "Tabung gas dapur penggorengan & oven"),
    ("2026-10-10", "Air (PDAM & Sanitasi)", "abc_overhead", "Tagihan Air PDAM (Okt)", 520000, "bank_transfer", "Tagihan air bulanan bar & cuci peralatan"),
    ("2026-10-12", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Perbaikan Pipa Wastafel Bar Bocor", 350000, "cash", "Tukang panggilan dan ganti seal PVC"),
    ("2026-10-19", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN #2 (Okt)", 1100000, "bank_transfer", "Top-up listrik paruh kedua Oktober"),
    ("2026-10-21", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang LPG 12 kg #2 (Okt)", 220000, "cash", "Isi ulang tabung kedua Oktober"),
    ("2026-10-25", "Gaji & Upah Barista", "abc_labor", "Gaji Barista & Dapur (Okt)", 8000000, "bank_transfer", "Gaji bulanan tim bar dan dapur"),
    ("2026-10-30", "Gaji & Upah Barista", "abc_labor", "Lembur Akhir Pekan (Okt)", 650000, "bank_transfer", "Tambahan jam sibuk akhir pekan Oktober"),
]

# Focused Nov 2026 operational expenses (10 tx = Rp19.315.000; 2 Biaya Tak Terduga = Rp825.000)
EXPENSES_NOV = [
    ("2026-11-01", "Sewa Area Produksi", "abc_overhead", "Sewa Ruko Bulanan (Nov)", 6000000, "bank_transfer", "Sewa tempat usaha Allamanda November 2026"),
    ("2026-11-04", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN #1 (Nov)", 1350000, "bank_transfer", "Beban mesin kopi, chiller, & dapur meningkat"),
    ("2026-11-05", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang LPG 12 kg #1 (Nov)", 240000, "cash", "Gas dapur untuk makanan & oven pastry"),
    ("2026-11-10", "Air (PDAM & Sanitasi)", "abc_overhead", "Tagihan Air PDAM (Nov)", 560000, "bank_transfer", "Pemakaian air naik mengikuti volume"),
    ("2026-11-11", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Servis Darurat Chiller Susu", 650000, "bank_transfer", "Isi freon & ganti relay kompresor"),
    ("2026-11-18", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN #2 (Nov)", 1200000, "bank_transfer", "Top-up listrik paruh kedua November"),
    ("2026-11-19", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang LPG 12 kg #2 (Nov)", 240000, "cash", "Isi ulang tabung kedua November"),
    ("2026-11-22", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Penggantian Stop Kontak Bar Rusak", 175000, "cash", "Penggantian stop kontak anti-panas"),
    ("2026-11-25", "Gaji & Upah Barista", "abc_labor", "Gaji Barista & Dapur (Nov)", 8000000, "bank_transfer", "Gaji bulanan tim bar dan dapur"),
    ("2026-11-29", "Gaji & Upah Barista", "abc_labor", "Lembur Shift Ramai (Nov)", 900000, "bank_transfer", "Tambahan jam produksi & hujan akhir pekan"),
]

PRICING_RULES = [
    ("Es Kopi Gula Aren", "margin", "50"),
    ("Cafe Latte", "margin", "50"),
    ("Iced Americano", "markup", "110"),
    ("Cappuccino", "margin", "50"),
    ("Iced Matcha Latte", "margin", "50"),
    ("Iced Dark Chocolate", "margin", "50"),
    ("Lemon Tea", "markup", "110"),
    ("Cireng Bumbu Rujak", "margin", "50"),
    ("Kentang Goreng", "margin", "50"),
    ("Butter Croissant", "markup", "85"),
]


def _price_suggest(unit_cost: Fraction, method: str, pct: str, step: int = 500) -> int:
    p = Fraction(pct)
    if method == "markup":
        raw = unit_cost * (1 + p / 100)
    else:
        raw = unit_cost / (1 - p / 100)
    ratio = raw / step
    rounded = round(float(ratio), 6)
    return math.ceil(rounded) * step


def verify_dataset() -> dict:
    assert len(INGREDIENTS) == 17, len(INGREDIENTS)
    assert len(PRODUCTS) == 10, len(PRODUCTS)
    assert len(ACTIVITIES) == 6, len(ACTIVITIES)
    assert len(EXPENSES_OCT) == 9, len(EXPENSES_OCT)
    assert len(EXPENSES_NOV) == 10, len(EXPENSES_NOV)

    for cat, splits in CATEGORY_DEFAULT_ALLOCATIONS.items():
        assert sum(pct for _, pct in splits) == 100, f"Default split for {cat} != 100"

    for label, exps in [("OCT", EXPENSES_OCT), ("NOV", EXPENSES_NOV)]:
        used_cats = {row[1] for row in exps}
        assert used_cats == ALLOWED_SEED_EXPENSE_CATEGORIES, f"{label}: {used_cats}"

    oct_total = sum(x[4] for x in EXPENSES_OCT)
    oct_labor = sum(x[4] for x in EXPENSES_OCT if x[2] == "abc_labor")
    oct_ovh = sum(x[4] for x in EXPENSES_OCT if x[2] == "abc_overhead")
    oct_unexp_rows = [x for x in EXPENSES_OCT if x[2] == "unexpected_expense"]
    oct_unexp = sum(x[4] for x in oct_unexp_rows)
    assert oct_labor == 8650000, oct_labor
    assert oct_ovh == 9310000, oct_ovh
    assert oct_labor + oct_ovh == 17960000
    assert len(oct_unexp_rows) == 1 and oct_unexp == 350000
    assert oct_total == 18310000, oct_total

    nov_total = sum(x[4] for x in EXPENSES_NOV)
    nov_labor = sum(x[4] for x in EXPENSES_NOV if x[2] == "abc_labor")
    nov_ovh = sum(x[4] for x in EXPENSES_NOV if x[2] == "abc_overhead")
    nov_unexp_rows = [x for x in EXPENSES_NOV if x[2] == "unexpected_expense"]
    nov_unexp = sum(x[4] for x in nov_unexp_rows)
    assert nov_labor == 8900000, nov_labor
    assert nov_ovh == 9590000, nov_ovh
    assert nov_labor + nov_ovh == 18490000
    assert len(nov_unexp_rows) == 2 and nov_unexp == 825000
    assert nov_total == 19315000, nov_total

    assert sum(VOLUMES_OCT.values()) == 5340, sum(VOLUMES_OCT.values())
    assert sum(VOLUMES_NOV.values()) == 5810, sum(VOLUMES_NOV.values())

    cap_map = {a[0]: Fraction(a[3]) for a in ACTIVITIES}
    cls_map = {a[0]: a[1] for a in ACTIVITIES}
    recipe_map = dict(RECIPES)
    pricing_map = {p: (m, pct) for p, m, pct in PRICING_RULES}

    summary = {}
    for label, exps, vols, price_idx in [
        ("OCT", EXPENSES_OCT, VOLUMES_OCT, 7),
        ("NOV", EXPENSES_NOV, VOLUMES_NOV, 8),
    ]:
        pools = {a[0]: Fraction(0) for a in ACTIVITIES}
        for _, cat, cls, _, amt, _, _ in exps:
            if cls in ("abc_labor", "abc_overhead"):
                for act, pct in CATEGORY_DEFAULT_ALLOCATIONS[cat]:
                    pools[act] += Fraction(amt) * Fraction(pct, 100)
        expected_pool = 17960000 if label == "OCT" else 18490000
        assert sum(pools.values()) == Fraction(expected_pool)

        consumed = {a[0]: Fraction(0) for a in ACTIVITIES}
        for pname, u in vols.items():
            for act, dq in USAGE[pname]:
                consumed[act] += Fraction(u) * Fraction(dq)
        for act, cons in consumed.items():
            assert cons <= cap_map[act], f"{label} {act} over capacity: {cons} > {cap_map[act]}"

        rates = {act: pools[act] / cap_map[act] for act in pools}
        ing_unit = {}
        for row in INGREDIENTS:
            name, _, _, pack, _, _, waste, oct_p, nov_p = row
            p = oct_p if price_idx == 7 else nov_p
            ing_unit[name] = (Fraction(p, pack), Fraction(waste))

        menus = {}
        for pname, _, yq, _, _ in PRODUCTS:
            mat = Fraction(0)
            for iname, qty in recipe_map[pname]:
                uc, w = ing_unit[iname]
                mat += Fraction(qty) / (1 - w) * uc
            lab = sum(rates[a] * Fraction(dq) for a, dq in USAGE[pname] if cls_map[a] == "labor")
            ovh = sum(rates[a] * Fraction(dq) for a, dq in USAGE[pname] if cls_map[a] == "overhead")
            unit_cost = (mat + lab + ovh) / Fraction(yq)
            m, pct = pricing_map[pname]
            price = _price_suggest(unit_cost, m, pct, 500)
            menus[pname] = (mat, lab, ovh, unit_cost, price)
        summary[label] = menus
    return summary


def build_sql() -> str:
    verify_dataset()
    W = "workspace_id = p_workspace"
    icat = lambda n: f"(select id from public.ingredient_categories where {W} and name = {q(n)})"
    iid = lambda n: f"(select id from public.ingredients where {W} and name = {q(n)})"
    pid = lambda n: f"(select id from public.products where {W} and name = {q(n)})"
    aid = lambda n: f"(select id from public.activities where {W} and name = {q(n)})"
    ecat = lambda n: f"(select id from public.expense_categories where {W} and name = {q(n)})"

    L = [
        "-- AUTO-GENERATED by tools/gen_initial_oct_nov_2026.py - do not edit by hand.",
        "-- Additive migration 0011: FASE 7 finalization (leaves 0001-0010 untouched).",
        "-- 1. Removes retired `copy_expenses_to_period` RPC without modifying historical rows.",
        "-- 2. Adds `ensure_default_product_activity_usage` for new Kopi/Non-Kopi/Makanan menus.",
        "-- 3. Updates `ensure_initial_oct_nov_2026_seed` (`oct_nov_2026_v2`): retains all 15 preset",
        "--    categories, focuses simulated Oct-Nov 2026 expenses on Gas/Listrik/Sewa/Gaji/Air",
        "--    + limited Biaya Tak Terduga (1 tx Oct, 2 tx Nov), keeps raw materials strictly in",
        "--    ingredients/recipes, and covers 10 menus across Kopi, Non-Kopi, and Makanan.",
        "",
        "-- ---------------------------------------------------------------- 1. Drop retired copy-previous-month RPC",
        "drop function if exists public.copy_expenses_to_period(uuid, date, jsonb);",
        "",
        "-- ---------------------------------------------------------------- 2. Automatic baseline activity usage for new products",
        "-- Assigns sensible estimated activity usage (`is_estimate = true`) behind the scenes when",
        "-- a coffee shop owner creates a new product (Kopi, Non-Kopi, Makanan, etc.) without",
        "-- exposing manual ABC driver configuration. Strictly a no-op if usages already exist or",
        "-- the workspace has no activities yet (preserves all golden/manual ABC test fixtures).",
        "create or replace function public.ensure_default_product_activity_usage(",
        "  p_workspace uuid,",
        "  p_product uuid",
        ") returns integer",
        "language plpgsql",
        "security definer",
        "set search_path = public, pg_temp",
        "as $$",
        "declare",
        "  v_cat text;",
        "  v_profile text;",
        "  v_act record;",
        "  v_qty numeric;",
        "  v_inserted integer := 0;",
        "begin",
        "  perform public._assert_workspace_access(p_workspace, false);",
        "",
        "  select lower(coalesce(category, '')) into v_cat",
        "    from public.products",
        "   where id = p_product and workspace_id = p_workspace;",
        "  if not found then",
        "    return 0;",
        "  end if;",
        "",
        "  if exists (",
        "    select 1 from public.product_activity_usage",
        "     where workspace_id = p_workspace and product_id = p_product",
        "  ) then",
        "    return 0;",
        "  end if;",
        "",
        "  if not exists (",
        "    select 1 from public.activities where workspace_id = p_workspace",
        "  ) then",
        "    return 0;",
        "  end if;",
        "",
        "  if v_cat ~ '(makan|pastry|snack|bakery|roti|kue|goreng|food|camilan|dessert|cireng|kentang|pisang)' then",
        "    v_profile := 'food';",
        "  elsif v_cat ~ 'non[- ]?kopi' then",
        "    v_profile := 'non_coffee';",
        "  elsif v_cat ~ '(kopi|coffee|espresso|cappuccino|americano)' then",
        "    v_profile := 'coffee';",
        "  elsif v_cat ~ '(teh|tea|cokelat|choco|matcha|velvet|jus|juice|squash|mocktail|milkshake)' then",
        "    v_profile := 'non_coffee';",
        "  else",
        "    v_profile := 'coffee';",
        "  end if;",
        "",
        "  for v_act in",
        "    select id, name from public.activities",
        "     where workspace_id = p_workspace",
        "     order by name asc",
        "  loop",
        "    v_qty := case v_act.name",
        "      when 'Persiapan Bahan & Dapur' then case when v_profile = 'food' then 2 else 1.5 end",
        "      when 'Peracikan Minuman & Bar' then case when v_profile = 'food' then 0.5 else 2.5 end",
        "      when 'Operasi Mesin Espresso' then case when v_profile = 'coffee' then 1 else 0 end",
        "      when 'Pemanasan Oven & Pantry' then case when v_profile = 'food' then 4 else 0 end",
        "      when 'Sanitasi & Cuci Bar' then 1",
        "      when 'Pengemasan & Serah Terima' then 1",
        "      else 1",
        "    end;",
        "",
        "    insert into public.product_activity_usage (",
        "      workspace_id, product_id, activity_id, driver_qty_per_batch, is_estimate, source_note",
        "    ) values (",
        "      p_workspace, p_product, v_act.id, v_qty, true,",
        "      'Estimasi standar otomatis berdasarkan kategori menu'",
        "    )",
        "    on conflict (product_id, activity_id) do nothing;",
        "    if found then",
        "      v_inserted := v_inserted + 1;",
        "    end if;",
        "  end loop;",
        "",
        "  return v_inserted;",
        "end $$;",
        "",
        "grant execute on function public.ensure_default_product_activity_usage(uuid, uuid) to authenticated;",
        "",
        "-- ---------------------------------------------------------------- 3. Focused idempotent Oct-Nov 2026 primary-workspace seed",
        "-- Does NOT run automatically during migration; invoked only when initializing an EMPTY",
        "-- primary workspace via `create_workspace_with_initial_data(p_name)` or explicit RPC call.",
        "create or replace function public.ensure_initial_oct_nov_2026_seed(",
        "  p_workspace uuid",
        ") returns jsonb",
        "language plpgsql",
        "security definer",
        "set search_path = public, pg_temp",
        "as $$",
        "declare",
        "  v_applied timestamptz;",
        "  v_prev_seed text := coalesce(current_setting('allamanda.seeding_initial', true), '');",
        "  v_snap_count integer := 0;",
        "begin",
        "  perform public._assert_workspace_access(p_workspace, true);",
        "",
        "  select initial_seed_applied_at into v_applied",
        "    from public.workspaces",
        "   where id = p_workspace;",
        "",
        "  if v_applied is not null",
        "     or exists (select 1 from public.ingredients where workspace_id = p_workspace)",
        "     or exists (select 1 from public.products where workspace_id = p_workspace)",
        "     or exists (select 1 from public.activities where workspace_id = p_workspace)",
        "     or exists (select 1 from public.resource_costs where workspace_id = p_workspace)",
        "     or exists (select 1 from public.expenses where workspace_id = p_workspace)",
        "     or exists (select 1 from public.calculations where workspace_id = p_workspace) then",
        "    return jsonb_build_object(",
        "      'seeded', false,",
        "      'workspace_id', p_workspace,",
        "      'reason', 'already_initialized'",
        "    );",
        "  end if;",
        "",
        "  perform set_config('allamanda.seeding_initial', '1', true);",
        "",
        "  update public.workspaces",
        "     set is_demo = false,",
        "         rounding_step = 500,",
        "         capacity_mode = 'capacity'",
        "   where id = p_workspace;",
        "",
        "  set constraints all deferred;",
        "",
        "  -- 1. Ingredient categories (6)",
    ]

    for c in INGREDIENT_CATEGORIES:
        L.append(f"  insert into public.ingredient_categories (workspace_id, name) values (p_workspace, {q(c)});")

    L.append("")
    L.append(f"  -- 2. Ingredients at OCTOBER 2026 prices ({len(INGREDIENTS)}) -> auto-logs append-only price history")
    for name, cat, unit, pack, qi, ui, waste, oct_p, _ in INGREDIENTS:
        note = f"{TAG} Harga awal Oktober 2026"
        L.append(
            f"  insert into public.ingredients (workspace_id, category_id, name, base_unit, "
            f"purchase_price, purchase_qty_base, purchase_qty_input, purchase_unit_input, "
            f"purchased_at, waste_pct, is_estimate, source_note) values "
            f"(p_workspace, {icat(cat)}, {q(name)}, '{unit}', {oct_p}, {pack}, {qi}, {q(ui)}, "
            f"'2026-10-02', {waste}, true, {q(note)});"
        )

    L.append("")
    L.append(f"  -- 3. Products ({len(PRODUCTS)}: 4 Kopi, 3 Non-Kopi, 3 Makanan) & Recipes")
    for name, cat, yq, yl, desc in PRODUCTS:
        L.append(
            f"  insert into public.products (workspace_id, name, category, yield_qty, yield_label, description) values "
            f"(p_workspace, {q(name)}, {q(cat)}, {yq}, {q(yl)}, {q(desc)});"
        )
    for pname, items in RECIPES:
        for iname, qty in items:
            L.append(
                f"  insert into public.recipe_items (workspace_id, product_id, ingredient_id, qty_base) values "
                f"(p_workspace, {pid(pname)}, {iid(iname)}, {qty});"
            )

    L.append("")
    L.append("  -- 4. Operational Activities (6) & Baseline Product Usage")
    for name, cls, drv, _ in ACTIVITIES:
        L.append(
            f"  insert into public.activities (workspace_id, name, cost_class, driver_name) values "
            f"(p_workspace, {q(name)}, '{cls}', {q(drv)});"
        )
    for pname, rows in USAGE.items():
        for aname, dq in rows:
            L.append(
                f"  insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch, is_estimate, source_note) values "
                f"(p_workspace, {pid(pname)}, {aid(aname)}, {dq}, true, {q(TAG + ' Estimasi waktu pembuatan')});"
            )

    L.append("")
    L.append("  -- 5. Retain ALL 15 Preset Expense Categories & 9 Default 100% Operational Allocation Templates")
    L.append("  perform public.seed_default_expense_categories(p_workspace);")
    for cname, splits in CATEGORY_DEFAULT_ALLOCATIONS.items():
        for aname, pct in splits:
            L.append(
                f"  insert into public.expense_category_default_allocations (workspace_id, category_id, activity_id, share_pct) values "
                f"(p_workspace, {ecat(cname)}, {aid(aname)}, {pct});"
            )

    L.append("")
    L.append("  -- 6. OCTOBER 2026 Capacities, Volumes (5.340 unit), & 9 Focused Operational Expenses (Total Rp18.310.000)")
    for aname, _, _, cap in ACTIVITIES:
        L.append(
            f"  insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty, is_estimate, source_note) values "
            f"(p_workspace, {aid(aname)}, '2026-10-01', {cap}, true, {q(TAG + ' Kapasitas normal Okt 2026')});"
        )
    for pname, units in VOLUMES_OCT.items():
        L.append(
            f"  insert into public.production_volumes (workspace_id, product_id, period, units_produced, is_estimate, source_note) values "
            f"(p_workspace, {pid(pname)}, '2026-10-01', {units}, true, {q(TAG + ' Volume produksi bulanan Okt 2026')});"
        )
    for tx_date, cname, cls, ename, amt, pm, notes in EXPENSES_OCT:
        src = f"{TAG} Simulasi operasional {tx_date}"
        L.append(
            "  perform public.save_expense(jsonb_build_object("
            f"'workspace_id', p_workspace, 'category_id', {ecat(cname)}, "
            f"'name', {q(ename)}, 'classification', '{cls}', 'amount', '{amt}', "
            f"'transaction_date', '{tx_date}', 'period', '2026-10-01', "
            f"'payment_method', '{pm}', 'notes', {q(notes)}, "
            f"'is_estimate', true, 'source_note', {q(src)}, 'allocation_mode', 'category_pool'));"
        )

    L.append("")
    L.append("  -- 7. Freeze 10 authoritative OCTOBER 2026 HPP snapshots BEFORE November price updates")
    for pname, method, pct in PRICING_RULES:
        L.append(f"  perform public.save_calculation({pid(pname)}, '2026-10-01', '{method}', {pct});")
        L.append("  v_snap_count := v_snap_count + 1;")

    nov_changes = sum(1 for row in INGREDIENTS if row[8] != row[7])
    L.append("")
    L.append(f"  -- 8. Update {nov_changes} ingredients to NOVEMBER 2026 prices (append-only price history)")
    for name, _, _, _, _, _, _, oct_p, nov_p in INGREDIENTS:
        if nov_p != oct_p:
            note = f"{TAG} Penyesuaian harga bahan Nov 2026"
            L.append(
                f"  update public.ingredients set purchase_price = {nov_p}, purchased_at = '2026-11-03', "
                f"is_estimate = true, source_note = {q(note)} where {W} and name = {q(name)};"
            )

    L.append("")
    L.append("  -- 9. NOVEMBER 2026 Capacities, Volumes (5.810 unit), & 10 Focused Operational Expenses (Total Rp19.315.000)")
    for aname, _, _, cap in ACTIVITIES:
        L.append(
            f"  insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty, is_estimate, source_note) values "
            f"(p_workspace, {aid(aname)}, '2026-11-01', {cap}, true, {q(TAG + ' Kapasitas normal Nov 2026')});"
        )
    for pname, units in VOLUMES_NOV.items():
        L.append(
            f"  insert into public.production_volumes (workspace_id, product_id, period, units_produced, is_estimate, source_note) values "
            f"(p_workspace, {pid(pname)}, '2026-11-01', {units}, true, {q(TAG + ' Volume produksi bulanan Nov 2026')});"
        )
    for tx_date, cname, cls, ename, amt, pm, notes in EXPENSES_NOV:
        src = f"{TAG} Simulasi operasional {tx_date}"
        L.append(
            "  perform public.save_expense(jsonb_build_object("
            f"'workspace_id', p_workspace, 'category_id', {ecat(cname)}, "
            f"'name', {q(ename)}, 'classification', '{cls}', 'amount', '{amt}', "
            f"'transaction_date', '{tx_date}', 'period', '2026-11-01', "
            f"'payment_method', '{pm}', 'notes', {q(notes)}, "
            f"'is_estimate', true, 'source_note', {q(src)}, 'allocation_mode', 'category_pool'));"
        )

    L.append("")
    L.append("  -- 10. Freeze 10 authoritative NOVEMBER 2026 HPP snapshots (+1 extra revision on Es Kopi Gula Aren = 21 total)")
    for pname, method, pct in PRICING_RULES:
        L.append(f"  perform public.save_calculation({pid(pname)}, '2026-11-01', '{method}', {pct});")
        L.append("  v_snap_count := v_snap_count + 1;")
    L.append(f"  perform public.save_calculation({pid('Es Kopi Gula Aren')}, '2026-11-01', 'markup', 100);")
    L.append("  v_snap_count := v_snap_count + 1;")

    L += [
        "",
        "  -- Assign deterministic audit seed keys (keeps source_type = 'seed_simulation').",
        "  with numbered as (",
        "    select id,",
        "           'oct_nov_2026_v2:' || to_char(period, 'YYYY-MM') || ':' ||",
        "           row_number() over (partition by period order by transaction_date, name, id) as sk",
        "      from public.expenses",
        "     where workspace_id = p_workspace",
        "       and seed_key is null",
        "  )",
        "  update public.expenses e",
        "     set seed_key = n.sk",
        "    from numbered n",
        "   where e.id = n.id;",
        "",
        "  update public.workspaces",
        "     set is_demo = false,",
        "         initial_seed_applied_at = now(),",
        "         initial_seed_version = 'oct_nov_2026_v2'",
        "   where id = p_workspace;",
        "",
        "  perform set_config('allamanda.seeding_initial', v_prev_seed, true);",
        "",
        "  return jsonb_build_object(",
        "    'seeded', true,",
        "    'workspace_id', p_workspace,",
        "    'is_demo', false,",
        "    'seed_version', 'oct_nov_2026_v2',",
        "    'periods', jsonb_build_array('2026-10-01', '2026-11-01'),",
        f"    'ingredients', {len(INGREDIENTS)},",
        f"    'products', {len(PRODUCTS)},",
        f"    'oct_expenses', {len(EXPENSES_OCT)},",
        f"    'nov_expenses', {len(EXPENSES_NOV)},",
        "    'snapshots', v_snap_count",
        "  );",
        "end $$;",
        "",
        "grant execute on function public.ensure_initial_oct_nov_2026_seed(uuid) to authenticated;",
        "",
    ]
    return "\n".join(L)


if __name__ == "__main__":
    summary = verify_dataset()
    sql = build_sql()
    out = (
        pathlib.Path(__file__).resolve().parent.parent
        / "supabase/migrations/0011_finalize_phase7_expenses_and_products.sql"
    )
    out.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Generated {out.name}: {len(sql.splitlines())} lines, {len(sql)} bytes")
    for label in ("OCT", "NOV"):
        print(f"--- {label} ---")
        for pname, (mat, lab, ovh, uc, price) in summary[label].items():
            print(
                f"  {pname:24s} mat={float(mat):8.2f} lab={float(lab):7.2f} "
                f"ovh={float(ovh):7.2f} hpp={float(uc):8.2f} price=Rp{price:,}"
            )
