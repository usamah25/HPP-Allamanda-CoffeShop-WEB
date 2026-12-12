"""Builds the Excel data-collection + independent-verification workbook.
   python3 tools/build_template.py          -> blank template + filled FX-01 example
The workbook is a THIRD, independent implementation of docs/02 (Excel formulas)."""
import sys, pathlib
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.utils import get_column_letter as L
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from fixtures import FX01
from abc_reference import hpp

F = "Arial"
INP = dict(font=Font(name=F, size=10, color="0000FF"), fill=PatternFill("solid", fgColor="FFF4CC"))
FRM = Font(name=F, size=10, color="000000")
HDR_FILL, HDR_FONT = PatternFill("solid", fgColor="111111"), Font(name=F, size=10, bold=True, color="FFFFFF")
TTL = Font(name=F, size=14, bold=True, color="F26A1B")
NOTE = Font(name=F, size=9, italic=True, color="666666")
thin = Side(style="thin", color="DDDDDD"); BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
RP, RP2, PCT, PCT2, QTY = '#,##0;(#,##0);-', '#,##0.00;(#,##0.00);-', '0.0%;-0.0%;-', '0.00', '#,##0.####'
R = dict(bahan=(5, 44), menu=(5, 44), resep=(5, 204), akt=(5, 16), sd=(5, 24), alok=(5, 84), pem=(5, 124))
rng = lambda sh, col, key: f"{sh}!${col}${R[key][0]}:${col}${R[key][1]}"

def title(ws, text, sub):
    ws["A1"] = text; ws["A1"].font = TTL
    ws["A2"] = sub; ws["A2"].font = NOTE

def header(ws, row, names, widths):
    for i, (n, w) in enumerate(zip(names, widths), 1):
        c = ws.cell(row=row, column=i, value=n)
        c.font, c.fill, c.border = HDR_FONT, HDR_FILL, BORDER
        c.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
        ws.column_dimensions[L(i)].width = w
    ws.row_dimensions[row].height = 42
    ws.freeze_panes = ws.cell(row=row + 1, column=2)

def style_range(ws, key, cols_inp, cols_frm, fmts):
    a, b = R[key]
    for r in range(a, b + 1):
        for c in range(1, ws.max_column + 1):
            ws.cell(row=r, column=c).border = BORDER
        for c in cols_inp:
            cell = ws.cell(row=r, column=c); cell.font, cell.fill = INP["font"], INP["fill"]
            if c in fmts: cell.number_format = fmts[c]
        for c in cols_frm:
            cell = ws.cell(row=r, column=c); cell.font = FRM
            if c in fmts: cell.number_format = fmts[c]

def dv_list(ws, formula, rngtxt):
    dv = DataValidation(type="list", formula1=formula, allow_blank=True, showErrorMessage=True,
                        errorTitle="Pilihan tidak valid", error="Pilih dari daftar (isi dulu sheet asalnya).")
    ws.add_data_validation(dv); dv.add(rngtxt)

def flag(ws, rngtxt, first):
    ws.conditional_formatting.add(rngtxt, FormulaRule(
        formula=[f'AND({first}<>"",{first}<>"OK",{first}<>"SEIMBANG",{first}<>"COCOK",{first}<>"DEKAT")'],
        fill=PatternFill("solid", bgColor="F8CBAD"), font=Font(name=F, bold=True, color="9C0006")))

def build(path, data=None, mode="capacity", step=1):
    wb = Workbook(); wb.remove(wb.active)
    P = wb.create_sheet("Petunjuk"); S = wb.create_sheet("Pengaturan")
    B = wb.create_sheet("Bahan"); M = wb.create_sheet("Menu"); Rs = wb.create_sheet("Resep")
    A = wb.create_sheet("Aktivitas"); SD = wb.create_sheet("SumberDaya"); AL = wb.create_sheet("Alokasi")
    PM = wb.create_sheet("Pemakaian"); H = wb.create_sheet("HasilHPP"); RK = wb.create_sheet("Rekonsiliasi"); V = wb.create_sheet("Validasi")

    # ---------------- Pengaturan
    title(S, "Pengaturan", "Sel biru berlatar kuning = isi sendiri.")
    S.column_dimensions["A"].width = 34; S.column_dimensions["B"].width = 28; S.column_dimensions["C"].width = 70
    rows = [("Nama usaha", "Allamanda Kopi Bintaro", None, "Teks bebas"),
            ("Periode (tanggal 1 bulan)", __import__("datetime").date(2026, 11, 1), "yyyy-mm-dd", "Semua biaya dan volume di file ini untuk SATU bulan ini"),
            ("Mode tarif", mode, None, "capacity = biaya aktivitas ÷ kapasitas driver (sesuai PRD). absorb_all = biaya aktivitas ÷ driver terpakai (semua biaya terserap menu)"),
            ("Pembulatan harga jual (kelipatan)", step, "#,##0", "1 = rupiah, 100 / 500 / 1000. Pembulatan selalu ke atas")]
    for i, (k, v, fmt, n) in enumerate(rows, 4):
        S.cell(row=i, column=1, value=k).font = Font(name=F, size=10, bold=True)
        c = S.cell(row=i, column=2, value=v); c.font, c.fill, c.border = INP["font"], INP["fill"], BORDER
        if fmt: c.number_format = fmt
        S.cell(row=i, column=3, value=n).font = NOTE
    dv_list(S, '"capacity,absorb_all"', "B6")

    # ---------------- Bahan
    title(B, "Bahan baku langsung", "Satu baris per bahan. Harga per satuan dasar dihitung otomatis. Kemasan langsung (cup, tutup, sedotan) = bahan dengan satuan pcs.")
    header(B, 4, ["Nama bahan", "Satuan dasar", "Harga beli (Rp)", "Isi kemasan (dalam satuan dasar)", "Susut (%)", "Harga per satuan dasar (Rp)", "Bukti / sumber (nota, tanggal)"], [26, 12, 16, 20, 11, 20, 38])
    style_range(B, "bahan", [1, 2, 3, 4, 5, 7], [6], {3: RP, 4: QTY, 5: PCT, 6: '#,##0.0000'})
    for r in range(5, 45):
        B.cell(row=r, column=6, value=f'=IF(AND(ISNUMBER(C{r}),ISNUMBER(D{r}),D{r}>0),C{r}/D{r},"")')
    dv_list(B, '"g,ml,pcs"', "B5:B44")
    # ---------------- Menu
    title(M, "Daftar menu", "Hasil per resep: 1 untuk satu gelas; 10 bila satu resep menghasilkan 10 gelas. Volume = jumlah unit yang dibuat pada periode ini.")
    header(M, 4, ["Nama menu", "Hasil per resep (unit)", "Metode harga", "Persentase target (%)", "Volume produksi bulan ini (unit)"], [28, 16, 14, 16, 20])
    style_range(M, "menu", [1, 2, 3, 4, 5], [], {2: QTY, 4: PCT2, 5: '#,##0'})
    dv_list(M, '"markup,margin"', "C5:C44")
    # ---------------- Resep
    title(Rs, "Resep per menu", "Satu baris per bahan di sebuah menu. Takaran dalam satuan dasar bahan (g / ml / pcs).")
    header(Rs, 4, ["Menu", "Bahan", "Takaran (satuan dasar)", "Satuan", "Biaya bahan (Rp) termasuk susut"], [28, 26, 16, 10, 22])
    style_range(Rs, "resep", [1, 2, 3], [4, 5], {3: QTY, 5: RP2})
    for r in range(5, 205):
        Rs.cell(row=r, column=4, value=f'=IF(B{r}="","",IFERROR(INDEX({rng("Bahan","B","bahan")},MATCH(B{r},{rng("Bahan","A","bahan")},0)),"CEK"))')
        Rs.cell(row=r, column=5, value=f'=IF(B{r}="","",IFERROR(C{r}/(1-INDEX({rng("Bahan","E","bahan")},MATCH(B{r},{rng("Bahan","A","bahan")},0)))*INDEX({rng("Bahan","F","bahan")},MATCH(B{r},{rng("Bahan","A","bahan")},0)),"CEK"))')
    dv_list(Rs, "=" + rng("Menu", "A", "menu"), "A5:A204"); dv_list(Rs, "=" + rng("Bahan", "A", "bahan"), "B5:B204")
    # ---------------- Aktivitas
    title(A, "Aktivitas dan cost driver", "Jenis: labor = aktivitas tenaga kerja, overhead = lainnya. Kolom abu/hitam dihitung otomatis.")
    header(A, 4, ["Aktivitas", "Jenis", "Nama cost driver", "Kapasitas driver per bulan", "Pool biaya aktivitas (Rp)", "Driver terpakai bulan ini", "Tarif per driver (Rp)", "Biaya terserap menu (Rp)", "Kapasitas menganggur (Rp)", "Utilisasi kapasitas", "Cara ukur / bukti"], [26, 11, 18, 16, 18, 16, 16, 18, 18, 12, 34])
    style_range(A, "akt", [1, 2, 3, 4, 11], [5, 6, 7, 8, 9, 10], {4: QTY, 5: RP, 6: QTY, 7: RP2, 8: RP, 9: RP, 10: PCT})
    for r in range(5, 17):
        A.cell(row=r, column=5, value=f'=IF(A{r}="","",SUMIFS({rng("Alokasi","D","alok")},{rng("Alokasi","B","alok")},A{r}))')
        A.cell(row=r, column=6, value=f'=IF(A{r}="","",SUMIFS({rng("Pemakaian","F","pem")},{rng("Pemakaian","B","pem")},A{r}))')
        A.cell(row=r, column=7, value=f'=IF(A{r}="","",IF(Pengaturan!$B$6="absorb_all",IF(F{r}>0,E{r}/F{r},""),IF(AND(ISNUMBER(D{r}),D{r}>0),E{r}/D{r},"")))')
        A.cell(row=r, column=8, value=f'=IF(A{r}="","",IF(ISNUMBER(G{r}),G{r}*F{r},0))')
        A.cell(row=r, column=9, value=f'=IF(A{r}="","",E{r}-H{r})')
        A.cell(row=r, column=10, value=f'=IF(A{r}="","",IF(AND(ISNUMBER(D{r}),D{r}>0),F{r}/D{r},""))')
    dv_list(A, '"labor,overhead"', "B5:B16")
    # ---------------- Sumber daya
    title(SD, "Biaya sumber daya per bulan", "Listrik, gaji, sewa, penyusutan, dll. Jangan memasukkan biaya yang sudah ada di resep (hindari hitung ganda).")
    header(SD, 4, ["Biaya sumber daya", "Jumlah per bulan (Rp)", "Total alokasi (%)", "Total alokasi (Rp)", "Status", "Bukti (tagihan, slip, kontrak)"], [28, 20, 14, 18, 22, 36])
    style_range(SD, "sd", [1, 2, 6], [3, 4, 5], {2: RP, 3: PCT2, 4: RP})
    for r in range(5, 25):
        SD.cell(row=r, column=3, value=f'=IF(A{r}="","",SUMIFS({rng("Alokasi","C","alok")},{rng("Alokasi","A","alok")},A{r}))')
        SD.cell(row=r, column=4, value=f'=IF(A{r}="","",SUMIFS({rng("Alokasi","D","alok")},{rng("Alokasi","A","alok")},A{r}))')
        SD.cell(row=r, column=5, value=f'=IF(A{r}="","",IF(ABS(C{r}-100)<0.000001,"OK","ALOKASI BUKAN 100%"))')
    flag(SD, "E5:E24", "E5")
    # ---------------- Alokasi
    title(AL, "Alokasi biaya sumber daya ke aktivitas (tahap 1)", "Satu baris = satu biaya ke satu aktivitas. Persentase seluruh baris sebuah biaya harus TEPAT 100.")
    header(AL, 4, ["Biaya sumber daya", "Aktivitas", "Persentase (%)", "Rupiah teralokasi", "Status"], [28, 26, 14, 18, 22])
    style_range(AL, "alok", [1, 2, 3], [4, 5], {3: PCT2, 4: RP})
    for r in range(5, 85):
        AL.cell(row=r, column=4, value=f'=IF(A{r}="","",IFERROR(INDEX({rng("SumberDaya","B","sd")},MATCH(A{r},{rng("SumberDaya","A","sd")},0))*C{r}/100,"CEK"))')
        AL.cell(row=r, column=5, value=f'=IF(B{r}="","",IF(COUNTIF({rng("Aktivitas","A","akt")},B{r})>0,"OK","AKTIVITAS TIDAK ADA"))')
    dv_list(AL, "=" + rng("SumberDaya", "A", "sd"), "A5:A84"); dv_list(AL, "=" + rng("Aktivitas", "A", "akt"), "B5:B84")
    flag(AL, "E5:E84", "E5")
    # ---------------- Pemakaian
    title(PM, "Pemakaian aktivitas per menu (tahap 2)", "Berapa unit cost driver yang dipakai SATU resep (batch) menu. Ukur (stopwatch, hitungan shot); jangan menebak.")
    header(PM, 4, ["Menu", "Aktivitas", "Driver per resep", "Hasil per resep", "Volume bulan ini", "Driver terpakai bulan ini", "Tarif aktivitas (Rp)", "Biaya aktivitas per resep (Rp)", "Jenis", "Cara ukur / bukti"], [28, 26, 14, 12, 14, 16, 16, 20, 11, 34])
    style_range(PM, "pem", [1, 2, 3, 10], [4, 5, 6, 7, 8, 9], {3: QTY, 4: QTY, 5: '#,##0', 6: QTY, 7: RP2, 8: RP2})
    for r in range(5, 125):
        PM.cell(row=r, column=4, value=f'=IF(A{r}="","",IFERROR(INDEX({rng("Menu","B","menu")},MATCH(A{r},{rng("Menu","A","menu")},0)),"CEK"))')
        PM.cell(row=r, column=5, value=f'=IF(A{r}="","",IFERROR(INDEX({rng("Menu","E","menu")},MATCH(A{r},{rng("Menu","A","menu")},0)),"CEK"))')
        PM.cell(row=r, column=6, value=f'=IF(A{r}="","",IFERROR(C{r}*E{r}/D{r},"CEK"))')
        PM.cell(row=r, column=7, value=f'=IF(B{r}="","",IFERROR(INDEX({rng("Aktivitas","G","akt")},MATCH(B{r},{rng("Aktivitas","A","akt")},0)),"CEK"))')
        PM.cell(row=r, column=8, value=f'=IF(A{r}="","",IF(ISNUMBER(G{r}),C{r}*G{r},"TARIF KOSONG"))')
        PM.cell(row=r, column=9, value=f'=IF(B{r}="","",IFERROR(INDEX({rng("Aktivitas","B","akt")},MATCH(B{r},{rng("Aktivitas","A","akt")},0)),"CEK"))')
    dv_list(PM, "=" + rng("Menu", "A", "menu"), "A5:A124"); dv_list(PM, "=" + rng("Aktivitas", "A", "akt"), "B5:B124")
    # ---------------- HasilHPP
    title(H, "Hasil HPP per menu (perhitungan independen)", "Semua kolom otomatis. Status selain OK = data belum lengkap; hasil tidak boleh dipakai.")
    header(H, 4, ["Menu", "Bahan baku per resep (Rp)", "Tenaga kerja per resep (Rp)", "Overhead per resep (Rp)", "HPP per resep (Rp)", "HPP per unit (Rp)", "Metode harga", "Persentase (%)", "Harga mentah (Rp)", "Harga jual disarankan (Rp)", "Laba per unit (Rp)", "Margin aktual", "Status data"], [26, 16, 16, 16, 16, 16, 11, 11, 16, 18, 14, 11, 24])
    for r in range(5, 45):
        for c in range(1, 14): H.cell(row=r, column=c).border = BORDER; H.cell(row=r, column=c).font = FRM
        f = {1: f'=IF(Menu!A{r}="","",Menu!A{r})',
             2: f'=IF(A{r}="","",SUMIFS({rng("Resep","E","resep")},{rng("Resep","A","resep")},A{r}))',
             3: f'=IF(A{r}="","",SUMIFS({rng("Pemakaian","H","pem")},{rng("Pemakaian","A","pem")},A{r},{rng("Pemakaian","I","pem")},"labor"))',
             4: f'=IF(A{r}="","",SUMIFS({rng("Pemakaian","H","pem")},{rng("Pemakaian","A","pem")},A{r},{rng("Pemakaian","I","pem")},"overhead"))',
             5: f'=IF(A{r}="","",B{r}+C{r}+D{r})',
             6: f'=IF(A{r}="","",IF(AND(ISNUMBER(Menu!B{r}),Menu!B{r}>0),E{r}/Menu!B{r},"CEK"))',
             7: f'=IF(A{r}="","",Menu!C{r})', 8: f'=IF(A{r}="","",Menu!D{r})',
             9: f'=IF(A{r}="","",IF(NOT(ISNUMBER(F{r})),"CEK",IF(G{r}="markup",F{r}*(1+H{r}/100),IF(AND(G{r}="margin",H{r}>=0,H{r}<100),F{r}/(1-H{r}/100),"CEK"))))',
             10: f'=IF(A{r}="","",IF(ISNUMBER(I{r}),ROUNDUP(ROUND(I{r}/Pengaturan!$B$7,6),0)*Pengaturan!$B$7,"CEK"))',
             11: f'=IF(A{r}="","",IF(AND(ISNUMBER(J{r}),ISNUMBER(F{r})),J{r}-F{r},""))',
             12: f'=IF(A{r}="","",IF(AND(ISNUMBER(J{r}),ISNUMBER(F{r}),J{r}>0),(J{r}-F{r})/J{r},""))',
             13: f'=IF(A{r}="","",IF(COUNTIF({rng("Resep","A","resep")},A{r})=0,"RESEP KOSONG",IF(COUNTIFS({rng("Resep","A","resep")},A{r},{rng("Resep","E","resep")},"CEK*")>0,"CEK BAHAN",IF(COUNTIFS({rng("Pemakaian","A","pem")},A{r},{rng("Pemakaian","H","pem")},"TARIF*")>0,"TARIF AKTIVITAS KOSONG",IF(COUNTIFS({rng("Pemakaian","A","pem")},A{r},{rng("Pemakaian","F","pem")},"CEK*")>0,"CEK PEMAKAIAN",IF(NOT(ISNUMBER(J{r})),"CEK HARGA","OK"))))))'}
        for c, v in f.items(): H.cell(row=r, column=c, value=v)
        for c, fm in {2: RP2, 3: RP2, 4: RP2, 5: RP2, 6: RP2, 8: PCT2, 9: RP2, 10: RP, 11: RP2, 12: PCT}.items(): H.cell(row=r, column=c).number_format = fm
    flag(H, "M5:M44", "M5")
    H.freeze_panes = "B5"
    # ---------------- Rekonsiliasi
    title(RK, "Rekonsiliasi aliran biaya", "Setiap rupiah biaya sumber daya harus terserap oleh menu atau tercatat sebagai kapasitas menganggur.")
    RK.column_dimensions["A"].width = 44; RK.column_dimensions["B"].width = 20
    for c in "CDEF": RK.column_dimensions[c].width = 22
    items = [("Total biaya sumber daya", f'=SUM({rng("SumberDaya","B","sd")})', RP), ("Dialokasikan ke aktivitas", f'=SUM({rng("Aktivitas","E","akt")})', RP),
             ("Tidak teralokasi", "=B4-B5", RP), ("Terserap oleh menu", f'=SUM({rng("Aktivitas","H","akt")})', RP),
             ("Kapasitas menganggur", f'=SUM({rng("Aktivitas","I","akt")})', RP), ("Cek: terserap + menganggur − dialokasikan", "=B7+B8-B5", RP2),
             ("Persen menganggur dari pool", "=IF(B5>0,B8/B5,0)", PCT),
             ("Status", '=IF(AND(ABS(B6)<0.005,ABS(B9)<0.005),"SEIMBANG","TIDAK SEIMBANG")', None)]
    for i, (k, f, fm) in enumerate(items, 4):
        RK.cell(row=i, column=1, value=k).font = Font(name=F, size=10, bold=True)
        c = RK.cell(row=i, column=2, value=f); c.font = FRM; c.border = BORDER
        if fm: c.number_format = fm
    flag(RK, "B11", "B11")
    RK["A13"] = "ABC vs bagi rata (biaya non-bahan per unit). Bandingkan paling adil pada mode absorb_all."; RK["A13"].font = Font(name=F, size=10, bold=True)
    for i, n in enumerate(["Menu", "Volume (unit)", "ABC: tenaga kerja + overhead per unit", "Bagi rata per unit", "Selisih (bagi rata − ABC)", "Selisih terhadap ABC"], 1):
        c = RK.cell(row=14, column=i, value=n); c.font, c.fill, c.border = HDR_FONT, HDR_FILL, BORDER; c.alignment = Alignment(wrap_text=True, horizontal="center")
    RK.row_dimensions[14].height = 42
    for k in range(40):
        r, hr = 15 + k, 5 + k
        vals = [f'=IF(HasilHPP!A{hr}="","",HasilHPP!A{hr})', f'=IF(A{r}="","",Menu!E{hr})',
                f'=IF(A{r}="","",IF(AND(ISNUMBER(Menu!B{hr}),Menu!B{hr}>0),(HasilHPP!C{hr}+HasilHPP!D{hr})/Menu!B{hr},""))',
                f'=IF(A{r}="","",IF(SUM(Menu!$E$5:$E$44)>0,$B$5/SUM(Menu!$E$5:$E$44),""))',
                f'=IF(OR(A{r}="",NOT(ISNUMBER(C{r})),NOT(ISNUMBER(D{r}))),"",D{r}-C{r})',
                f'=IF(OR(A{r}="",NOT(ISNUMBER(E{r})),NOT(ISNUMBER(C{r}))),"",IF(C{r}<>0,E{r}/C{r},""))']
        for c, v in enumerate(vals, 1):
            cell = RK.cell(row=r, column=c, value=v); cell.font = FRM; cell.border = BORDER
            cell.number_format = {2: '#,##0', 3: RP2, 4: RP2, 5: RP2, 6: PCT}.get(c, "General")
    # ---------------- Validasi
    title(V, "Validasi: template ini vs aplikasi vs persetujuan pemilik", "Tempel HPP per unit dari aplikasi di kolom C. COCOK = selisih ≤ Rp1; DEKAT = selisih ≤ 1%; selain itu BEDA (cari penyebabnya, catat di Catatan).")
    header(V, 4, ["Menu", "HPP per unit (template ini)", "HPP per unit (hasil aplikasi)", "Selisih (Rp)", "Selisih (%)", "Status", "Disetujui pemilik (Ya/Tidak)", "Catatan penyebab selisih"], [28, 20, 20, 14, 12, 12, 18, 44])
    for r in range(5, 45):
        for c in range(1, 9): V.cell(row=r, column=c).border = BORDER; V.cell(row=r, column=c).font = FRM
        for c in (3, 7, 8): V.cell(row=r, column=c).font, V.cell(row=r, column=c).fill = INP["font"], INP["fill"]
        V.cell(row=r, column=1, value=f'=IF(HasilHPP!A{r}="","",HasilHPP!A{r})')
        V.cell(row=r, column=2, value=f'=IF(A{r}="","",IF(ISNUMBER(HasilHPP!F{r}),HasilHPP!F{r},""))')
        V.cell(row=r, column=4, value=f'=IF(OR(A{r}="",NOT(ISNUMBER(B{r})),NOT(ISNUMBER(C{r}))),"",C{r}-B{r})')
        V.cell(row=r, column=5, value=f'=IF(OR(D{r}="",NOT(ISNUMBER(B{r}))),"",IF(B{r}<>0,D{r}/B{r},""))')
        V.cell(row=r, column=6, value=f'=IF(D{r}="","",IF(ABS(D{r})<=1,"COCOK",IF(ABS(E{r})<=0.01,"DEKAT","BEDA")))')
        for c, fm in {2: RP2, 3: RP2, 4: RP2, 5: '0.00%;-0.00%;-'}.items(): V.cell(row=r, column=c).number_format = fm
    dv_list(V, '"Ya,Tidak"', "G5:G44"); flag(V, "F5:F44", "F5")
    V["J4"] = "Ringkasan"; V["J4"].font = Font(name=F, size=10, bold=True)
    summ = [("Menu diuji", '=COUNT(C5:C44)', '0'), ("COCOK (≤ Rp1)", '=COUNTIF(F5:F44,"COCOK")', '0'), ("COCOK atau DEKAT (≤ 1%)", '=COUNTIF(F5:F44,"COCOK")+COUNTIF(F5:F44,"DEKAT")', '0'),
            ("Persen COCOK", '=IF(K5>0,K6/K5,0)', '0.0%'), ("Persen COCOK atau DEKAT", '=IF(K5>0,K7/K5,0)', '0.0%'), ("Disetujui pemilik", '=COUNTIF(G5:G44,"Ya")', '0'),
            ("Target penerimaan", "≥ 95% COCOK/DEKAT (ideal ≥ 99%)", None)]
    V.column_dimensions["I"].width = 4; V.column_dimensions["J"].width = 28; V.column_dimensions["K"].width = 32
    for i, (k, f, fm) in enumerate(summ, 5):
        V.cell(row=i, column=10, value=k).font = FRM; c = V.cell(row=i, column=11, value=f); c.font = FRM
        if fm: c.number_format = fm

    # ---------------- Petunjuk
    title(P, "Allamanda HPP — Template pengumpulan data dan verifikasi", "Dua fungsi: (1) mengumpulkan data dari klien, (2) menghitung HPP ABC secara independen untuk memeriksa aplikasi.")
    P.column_dimensions["A"].width = 6; P.column_dimensions["B"].width = 34; P.column_dimensions["C"].width = 90
    lines = [("LEGENDA", "", ""), ("", "Sel biru berlatar kuning", "ISI sendiri."), ("", "Sel hitam", "Rumus otomatis, jangan diubah."), ("", "Merah", "Status data tidak lengkap atau tidak seimbang; hasil jangan dipakai sebelum diperbaiki."), ("", "", ""),
             ("URUTAN PENGISIAN", "", ""),
             ("1", "Pengaturan", "Periode (satu bulan), mode tarif, pembulatan harga."),
             ("2", "Bahan", "Semua bahan: harga beli dari nota, isi kemasan, susut. Cup/tutup/sedotan = bahan satuan pcs."),
             ("3", "Menu", "Daftar menu, hasil per resep, metode dan persen harga, volume produksi bulan ini (dari catatan penjualan/produksi)."),
             ("4", "Resep", "Takaran tiap bahan per menu (timbang, bukan perkiraan)."),
             ("5", "Aktivitas", "Aktivitas (persiapan, mesin, pembuatan, pengemasan), jenis, nama driver, kapasitas driver per bulan."),
             ("6", "SumberDaya", "Biaya bulanan: listrik, gaji, sewa, penyusutan, dll dengan bukti (tagihan, slip)."),
             ("7", "Alokasi", "Bagi tiap biaya ke aktivitas dengan persentase. Total tiap biaya harus TEPAT 100."),
             ("8", "Pemakaian", "Driver yang dipakai satu resep tiap menu (stopwatch, hitungan shot)."),
             ("9", "HasilHPP / Rekonsiliasi", "Baca hasil. Semua status harus OK dan Rekonsiliasi SEIMBANG."),
             ("10", "Validasi", "Tempel HPP dari aplikasi, bandingkan, minta pemilik menyetujui."), ("", "", ""),
             ("ATURAN PENTING", "", ""),
             ("•", "Tanpa hitung ganda", "Satu biaya hanya di satu tempat: bahan di Bahan/Resep; gaji, listrik, sewa di SumberDaya."),
             ("•", "Satu bulan, satu file", "Biaya, kapasitas, dan volume harus periode yang sama."),
             ("•", "Ukur, jangan menebak", "Pemakaian driver, susut, dan kapasitas adalah sumber galat terbesar. Tulis cara ukur di kolom bukti."),
             ("•", "Satuan dasar", "g, ml, atau pcs. Rp80.000 untuk 1 liter susu → isi kemasan 1000 (ml)."), ("", "", ""),
             ("CONTOH PENGISIAN (jangan diketik di sheet; hanya ilustrasi)", "", ""),
             ("", "Bahan", "Kopi biji | g | 300000 | 1000 | 0% | (otomatis 300) | Nota Toko X, 3 Nov"),
             ("", "Menu", "Es Kopi Gula Aren | 1 | markup | 25 | 3000"),
             ("", "Resep", "Es Kopi Gula Aren | Kopi biji | 18"),
             ("", "Aktivitas", "Mesin kopi | overhead | shot espresso | 8000"),
             ("", "SumberDaya", "Listrik | 1500000 | tagihan PLN Okt"),
             ("", "Alokasi", "Listrik | Mesin kopi | 80   (baris berikut: Listrik | Persiapan bahan | 10, Listrik | Pengemasan | 10)"),
             ("", "Pemakaian", "Es Kopi Gula Aren | Mesin kopi | 1 | diukur 10 gelas"), ("", "", ""),
             ("CATATAN", "", ""),
             ("", "Kapasitas", "Template memuat sampai 40 bahan/menu, 200 baris resep, 12 aktivitas, 20 biaya sumber daya, 80 baris alokasi, 120 baris pemakaian."),
             ("", "Hak cipta data", "Angka di file Contoh_FX01 adalah data ILUSTRASI, bukan data Allamanda.")]
    for i, (a, b, c) in enumerate(lines, 4):
        for col, v in zip("ABC", (a, b, c)):
            cell = P[f"{col}{i}"]; cell.value = v or None
            cell.font = Font(name=F, size=10, bold=(col == "A" and len(str(a)) > 3) or (col == "B" and a in ("1","2","3","4","5","6","7","8","9","10")))
            cell.alignment = Alignment(wrap_text=True, vertical="top")
        if a.isupper() or a.startswith("CONTOH") : P[f"A{i}"].font = Font(name=F, size=10, bold=True, color="F26A1B")
    P["B5"].font = INP["font"]; P["B5"].fill = INP["fill"]

    # ---------------- fill data
    if data:
        UNIT = {"Kopi": "g", "Gula aren": "g", "Es batu": "g", "Susu": "ml", "Air mineral": "ml", "Sirup karamel": "ml"}
        for i, (n, ing) in enumerate(data["ingredients"].items(), 5):
            for c, v in enumerate([n, UNIT[n], float(ing["price"]), float(ing["pack_qty_base"]), float(ing.get("waste_pct", 0))], 1): B.cell(row=i, column=c, value=v)
            B.cell(row=i, column=7, value="Data ilustrasi FX-01")
        for i, (n, p) in enumerate(data["products"].items(), 5):
            vol = [float(v["units"]) for v in data["volumes"] if v["product"] == n][0]
            for c, v in enumerate([n, float(p["yield_qty"]), "markup", 80, vol], 1): M.cell(row=i, column=c, value=v)
        for i, r in enumerate(data["recipe"], 5):
            for c, v in enumerate([r["product"], r["ingredient"], float(r["qty_base"])], 1): Rs.cell(row=i, column=c, value=v)
        for i, (n, a) in enumerate(data["activities"].items(), 5):
            for c, v in enumerate([n, a["cost_class"], a["driver"], float(data["capacity"][n]) if n in data["capacity"] else None], 1): A.cell(row=i, column=c, value=v)
        for i, r in enumerate(data["resource_costs"], 5):
            SD.cell(row=i, column=1, value=r["name"]); SD.cell(row=i, column=2, value=float(r["amount"])); SD.cell(row=i, column=6, value="Data ilustrasi FX-01")
        for i, a in enumerate(data["allocations"], 5):
            for c, v in enumerate([a["resource"], a["activity"], float(a["share_pct"])], 1): AL.cell(row=i, column=c, value=v)
        for i, u in enumerate(data["usage"], 5):
            for c, v in enumerate([u["product"], u["activity"], float(u["driver_qty_per_batch"])], 1): PM.cell(row=i, column=c, value=v)
            PM.cell(row=i, column=10, value="Data ilustrasi FX-01")
        for i, p in enumerate(data["products"], 5):
            try: V.cell(row=i, column=3, value=round(float(hpp(data, p, mode)["unit"]), 4))   # example "app result"
            except (ValueError, KeyError, ZeroDivisionError): pass   # oracle refuses incomplete data, exactly like the database
    for ws in wb.worksheets:
        ws.sheet_view.showGridLines = False
        ws.sheet_properties.tabColor = "F26A1B" if ws.title in ("Petunjuk", "Pengaturan") else ("111111" if ws.title in ("HasilHPP", "Rekonsiliasi", "Validasi") else "BBBBBB")
    wb.save(path)

if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    build(out / "Allamanda_HPP_Template_Pengumpulan_Data.xlsx")
    build(out / "Allamanda_HPP_Contoh_FX01_Terisi.xlsx", FX01)
    print("built")
