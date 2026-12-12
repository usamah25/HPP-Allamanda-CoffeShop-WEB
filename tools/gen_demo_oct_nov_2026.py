"""Generates supabase/migrations/0009_seed_demo_oct_nov_2026.sql : on-demand RPCs
seed_demo_oct_nov_2026(p_workspace) and create_and_seed_demo_oct_nov_2026(p_name)
that load a complete, realistic, internally consistent 2-month coffee shop demo dataset
(October 1-31, 2026 & November 1-30, 2026) into an EMPTY workspace.

IMPORTANT:
- Does NOT insert any rows automatically during migration.
- Every quantitative record is tagged is_estimate = true with '[SIMULASI DEMO]' source_note.
- Never fabricates calculation snapshots: calls authoritative public.save_calculation()
  chronologically (Oct ingredient prices -> Oct snapshots -> UPDATE Nov prices -> Nov snapshots).
- Verifies all exact totals with Fraction arithmetic before emitting SQL.
"""
from fractions import Fraction
import pathlib

TAG = "[SIMULASI DEMO]"

def q(s: str) -> str:
    return "'" + str(s).replace("'", "''") + "'"

INGREDIENT_CATEGORIES = [
    "Kopi & Teh",
    "Susu & Krimer",
    "Pemanis & Sirup",
    "Air, Es & Kemasan",
    "Pastry & Bakery",
]

# (name, category, base_unit, pack_base, qty_input, unit_input, waste_pct, oct_price, nov_price)
INGREDIENTS = [
    ("Biji Kopi Espresso Blend", "Kopi & Teh", "g", 1000, 1, "kg", "0.02", 280000, 300000),
    ("Susu Fresh Milk Full Cream", "Susu & Krimer", "ml", 1000, 1, "L", "0.03", 22000, 23500),
    ("Susu Oat Barista", "Susu & Krimer", "ml", 1000, 1, "L", "0.03", 46000, 48000),
    ("Gula Aren Cair Organik", "Pemanis & Sirup", "ml", 1000, 1, "L", "0.01", 48000, 48000),
    ("Sirup Karamel", "Pemanis & Sirup", "ml", 750, 750, "ml", "0.02", 96000, 102000),
    ("Bubuk Matcha Ceremonial", "Kopi & Teh", "g", 500, 500, "g", "0.02", 225000, 240000),
    ("Bubuk Cokelat Dark", "Kopi & Teh", "g", 1000, 1, "kg", "0.02", 135000, 135000),
    ("Air Mineral Galon", "Air, Es & Kemasan", "ml", 19000, 19, "L", "0", 19000, 19000),
    ("Es Batu Kristal", "Air, Es & Kemasan", "g", 10000, 10, "kg", "0.10", 18000, 18000),
    ("Cup + Tutup PET 14 oz", "Air, Es & Kemasan", "pcs", 50, 50, "pcs", "0.02", 45000, 47500),
    ("Sedotan & Sleeve Cup", "Air, Es & Kemasan", "pcs", 100, 100, "pcs", "0", 25000, 25000),
    ("Botol PET 250 ml + Tutup", "Air, Es & Kemasan", "pcs", 50, 50, "pcs", "0", 90000, 95000),
    ("Butter Croissant (Frozen)", "Pastry & Bakery", "pcs", 10, 10, "pcs", "0.05", 95000, 98000),
]

# (name, category, yield_qty, yield_label, description)
PRODUCTS = [
    ("Es Kopi Gula Aren", "Kopi Susu", 1, "gelas", "Signature espresso 18g, susu fresh milk, dan gula aren organik."),
    ("Cafe Latte", "Kopi Susu", 1, "gelas", "Espresso 18g dengan susu fresh milk creamy 180 ml."),
    ("Oat Caramel Latte", "Kopi Susu", 1, "gelas", "Espresso 18g dengan oat milk barista dan sirup karamel."),
    ("Iced Americano", "Kopi Hitam", 1, "gelas", "Single-origin/blend espresso 18g, air mineral, dan es kristal."),
    ("Cold Brew Botol 250ml", "Kopi Hitam", 4, "botol", "Batch seduh dingin 1 liter menghasilkan 4 botol siap minum."),
    ("Iced Matcha Latte", "Non-Kopi", 1, "gelas", "Matcha ceremonial 8g, fresh milk, dan sedikit gula aren."),
    ("Iced Dark Chocolate", "Non-Kopi", 1, "gelas", "Dark chocolate premium 22g dengan susu fresh milk."),
    ("Butter Croissant", "Pastry", 1, "pcs", "Croissant mentega dipanggang ulang menggunakan oven gas pantry."),
]

RECIPES = [
    ("Es Kopi Gula Aren", [("Biji Kopi Espresso Blend", 18), ("Susu Fresh Milk Full Cream", 120), ("Gula Aren Cair Organik", 25), ("Es Batu Kristal", 110), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Cafe Latte", [("Biji Kopi Espresso Blend", 18), ("Susu Fresh Milk Full Cream", 180), ("Es Batu Kristal", 90), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Oat Caramel Latte", [("Biji Kopi Espresso Blend", 18), ("Susu Oat Barista", 170), ("Sirup Karamel", 15), ("Es Batu Kristal", 90), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Iced Americano", [("Biji Kopi Espresso Blend", 18), ("Air Mineral Galon", 180), ("Es Batu Kristal", 120), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Cold Brew Botol 250ml", [("Biji Kopi Espresso Blend", 100), ("Air Mineral Galon", 1000), ("Botol PET 250 ml + Tutup", 4)]),
    ("Iced Matcha Latte", [("Bubuk Matcha Ceremonial", 8), ("Susu Fresh Milk Full Cream", 170), ("Gula Aren Cair Organik", 15), ("Es Batu Kristal", 100), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Iced Dark Chocolate", [("Bubuk Cokelat Dark", 22), ("Susu Fresh Milk Full Cream", 160), ("Gula Aren Cair Organik", 15), ("Es Batu Kristal", 100), ("Cup + Tutup PET 14 oz", 1), ("Sedotan & Sleeve Cup", 1)]),
    ("Butter Croissant", [("Butter Croissant (Frozen)", 1)]),
]

# (name, cost_class, driver_name, monthly_capacity)
ACTIVITIES = [
    ("Persiapan Bahan & Dapur", "labor", "menit kerja", 10000),
    ("Peracikan Minuman & Bar", "labor", "menit barista", 14000),
    ("Operasi Mesin Espresso", "overhead", "shot espresso", 4200),
    ("Pemanasan Oven & Pantry", "overhead", "menit oven", 2800),
    ("Sanitasi & Cuci Bar", "overhead", "siklus cuci", 6500),
    ("Pengemasan & Serah Terima", "overhead", "unit kemasan", 6500),
]

CATEGORY_DEFAULT_ALLOCATIONS = {
    "Gaji & Upah Barista": [("Persiapan Bahan & Dapur", 25), ("Peracikan Minuman & Bar", 65), ("Sanitasi & Cuci Bar", 10)],
    "Listrik (PLN)": [("Operasi Mesin Espresso", 55), ("Pemanasan Oven & Pantry", 15), ("Sanitasi & Cuci Bar", 15), ("Pengemasan & Serah Terima", 15)],
    "Air (PDAM & Sanitasi)": [("Sanitasi & Cuci Bar", 85), ("Persiapan Bahan & Dapur", 15)],
    "Gas (LPG Dapur/Oven)": [("Pemanasan Oven & Pantry", 100)],
    "Sewa Area Produksi": [("Persiapan Bahan & Dapur", 20), ("Peracikan Minuman & Bar", 40), ("Operasi Mesin Espresso", 20), ("Pemanasan Oven & Pantry", 10), ("Pengemasan & Serah Terima", 10)],
    "Kebersihan & Sanitasi": [("Sanitasi & Cuci Bar", 100)],
    "Perawatan Mesin Rutin": [("Operasi Mesin Espresso", 100)],
    "Perlengkapan Operasional Non-Resep": [("Pengemasan & Serah Terima", 100)],
    "Penyusutan Peralatan": [("Operasi Mesin Espresso", 75), ("Pemanasan Oven & Pantry", 25)],
}

USAGE = {
    "Es Kopi Gula Aren": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "2.5"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Cafe Latte": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "3"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Oat Caramel Latte": [("Persiapan Bahan & Dapur", "2"), ("Peracikan Minuman & Bar", "3.5"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Iced Americano": [("Persiapan Bahan & Dapur", "1"), ("Peracikan Minuman & Bar", "1.5"), ("Operasi Mesin Espresso", "1"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Cold Brew Botol 250ml": [("Persiapan Bahan & Dapur", "10"), ("Peracikan Minuman & Bar", "6"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "3"), ("Pengemasan & Serah Terima", "4")],
    "Iced Matcha Latte": [("Persiapan Bahan & Dapur", "2"), ("Peracikan Minuman & Bar", "3"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Iced Dark Chocolate": [("Persiapan Bahan & Dapur", "1.5"), ("Peracikan Minuman & Bar", "2.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "0"), ("Sanitasi & Cuci Bar", "1"), ("Pengemasan & Serah Terima", "1")],
    "Butter Croissant": [("Persiapan Bahan & Dapur", "1"), ("Peracikan Minuman & Bar", "0.5"), ("Operasi Mesin Espresso", "0"), ("Pemanasan Oven & Pantry", "4"), ("Sanitasi & Cuci Bar", "0.5"), ("Pengemasan & Serah Terima", "1")],
}

VOLUMES_OCT = {
    "Es Kopi Gula Aren": 1450,
    "Cafe Latte": 720,
    "Oat Caramel Latte": 480,
    "Iced Americano": 860,
    "Cold Brew Botol 250ml": 240,
    "Iced Matcha Latte": 520,
    "Iced Dark Chocolate": 410,
    "Butter Croissant": 540,
}

VOLUMES_NOV = {
    "Es Kopi Gula Aren": 1520,
    "Cafe Latte": 810,
    "Oat Caramel Latte": 540,
    "Iced Americano": 810,
    "Cold Brew Botol 250ml": 260,
    "Iced Matcha Latte": 590,
    "Iced Dark Chocolate": 470,
    "Butter Croissant": 630,
}

# (name, category, classification, amount, payment_method, day_of_month, notes)
RECURRING_TEMPLATES = [
    ("Sewa Ruko Area Produksi (60%)", "Sewa Area Produksi", "abc_overhead", 4500000, "bank_transfer", 1, "Porsi 60% luas bar, dapur, dan gudang bahan"),
    ("Sewa Ruko Area Dine-In (40%)", "Sewa Area Non-Produksi", "period_expense", 3000000, "bank_transfer", 1, "Porsi 40% area duduk pelanggan dan teras"),
    ("Tagihan Internet Biznet Wi-Fi", "Internet & Wi-Fi", "period_expense", 485000, "bank_transfer", 7, "Layanan Wi-Fi pelanggan & operasional kasir"),
    ("Tagihan Air PDAM Bulanan", "Air (PDAM & Sanitasi)", "abc_overhead", 520000, "bank_transfer", 10, "Tagihan bulanan air cuci bar & sanitasi"),
    ("Gaji Pokok Barista A", "Gaji & Upah Barista", "abc_labor", 3800000, "bank_transfer", 25, "Gaji bulanan head barista"),
    ("Gaji Pokok Barista B", "Gaji & Upah Barista", "abc_labor", 3800000, "bank_transfer", 25, "Gaji bulanan barista shift sore"),
    ("Gaji Kasir & Admin Non-Produksi", "Gaji Admin & Non-Produksi", "period_expense", 3200000, "bank_transfer", 25, "Gaji staf kasir dan pembukuan harian"),
    ("Penyusutan Peralatan Produksi", "Penyusutan Peralatan", "abc_overhead", 1500000, "non_cash", 28, "Alokasi non-kas mesin espresso, grinder, dan oven"),
]

# (date, category, classification, name, amount, payment_method, notes)
EXPENSES_OCT = [
    # ABC Labor (3 tx = 8,400,000)
    ("2026-10-25", "Gaji & Upah Barista", "abc_labor", "Gaji Pokok Barista A (Okt)", 3800000, "bank_transfer", "Slip simulasi Okt — head barista"),
    ("2026-10-25", "Gaji & Upah Barista", "abc_labor", "Gaji Pokok Barista B (Okt)", 3800000, "bank_transfer", "Slip simulasi Okt — barista shift sore"),
    ("2026-10-30", "Gaji & Upah Barista", "abc_labor", "Lembur Barista Akhir Pekan Okt", 800000, "bank_transfer", "4 akhir pekan jam sibuk Oktober"),
    # ABC Overhead cash (11 tx = 9,300,000) + non-cash (1 tx = 1,500,000) = 10,800,000
    ("2026-10-01", "Sewa Area Produksi", "abc_overhead", "Sewa Ruko Area Produksi 60% (Okt)", 4500000, "bank_transfer", "60% dari total sewa ruko Rp7.500.000/bulan"),
    ("2026-10-04", "Kebersihan & Sanitasi", "abc_overhead", "Cafiza, Sabun Food-Grade & Lap Bar", 385000, "qris_ewallet", "Belanja chemical rutin awal bulan"),
    ("2026-10-05", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN Prabayar #1 (Okt)", 1180000, "bank_transfer", "Meteran utama bar & mesin kopi"),
    ("2026-10-06", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang Bright Gas 12kg #1 (Okt)", 210000, "cash", "Oven pemanas croissant & pantry"),
    ("2026-10-08", "Perlengkapan Operasional Non-Resep", "abc_overhead", "Tisu Dispenser & Kantong Sampah", 315000, "qris_ewallet", "Perlengkapan umum non-resep"),
    ("2026-10-10", "Air (PDAM & Sanitasi)", "abc_overhead", "Tagihan Air PDAM Oktober 2026", 520000, "bank_transfer", "Pemakaian cuci pitcher, shaker, & bar"),
    ("2026-10-14", "Perawatan Mesin Rutin", "abc_overhead", "Ganti Gasket Group Head & Backflush", 480000, "bank_transfer", "Servis preventif berkala teknisi espresso"),
    ("2026-10-19", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN Prabayar #2 (Okt)", 1020000, "bank_transfer", "Top-up paruh kedua Oktober"),
    ("2026-10-21", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang Bright Gas 12kg #2 (Okt)", 210000, "cash", "Cadangan oven pastry"),
    ("2026-10-22", "Kebersihan & Sanitasi", "abc_overhead", "Disinfektan Lantai & Refill Pel", 255000, "cash", "Sanitasi dapur & meja bar"),
    ("2026-10-24", "Perlengkapan Operasional Non-Resep", "abc_overhead", "Lakban, Label & Plastik Carrier", 225000, "qris_ewallet", "Perlengkapan take-away non-resep"),
    ("2026-10-31", "Penyusutan Peralatan", "abc_overhead", "Penyusutan Aset Produksi (Okt)", 1500000, "non_cash", "Non-kas: mesin espresso, grinder, oven"),
    # Period expenses (7 tx = 7,695,000)
    ("2026-10-01", "Sewa Area Non-Produksi", "period_expense", "Sewa Ruko Area Dine-In 40% (Okt)", 3000000, "bank_transfer", "40% area duduk pelanggan & teras (non-HPP)"),
    ("2026-10-07", "Internet & Wi-Fi", "period_expense", "Tagihan Biznet Wi-Fi Pelanggan (Okt)", 485000, "bank_transfer", "Paket internet bisnis 150 Mbps"),
    ("2026-10-11", "Pemasaran, Admin & Bank", "period_expense", "Instagram Ads Promo Kopi Susu", 450000, "card", "Iklan lokal radius 5 km Bintaro"),
    ("2026-10-15", "Pemasaran, Admin & Bank", "period_expense", "Iuran Keamanan & Sampah Lingkungan", 140000, "cash", "Iuran ruko bulanan"),
    ("2026-10-18", "Pemasaran, Admin & Bank", "period_expense", "Cetak Tent Card Menu Meja", 325000, "qris_ewallet", "Percetakan Bintaro Jaya"),
    ("2026-10-25", "Gaji Admin & Non-Produksi", "period_expense", "Gaji Kasir & Admin Non-Produksi (Okt)", 3200000, "bank_transfer", "Staf kasir & rekap nota harian (non-HPP)"),
    ("2026-10-31", "Pemasaran, Admin & Bank", "period_expense", "Biaya Admin Bank & MDR QRIS (Okt)", 95000, "bank_transfer", "Biaya bulanan rekening operasional"),
    # Unexpected expenses (2 tx = 550,000)
    ("2026-10-12", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Perbaikan Pipa Wastafel Bar Bocor", 385000, "cash", "Tukang panggilan + penggantian seal PVC"),
    ("2026-10-27", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Penggantian Stop Kontak Bar Rusak", 165000, "cash", "Stop kontak 4 lubang anti-panas"),
    # Direct material invoices (15 tx = 53,206,000 — whole packs matching Oct recipe consumption +0.95% buffer)
    ("2026-10-02", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Biji Kopi Blend 36 kg #1", 10080000, "bank_transfer", "36 kg × Rp280.000 — Roastery Nusantara"),
    ("2026-10-03", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Fresh Milk 240 L #1", 5280000, "bank_transfer", "240 L × Rp22.000 — pengiriman awal bulan"),
    ("2026-10-03", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Susu Oat Barista 85 L", 3910000, "bank_transfer", "85 L × Rp46.000"),
    ("2026-10-04", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Gula Aren Cair 51 L", 2448000, "bank_transfer", "51 L × Rp48.000"),
    ("2026-10-04", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Sirup Karamel 10 Botol", 960000, "qris_ewallet", "10 btl 750ml × Rp96.000"),
    ("2026-10-05", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Bubuk Matcha 9 Pack (4,5 kg)", 2025000, "bank_transfer", "9 pack 500g × Rp225.000"),
    ("2026-10-06", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Bubuk Cokelat Dark 10 kg", 1350000, "bank_transfer", "10 kg × Rp135.000"),
    ("2026-10-07", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Cup + Tutup PET 91 Pack", 4095000, "bank_transfer", "91 pack (4.550 pcs) × Rp45.000"),
    ("2026-10-07", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Sedotan & Sleeve 45 Pack", 1125000, "bank_transfer", "45 pack (4.500 pcs) × Rp25.000"),
    ("2026-10-08", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Botol Cold Brew 5 Pack", 450000, "qris_ewallet", "5 pack (250 pcs) × Rp90.000"),
    ("2026-10-09", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Frozen Croissant 57 Pack", 5415000, "bank_transfer", "57 pack (570 pcs) × Rp95.000"),
    ("2026-10-13", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Air Mineral Galon 12 Galon", 228000, "cash", "12 galon 19L × Rp19.000"),
    ("2026-10-16", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Biji Kopi Blend 35 kg #2", 9800000, "bank_transfer", "35 kg × Rp280.000 — restock tengah bulan"),
    ("2026-10-18", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Fresh Milk 232 L #2", 5104000, "bank_transfer", "232 L × Rp22.000 — pengiriman paruh kedua"),
    ("2026-10-20", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Rekap Es Batu Kristal 52 Karung (Okt)", 936000, "cash", "52 karung 10kg × Rp18.000"),
]

EXPENSES_NOV = [
    # ABC Labor (3 tx = 8,850,000)
    ("2026-11-25", "Gaji & Upah Barista", "abc_labor", "Gaji Pokok Barista A (Nov)", 3800000, "bank_transfer", "Slip simulasi Nov — head barista"),
    ("2026-11-25", "Gaji & Upah Barista", "abc_labor", "Gaji Pokok Barista B (Nov)", 3800000, "bank_transfer", "Slip simulasi Nov — barista shift sore"),
    ("2026-11-29", "Gaji & Upah Barista", "abc_labor", "Lembur & Bonus Shift Musim Hujan", 1250000, "bank_transfer", "Tambahan jam produksi & target volume"),
    # ABC Overhead cash (11 tx = 9,920,000) + non-cash (1 tx = 1,500,000) = 11,420,000
    ("2026-11-01", "Sewa Area Produksi", "abc_overhead", "Sewa Ruko Area Produksi 60% (Nov)", 4500000, "bank_transfer", "60% dari total sewa ruko Rp7.500.000/bulan"),
    ("2026-11-04", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN Prabayar #1 (Nov)", 1310000, "bank_transfer", "Beban mesin espresso & oven meningkat"),
    ("2026-11-05", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang Bright Gas 12kg #1 (Nov)", 245000, "cash", "Kenaikan volume panggang croissant"),
    ("2026-11-06", "Kebersihan & Sanitasi", "abc_overhead", "Cafiza & Milk System Cleaner", 415000, "qris_ewallet", "Belanja chemical rutin November"),
    ("2026-11-07", "Perlengkapan Operasional Non-Resep", "abc_overhead", "Tisu Dispenser & Trash Bag Heavy", 340000, "qris_ewallet", "Perlengkapan umum non-resep"),
    ("2026-11-10", "Air (PDAM & Sanitasi)", "abc_overhead", "Tagihan Air PDAM November 2026", 560000, "bank_transfer", "Pemakaian sanitasi naik mengikuti volume"),
    ("2026-11-15", "Perawatan Mesin Rutin", "abc_overhead", "Descaling Boiler & Kalibrasi Grinder", 625000, "bank_transfer", "Servis berkala 2 bulanan mesin espresso"),
    ("2026-11-18", "Listrik (PLN)", "abc_overhead", "Token Listrik PLN Prabayar #2 (Nov)", 1150000, "bank_transfer", "Top-up paruh kedua November"),
    ("2026-11-19", "Gas (LPG Dapur/Oven)", "abc_overhead", "Isi Ulang Bright Gas 12kg #2 (Nov)", 245000, "cash", "Refill tabung kedua November"),
    ("2026-11-22", "Perlengkapan Operasional Non-Resep", "abc_overhead", "Plastik Carrier & Stiker Segel", 250000, "qris_ewallet", "Perlengkapan take-away non-resep"),
    ("2026-11-23", "Kebersihan & Sanitasi", "abc_overhead", "Sabun Cuci Piring & Handsoap Bar", 280000, "cash", "Refill sanitasi dapur"),
    ("2026-11-30", "Penyusutan Peralatan", "abc_overhead", "Penyusutan Aset Produksi (Nov)", 1500000, "non_cash", "Non-kas: mesin espresso, grinder, oven"),
    # Period expenses (7 tx = 7,745,000)
    ("2026-11-01", "Sewa Area Non-Produksi", "period_expense", "Sewa Ruko Area Dine-In 40% (Nov)", 3000000, "bank_transfer", "40% area duduk pelanggan & teras (non-HPP)"),
    ("2026-11-07", "Internet & Wi-Fi", "period_expense", "Tagihan Biznet Wi-Fi Pelanggan (Nov)", 485000, "bank_transfer", "Paket internet bisnis 150 Mbps"),
    ("2026-11-09", "Pemasaran, Admin & Bank", "period_expense", "Instagram Ads Bundling Croissant", 520000, "card", "Kampanye sore musim hujan Bintaro"),
    ("2026-11-15", "Pemasaran, Admin & Bank", "period_expense", "Iuran Keamanan & Sampah Lingkungan", 140000, "cash", "Iuran ruko bulanan"),
    ("2026-11-20", "Pemasaran, Admin & Bank", "period_expense", "Cetak Poster Menu Musiman", 290000, "qris_ewallet", "Poster A2 & stiker promo jendela"),
    ("2026-11-25", "Gaji Admin & Non-Produksi", "period_expense", "Gaji Kasir & Admin Non-Produksi (Nov)", 3200000, "bank_transfer", "Staf kasir & rekap nota harian (non-HPP)"),
    ("2026-11-30", "Pemasaran, Admin & Bank", "period_expense", "Biaya Admin Bank & MDR QRIS (Nov)", 110000, "bank_transfer", "Biaya bulanan rekening operasional"),
    # Unexpected expenses (3 tx = 1,095,000)
    ("2026-11-11", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Servis Darurat Chiller Susu", 640000, "bank_transfer", "Pengisian freon & ganti relay kompresor"),
    ("2026-11-16", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Ganti Trafo Lampu Neon Sign Teras", 275000, "cash", "Rusak terkena hujan deras"),
    ("2026-11-26", "Pengeluaran Tak Terduga & Lain-lain", "unexpected_expense", "Ganti Silinder Kunci Pintu Gudang", 180000, "cash", "Kunci lama macet"),
    # Direct material invoices (15 tx = 61,190,500 — whole packs matching Nov recipe consumption +1.22% buffer)
    ("2026-11-03", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Biji Kopi Blend 39 kg #1", 11700000, "bank_transfer", "39 kg × Rp300.000 (harga baru Nov)"),
    ("2026-11-04", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Fresh Milk 265 L #1", 6227500, "bank_transfer", "265 L × Rp23.500 (harga baru Nov)"),
    ("2026-11-04", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Susu Oat Barista 95 L", 4560000, "bank_transfer", "95 L × Rp48.000 (harga baru Nov)"),
    ("2026-11-05", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Gula Aren Cair 55 L", 2640000, "bank_transfer", "55 L × Rp48.000"),
    ("2026-11-05", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Sirup Karamel 12 Botol", 1224000, "bank_transfer", "12 btl 750ml × Rp102.000 (harga baru Nov)"),
    ("2026-11-06", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Bubuk Matcha 10 Pack (5 kg)", 2400000, "bank_transfer", "10 pack 500g × Rp240.000 (harga baru Nov)"),
    ("2026-11-07", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Bubuk Cokelat Dark 11 kg", 1485000, "bank_transfer", "11 kg × Rp135.000"),
    ("2026-11-08", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Cup + Tutup PET 97 Pack", 4607500, "bank_transfer", "97 pack (4.850 pcs) × Rp47.500 (harga baru Nov)"),
    ("2026-11-08", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Sedotan & Sleeve 48 Pack", 1200000, "bank_transfer", "48 pack (4.800 pcs) × Rp25.000"),
    ("2026-11-09", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Botol Cold Brew 6 Pack", 570000, "qris_ewallet", "6 pack (300 pcs) × Rp95.000 (harga baru Nov)"),
    ("2026-11-10", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Frozen Croissant 67 Pack", 6566000, "bank_transfer", "67 pack (670 pcs) × Rp98.000 (harga baru Nov)"),
    ("2026-11-14", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Air Mineral Galon 12 Galon", 228000, "cash", "12 galon 19L × Rp19.000"),
    ("2026-11-17", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Biji Kopi Blend 36 kg #2", 10800000, "bank_transfer", "36 kg × Rp300.000 — restock tengah bulan"),
    ("2026-11-19", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Invoice Fresh Milk 255 L #2", 5992500, "bank_transfer", "255 L × Rp23.500 — pengiriman paruh kedua"),
    ("2026-11-21", "Pembelian Bahan Baku & Kemasan Resep", "direct_material", "Rekap Es Batu Kristal 55 Karung (Nov)", 990000, "cash", "55 karung 10kg × Rp18.000"),
]

# Pricing strategy per menu for official save_calculation() snapshots
PRICING_RULES = [
    ("Es Kopi Gula Aren", "margin", "50"),
    ("Cafe Latte", "margin", "50"),
    ("Oat Caramel Latte", "margin", "50"),
    ("Iced Americano", "markup", "110"),
    ("Cold Brew Botol 250ml", "markup", "100"),
    ("Iced Matcha Latte", "margin", "50"),
    ("Iced Dark Chocolate", "margin", "50"),
    ("Butter Croissant", "markup", "90"),
]

def verify_dataset() -> None:
    assert len(INGREDIENTS) == 13
    assert len(PRODUCTS) == 8
    assert len(ACTIVITIES) == 6
    assert len(EXPENSES_OCT) == 39, len(EXPENSES_OCT)
    assert len(EXPENSES_NOV) == 40, len(EXPENSES_NOV)
    for cat, splits in CATEGORY_DEFAULT_ALLOCATIONS.items():
        assert sum(pct for _, pct in splits) == 100, f"Default split for {cat} != 100"

    oct_total = sum(x[4] for x in EXPENSES_OCT)
    oct_abc = sum(x[4] for x in EXPENSES_OCT if x[2] in ("abc_labor", "abc_overhead"))
    oct_period = sum(x[4] for x in EXPENSES_OCT if x[2] == "period_expense")
    oct_unexp = sum(x[4] for x in EXPENSES_OCT if x[2] == "unexpected_expense")
    oct_direct = sum(x[4] for x in EXPENSES_OCT if x[2] == "direct_material")
    assert oct_total == 80651000, oct_total
    assert oct_abc == 19200000, oct_abc
    assert oct_period == 7695000, oct_period
    assert oct_unexp == 550000, oct_unexp
    assert oct_direct == 53206000, oct_direct
    assert oct_abc + oct_period + oct_unexp + oct_direct == oct_total

    nov_total = sum(x[4] for x in EXPENSES_NOV)
    nov_abc = sum(x[4] for x in EXPENSES_NOV if x[2] in ("abc_labor", "abc_overhead"))
    nov_period = sum(x[4] for x in EXPENSES_NOV if x[2] == "period_expense")
    nov_unexp = sum(x[4] for x in EXPENSES_NOV if x[2] == "unexpected_expense")
    nov_direct = sum(x[4] for x in EXPENSES_NOV if x[2] == "direct_material")
    assert nov_total == 90300500, nov_total
    assert nov_abc == 20270000, nov_abc
    assert nov_period == 7745000, nov_period
    assert nov_unexp == 1095000, nov_unexp
    assert nov_direct == 61190500, nov_direct
    assert nov_abc + nov_period + nov_unexp + nov_direct == nov_total

    # Check exact Fraction ABC reconciliation
    for label, exps in [("OCT", EXPENSES_OCT), ("NOV", EXPENSES_NOV)]:
        pools = {a[0]: Fraction(0) for a in ACTIVITIES}
        for _, cat, cls, _, amt, _, _ in exps:
            if cls in ("abc_labor", "abc_overhead"):
                for act, pct in CATEGORY_DEFAULT_ALLOCATIONS[cat]:
                    pools[act] += Fraction(amt) * Fraction(pct, 100)
        expected = oct_abc if label == "OCT" else nov_abc
        assert sum(pools.values()) == Fraction(expected), f"{label} pool mismatch"

def build_sql() -> str:
    verify_dataset()
    W = "workspace_id = p_workspace"
    icat = lambda n: f"(select id from public.ingredient_categories where {W} and name = {q(n)})"
    iid = lambda n: f"(select id from public.ingredients where {W} and name = {q(n)})"
    pid = lambda n: f"(select id from public.products where {W} and name = {q(n)})"
    aid = lambda n: f"(select id from public.activities where {W} and name = {q(n)})"
    ecat = lambda n: f"(select id from public.expense_categories where {W} and name = {q(n)})"

    L = [
        "-- AUTO-GENERATED by tools/gen_demo_oct_nov_2026.py - do not edit by hand.",
        "-- Complete illustrative coffee shop demo dataset: October 1-31 & November 1-30, 2026.",
        "-- On-demand RPC ONLY (does NOT auto-insert during migration). All rows tagged '[SIMULASI DEMO]'.",
        "-- All calculation snapshots are generated via authoritative public.save_calculation().",
        "",
        "create or replace function public.seed_demo_oct_nov_2026(p_workspace uuid)",
        "returns jsonb",
        "language plpgsql",
        "security definer",
        "set search_path = public, pg_temp",
        "as $$",
        "declare",
        "  v_snap_count integer := 0;",
        "begin",
        "  perform public._assert_workspace_access(p_workspace, true);",
        "",
        "  if exists (select 1 from public.ingredients where workspace_id = p_workspace)",
        "     or exists (select 1 from public.products where workspace_id = p_workspace)",
        "     or exists (select 1 from public.activities where workspace_id = p_workspace)",
        "     or exists (select 1 from public.resource_costs where workspace_id = p_workspace)",
        "     or exists (select 1 from public.expenses where workspace_id = p_workspace)",
        "     or exists (select 1 from public.calculations where workspace_id = p_workspace) then",
        "    raise exception 'Workspace tidak kosong; data demo Okt-Nov 2026 hanya bisa dimuat ke workspace kosong';",
        "  end if;",
        "",
        "  update public.workspaces",
        "     set is_demo = true,",
        "         rounding_step = 500,",
        "         capacity_mode = 'capacity'",
        "   where id = p_workspace;",
        "",
        "  set constraints all deferred;",
        "",
        "  -- 1. Ingredient categories (5)",
    ]
    for c in INGREDIENT_CATEGORIES:
        L.append(f"  insert into public.ingredient_categories (workspace_id, name) values (p_workspace, {q(c)});")

    L.append("")
    L.append("  -- 2. Ingredients at OCTOBER 2026 prices (13) -> auto-logs 13 price_history rows")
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
    L.append("  -- 3. Products (8) & Recipes")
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
    L.append("  -- 4. ABC Activities (6) & Product Activity Usage")
    for name, cls, drv, _ in ACTIVITIES:
        L.append(
            f"  insert into public.activities (workspace_id, name, cost_class, driver_name) values "
            f"(p_workspace, {q(name)}, '{cls}', {q(drv)});"
        )
    for pname, rows in USAGE.items():
        for aname, dq in rows:
            L.append(
                f"  insert into public.product_activity_usage (workspace_id, product_id, activity_id, driver_qty_per_batch, is_estimate, source_note) values "
                f"(p_workspace, {pid(pname)}, {aid(aname)}, {dq}, true, {q(TAG + ' Studi waktu simulasi')});"
            )

    L.append("")
    L.append("  -- 5. Preset Expense Categories (15) & Default 100% ABC Allocation Templates (9)")
    L.append("  perform public.seed_default_expense_categories(p_workspace);")
    for cname, splits in CATEGORY_DEFAULT_ALLOCATIONS.items():
        for aname, pct in splits:
            L.append(
                f"  insert into public.expense_category_default_allocations (workspace_id, category_id, activity_id, share_pct) values "
                f"(p_workspace, {ecat(cname)}, {aid(aname)}, {pct});"
            )

    L.append("")
    L.append("  -- 6. Recurring Monthly Expense Templates (8)")
    for tname, cname, cls, amt, pm, dom, notes in RECURRING_TEMPLATES:
        L.append(
            f"  insert into public.recurring_expense_templates "
            f"(workspace_id, category_id, name, classification, default_amount, payment_method, day_of_month, notes, is_estimate_default, source_note_default) values "
            f"(p_workspace, {ecat(cname)}, {q(tname)}, '{cls}', {amt}, '{pm}', {dom}, {q(notes)}, true, {q(TAG + ' Template rutin bulanan')});"
        )

    L.append("")
    L.append("  -- 7. OCTOBER 2026 Capacities, Volumes, & 39 Operational Expenses (Total Rp80.651.000, ABC Pool Rp19.200.000)")
    for aname, _, _, cap in ACTIVITIES:
        L.append(
            f"  insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty, is_estimate, source_note) values "
            f"(p_workspace, {aid(aname)}, '2026-10-01', {cap}, true, {q(TAG + ' Kapasitas normal Okt 2026')});"
        )
    for pname, units in VOLUMES_OCT.items():
        L.append(
            f"  insert into public.production_volumes (workspace_id, product_id, period, units_produced, is_estimate, source_note) values "
            f"(p_workspace, {pid(pname)}, '2026-10-01', {units}, true, {q(TAG + ' Volume simulasi Okt 2026')});"
        )
    for tx_date, cname, cls, ename, amt, pm, notes in EXPENSES_OCT:
        src = f"{TAG} Bukti simulasi {tx_date}"
        L.append(
            "  perform public.save_expense(jsonb_build_object("
            f"'workspace_id', p_workspace, 'category_id', {ecat(cname)}, "
            f"'name', {q(ename)}, 'classification', '{cls}', 'amount', '{amt}', "
            f"'transaction_date', '{tx_date}', 'period', '2026-10-01', "
            f"'payment_method', '{pm}', 'notes', {q(notes)}, "
            f"'is_estimate', true, 'source_note', {q(src)}, 'allocation_mode', 'category_pool'));"
        )

    L.append("")
    L.append("  -- 8. Freeze 8 authoritative OCTOBER 2026 HPP snapshots via save_calculation() BEFORE Nov price updates")
    for pname, method, pct in PRICING_RULES:
        L.append(f"  perform public.save_calculation({pid(pname)}, '2026-10-01', '{method}', {pct});")
        L.append("  v_snap_count := v_snap_count + 1;")

    L.append("")
    L.append("  -- 9. Update 8 ingredients to NOVEMBER 2026 prices (auto-logs 8 append-only price_history rows -> total 21)")
    for name, _, _, _, _, _, _, oct_p, nov_p in INGREDIENTS:
        if nov_p != oct_p:
            note = f"{TAG} Penyesuaian harga supplier Nov 2026"
            L.append(
                f"  update public.ingredients set purchase_price = {nov_p}, purchased_at = '2026-11-03', "
                f"is_estimate = true, source_note = {q(note)} where {W} and name = {q(name)};"
            )

    L.append("")
    L.append("  -- 10. NOVEMBER 2026 Capacities, Volumes, & 40 Operational Expenses (Total Rp90.300.500, ABC Pool Rp20.270.000)")
    for aname, _, _, cap in ACTIVITIES:
        L.append(
            f"  insert into public.activity_capacity (workspace_id, activity_id, period, capacity_qty, is_estimate, source_note) values "
            f"(p_workspace, {aid(aname)}, '2026-11-01', {cap}, true, {q(TAG + ' Kapasitas normal Nov 2026')});"
        )
    for pname, units in VOLUMES_NOV.items():
        L.append(
            f"  insert into public.production_volumes (workspace_id, product_id, period, units_produced, is_estimate, source_note) values "
            f"(p_workspace, {pid(pname)}, '2026-11-01', {units}, true, {q(TAG + ' Volume simulasi Nov 2026')});"
        )
    for tx_date, cname, cls, ename, amt, pm, notes in EXPENSES_NOV:
        src = f"{TAG} Bukti simulasi {tx_date}"
        L.append(
            "  perform public.save_expense(jsonb_build_object("
            f"'workspace_id', p_workspace, 'category_id', {ecat(cname)}, "
            f"'name', {q(ename)}, 'classification', '{cls}', 'amount', '{amt}', "
            f"'transaction_date', '{tx_date}', 'period', '2026-11-01', "
            f"'payment_method', '{pm}', 'notes', {q(notes)}, "
            f"'is_estimate', true, 'source_note', {q(src)}, 'allocation_mode', 'category_pool'));"
        )

    L.append("")
    L.append("  -- 11. Freeze 8 authoritative NOVEMBER 2026 HPP snapshots (+1 extra revision on Es Kopi Gula Aren = 17 total)")
    for pname, method, pct in PRICING_RULES:
        L.append(f"  perform public.save_calculation({pid(pname)}, '2026-11-01', '{method}', {pct});")
        L.append("  v_snap_count := v_snap_count + 1;")
    L.append(f"  perform public.save_calculation({pid('Es Kopi Gula Aren')}, '2026-11-01', 'markup', 100);")
    L.append("  v_snap_count := v_snap_count + 1;")

    L += [
        "",
        "  return jsonb_build_object(",
        "    'workspace_id', p_workspace,",
        "    'is_demo', true,",
        "    'periods', jsonb_build_array('2026-10-01', '2026-11-01'),",
        "    'ingredients', 13,",
        "    'products', 8,",
        "    'activities', 6,",
        "    'oct_expenses', 39,",
        "    'nov_expenses', 40,",
        "    'snapshots', v_snap_count",
        "  );",
        "end $$;",
        "",
        "-- Convenience atomic creator: creates a dedicated demo workspace and seeds Oct-Nov 2026 in one transaction.",
        "create or replace function public.create_and_seed_demo_oct_nov_2026(",
        "  p_name text default 'Allamanda Kopi — Demo Okt–Nov 2026'",
        ") returns uuid",
        "language plpgsql",
        "security definer",
        "set search_path = public, pg_temp",
        "as $$",
        "declare",
        "  v_ws uuid;",
        "begin",
        "  if auth.uid() is null then",
        "    raise exception 'not authenticated';",
        "  end if;",
        "  v_ws := public.create_workspace(coalesce(nullif(btrim(p_name), ''), 'Allamanda Kopi — Demo Okt–Nov 2026'));",
        "  perform public.seed_demo_oct_nov_2026(v_ws);",
        "  return v_ws;",
        "end $$;",
        "",
    ]
    return "\n".join(L)

if __name__ == "__main__":
    sql = build_sql()
    out = pathlib.Path(__file__).resolve().parent.parent / "supabase/migrations/0009_seed_demo_oct_nov_2026.sql"
    out.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Generated {out.name}: {len(sql.splitlines())} lines, {len(sql)} bytes (verified exact totals)")
