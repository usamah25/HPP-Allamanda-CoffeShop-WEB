export type FailureKind =
  | "auth"
  | "network"
  | "validation"
  | "permission"
  | "database"
  | "storage"
  | "configuration"
  | "unknown";

export class AppFailure extends Error {
  readonly kind: FailureKind;
  readonly actionHint?: string;
  readonly code?: string;

  constructor(
    kind: FailureKind,
    message: string,
    opts?: { actionHint?: string; code?: string },
  ) {
    super(message);
    this.name = "AppFailure";
    this.kind = kind;
    this.actionHint = opts?.actionHint;
    this.code = opts?.code;
  }
}

interface RawSupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
  statusCode?: string | number;
  details?: string;
  hint?: string;
  name?: string;
}

function hintForDatabaseMessage(message: string): string | undefined {
  if (message.includes("Resep minimal")) {
    return "Buka tab Resep untuk menambahkan minimal 1 bahan baku.";
  }
  if (
    message.includes("belum dialokasikan") ||
    message.includes("tepat 100 persen")
  ) {
    return "Buka menu Biaya → Pengaturan Lanjutan untuk melengkapi alokasi biaya tepat 100%.";
  }
  if (message.includes("Kapasitas atau volume driver")) {
    return "Buka menu Biaya → Produksi Bulanan untuk mengisi kapasitas atau volume produksi periode tersebut.";
  }
  if (message.includes("Nama usaha wajib diisi")) {
    return "Masukkan nama usaha terlebih dahulu sebelum menyimpan.";
  }
  if (message.includes("Satuan dasar bahan tidak dapat diubah")) {
    return "Satuan dasar terkunci karena bahan sudah dipakai pada resep. Anda tetap dapat mengubah kemasan dalam satuan sejenis.";
  }
  if (message.includes("Riwayat harga bahan tidak boleh")) {
    return "Riwayat harga bahan bersifat permanen. Ubah harga pada data bahan untuk menambah catatan baru.";
  }
  if (
    message.includes("tidak boleh diubah") ||
    message.includes("tidak boleh dihapus")
  ) {
    return "Riwayat perhitungan bersifat permanen dan tidak dapat diubah atau dihapus. Lakukan perhitungan baru untuk menyimpan revisi.";
  }
  if (message.includes("Margin harus di bawah")) {
    return "Gunakan target profit margin di bawah 100% (mis. 20% hingga 60%).";
  }
  if (message.includes("Persentase tidak boleh negatif")) {
    return "Masukkan persentase 0% atau lebih besar.";
  }
  if (message.includes("Langkah pembulatan minimal")) {
    return "Pilih langkah pembulatan minimal Rp1 (mis. Rp1, Rp100, Rp500, atau Rp1.000).";
  }
  if (message.includes("Aktivitas tidak boleh dobel")) {
    return "Pilih aktivitas yang berbeda pada setiap baris alokasi.";
  }
  if (message.includes("Periode harus tanggal 1 bulan")) {
    return "Pilih periode bulan yang valid lalu coba kembali.";
  }
  if (message.includes("Biaya sumber daya tidak ditemukan")) {
    return "Muat ulang daftar biaya sumber daya lalu coba lagi.";
  }
  if (message.includes("dikelola dari Pengeluaran Operasional")) {
    return "Buka tab Biaya → Pengeluaran untuk mengubah atau menghapus transaksi sumbernya.";
  }
  if (message.includes("Pemilik workspace")) {
    return "Minta pemilik workspace untuk menjalankan tindakan ini.";
  }
  if (message.includes("Total alokasi default kategori")) {
    return "Sesuaikan persentase alokasi default kategori hingga tepat 100%, atau kosongkan semua baris.";
  }
  if (message.includes("Nominal pengeluaran harus lebih dari 0")) {
    return "Masukkan nominal pengeluaran yang lebih besar dari Rp0.";
  }
  if (
    message.includes("Transaksi pengeluaran tidak ditemukan") ||
    message.includes("Kategori pengeluaran tidak ditemukan")
  ) {
    return "Muat ulang daftar pengeluaran lalu coba kembali.";
  }
  return undefined;
}

export function mapAppError(error: unknown): AppFailure {
  if (error instanceof AppFailure) return error;

  const raw = (error ?? {}) as RawSupabaseLikeError;
  const msg = typeof raw.message === "string" ? raw.message.trim() : "";
  const lower = msg.toLowerCase();
  const code = typeof raw.code === "string" ? raw.code : undefined;
  const statusStr =
    raw.statusCode !== undefined
      ? String(raw.statusCode)
      : raw.status !== undefined
        ? String(raw.status)
        : undefined;

  if (
    error instanceof TypeError &&
    (lower.includes("fetch") || lower.includes("network"))
  ) {
    return new AppFailure("network", "Tidak dapat terhubung ke server.", {
      actionHint: "Periksa koneksi internet Anda lalu coba lagi.",
    });
  }

  // Storage errors
  if (
    raw.name === "StorageApiError" ||
    lower.includes("maximum allowed size") ||
    lower.includes("payload too large") ||
    (lower.includes("mime type") && lower.includes("not supported"))
  ) {
    if (
      statusStr === "413" ||
      lower.includes("maximum allowed size") ||
      lower.includes("payload too large")
    ) {
      return new AppFailure(
        "storage",
        "Ukuran foto melebihi batas maksimal server (300 KB).",
        {
          actionHint: "Pilih foto lain atau ulangi kompresi gambar.",
          code: statusStr,
        },
      );
    }
    if (lower.includes("mime type") || lower.includes("not supported")) {
      return new AppFailure("storage", "Format foto tidak didukung server.", {
        actionHint: "Gunakan gambar berformat WebP atau JPEG.",
        code: statusStr,
      });
    }
    if (statusStr === "403" || lower.includes("row-level security")) {
      return new AppFailure(
        "storage",
        "Anda tidak memiliki izin mengakses penyimpanan foto workspace ini.",
        {
          actionHint: "Pastikan sesi login dan workspace Anda aktif.",
          code: statusStr,
        },
      );
    }
    return new AppFailure(
      "storage",
      "Gagal memproses foto di penyimpanan server.",
      {
        actionHint: "Periksa koneksi internet Anda lalu coba unggah ulang foto.",
        code: statusStr,
      },
    );
  }

  // Auth errors
  if (
    raw.name === "AuthApiError" ||
    raw.name === "AuthRetryableFetchError" ||
    code === "invalid_credentials" ||
    lower.includes("invalid login credentials") ||
    code === "email_not_confirmed" ||
    lower.includes("email not confirmed")
  ) {
    if (
      code === "invalid_credentials" ||
      lower.includes("invalid login credentials")
    ) {
      return new AppFailure("auth", "Email atau kata sandi salah.", {
        actionHint: "Periksa kembali email dan kata sandi Anda.",
        code,
      });
    }
    if (
      code === "email_not_confirmed" ||
      lower.includes("email not confirmed")
    ) {
      return new AppFailure("auth", "Email akun belum terverifikasi.", {
        actionHint: "Buka email Anda untuk menyelesaikan verifikasi akun.",
        code,
      });
    }
    if (
      code === "over_email_send_rate_limit" ||
      code === "over_request_rate_limit" ||
      statusStr === "429"
    ) {
      return new AppFailure(
        "auth",
        "Terlalu banyak percobaan dalam waktu singkat.",
        {
          actionHint: "Tunggu beberapa menit lalu coba masuk kembali.",
          code: code ?? statusStr,
        },
      );
    }
    if (raw.name === "AuthRetryableFetchError" || lower.includes("fetch")) {
      return new AppFailure(
        "network",
        "Koneksi ke layanan autentikasi gagal.",
        {
          actionHint: "Periksa koneksi internet Anda lalu coba lagi.",
          code: statusStr,
        },
      );
    }
    return new AppFailure(
      "auth",
      msg ? `Gagal memproses autentikasi. (${msg})` : "Gagal memproses autentikasi.",
      { actionHint: "Periksa kredensial Anda atau coba lagi.", code: code ?? statusStr },
    );
  }

  // Postgres / PostgREST errors
  if (code === "42501") {
    return new AppFailure(
      "permission",
      "Anda tidak memiliki izin untuk melakukan tindakan ini.",
      {
        actionHint:
          "Pastikan Anda masuk dengan akun anggota workspace yang benar.",
        code,
      },
    );
  }
  if (code === "23503") {
    if (msg.includes("recipe_items")) {
      return new AppFailure(
        "validation",
        "Bahan tidak dapat dihapus karena masih digunakan pada resep.",
        {
          actionHint: "Gunakan tombol Arsipkan agar riwayat resep tetap aman.",
          code,
        },
      );
    }
    if (msg.includes("ingredient_price_history")) {
      return new AppFailure(
        "validation",
        "Bahan yang sudah memiliki riwayat harga tidak dapat dihapus permanen.",
        {
          actionHint:
            "Gunakan tombol Arsipkan agar riwayat harga tetap terjaga.",
          code,
        },
      );
    }
    return new AppFailure(
      "validation",
      "Data masih direferensikan oleh catatan lain sehingga tidak dapat dihapus.",
      {
        actionHint: "Gunakan opsi arsip atau nonaktifkan data terlebih dahulu.",
        code,
      },
    );
  }
  if (code === "23505") {
    return new AppFailure(
      "validation",
      "Data dengan nama atau kunci yang sama sudah ada.",
      {
        actionHint:
          "Gunakan nama yang berbeda atau perbarui data yang sudah ada.",
        code,
      },
    );
  }
  if (code === "23514" && msg.includes("actual_requires_source_note")) {
    return new AppFailure(
      "validation",
      "Data berstatus Aktual wajib menyertakan catatan bukti/sumber.",
      {
        actionHint:
          "Isi kolom bukti/sumber (mis. nota atau hasil ukur) atau tandai sebagai Estimasi.",
        code,
      },
    );
  }
  if (code === "23514" && msg.includes("not_blank")) {
    return new AppFailure("validation", "Nama atau label tidak boleh kosong.", {
      actionHint: "Isi kolom teks wajib sebelum menyimpan.",
      code,
    });
  }
  if (lower.includes("not authenticated")) {
    return new AppFailure("auth", "Sesi login Anda telah berakhir.", {
      actionHint: "Silakan masuk kembali untuk melanjutkan.",
      code,
    });
  }

  const hint = hintForDatabaseMessage(msg);
  if (hint || code === "P0001") {
    return new AppFailure(
      "validation",
      msg || "Data belum lengkap atau tidak valid.",
      { actionHint: hint, code },
    );
  }

  if (code || msg) {
    return new AppFailure(
      "database",
      msg || "Permintaan ke database gagal diproses.",
      {
        actionHint: "Periksa kembali data yang dimasukkan lalu coba lagi.",
        code,
      },
    );
  }

  return new AppFailure("unknown", "Terjadi kendala yang tidak terduga.", {
    actionHint: "Silakan coba kembali beberapa saat lagi.",
  });
}
