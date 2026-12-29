import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ShareSetup } from "@/components/ShareSetup";

// Served from our own site, so the page never waits for Google Fonts
const inter = localFont({ src: "../fonts/inter-latin-wght-normal.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const outfit = localFont({ src: "../fonts/outfit-latin-wght-normal.woff2", weight: "100 900", variable: "--font-outfit", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Xero · Scan. Print. Go.", template: "%s · Xero" },
  description:
    "Print from your phone at any xerox shop. Scan the shop's QR, add files, pay, get your queue number. Files auto-delete after printing.",
  metadataBase: new URL("https://xero.fndora.com"),
  manifest: "/manifest.webmanifest",
  applicationName: "Xero",
};

export const viewport: Viewport = {
  themeColor: "#0f1729",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${outfit.variable}`}>
      <body>
        {children}
        <ShareSetup />
      </body>
    </html>
  );
}
