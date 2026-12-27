import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ShareSetup } from "@/components/ShareSetup";

export const metadata: Metadata = {
  title: { default: "Xero · Scan. Print. Go.", template: "%s · Xero" },
  description:
    "Print from your phone at any xerox shop. Scan the shop's QR, add files, pay, get your queue number. Files auto-delete after printing.",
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
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@500;600;700;800&family=Noto+Sans+Telugu:wght@400;600&display=swap"
        />
      </head>
      <body>
        {children}
        <ShareSetup />
      </body>
    </html>
  );
}
