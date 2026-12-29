import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEXORA AI — Intelligence Beyond Boundaries",
  description: "Next-generation AI assistant and autonomous agent platform: conversation, browser automation, deep research, coding, documents and creative work.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/emblem.svg", apple: "/icons/icon-192.png" },
  openGraph: { title: "NEXORA AI — Intelligence Beyond Boundaries", description: "Think smarter. Act faster. Go beyond.", type: "website" },
};
export const viewport: Viewport = { themeColor: "#101113", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" translate="no">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="notranslate">{children}</body>
    </html>
  );
}
