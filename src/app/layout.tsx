import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers";
import "./globals.css";

const outfit = localFont({
  src: [
    {
      path: "../../public/fonts/Outfit-Regular.ttf",
      weight: "300",
      style: "normal",
    },
    {
      path: "../../public/fonts/Outfit-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/Outfit-Medium.ttf",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../public/fonts/Outfit-SemiBold.ttf",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Allamanda HPP",
  description:
    "Aplikasi perhitungan Harga Pokok Produksi (HPP) dan rekomendasi harga jual Allamanda Kopi Bintaro.",
  applicationName: "Allamanda HPP",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Allamanda HPP",
  },
};

export const viewport: Viewport = {
  themeColor: "#F26A1B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${outfit.variable} h-full antialiased`}>
      <body className="min-h-full bg-background font-sans text-ink">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
