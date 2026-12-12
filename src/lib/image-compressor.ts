import imageCompression from "browser-image-compression";
import { AppFailure } from "./errors";

export interface CompressedUploadImage {
  file: File;
  contentType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
  sizeBytes: number;
}

const MAX_UPLOAD_BYTES = 290 * 1024; // strictly under Supabase 300 KB bucket limit

/**
 * Compresses user-selected photos in the browser to <= 200 KB (max 290 KB guard)
 * in WebP (fallback JPEG) to satisfy private bucket 300 KB + MIME policies.
 */
export async function compressImageForUpload(
  file: File,
): Promise<CompressedUploadImage> {
  try {
    const webp = await imageCompression(file, {
      maxSizeMB: 0.19,
      maxWidthOrHeight: 1200,
      useWebWorker: true,
      fileType: "image/webp",
      initialQuality: 0.82,
    });
    if (webp.size <= MAX_UPLOAD_BYTES && webp.type === "image/webp") {
      return {
        file: webp,
        contentType: "image/webp",
        extension: "webp",
        sizeBytes: webp.size,
      };
    }
  } catch {
    // Fallback to JPEG if browser canvas WebP encoding is unavailable
  }

  try {
    const jpeg = await imageCompression(file, {
      maxSizeMB: 0.18,
      maxWidthOrHeight: 1080,
      useWebWorker: true,
      fileType: "image/jpeg",
      initialQuality: 0.78,
    });
    if (jpeg.size > MAX_UPLOAD_BYTES) {
      throw new AppFailure(
        "storage",
        "Ukuran foto masih melebihi batas maksimal 300 KB setelah dikompresi.",
        { actionHint: "Pilih foto dengan resolusi lebih kecil." },
      );
    }
    return {
      file: jpeg,
      contentType: "image/jpeg",
      extension: "jpg",
      sizeBytes: jpeg.size,
    };
  } catch (error) {
    if (error instanceof AppFailure) throw error;
    throw new AppFailure("storage", "Gagal mengompresi foto sebelum diunggah.", {
      actionHint: "Gunakan gambar berformat JPEG, PNG, atau WebP yang valid.",
    });
  }
}
