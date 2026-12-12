import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Allamanda HPP",
    short_name: "Allamanda HPP",
    description:
      "Aplikasi perhitungan HPP dan rekomendasi harga jual Allamanda Kopi Bintaro.",
    start_url: "/beranda",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#F26A1B",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
