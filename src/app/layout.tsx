import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Regieren — Intelligence, with intent",
  description: "A monochrome liquid-glass AI workspace powered by your local FreeLLMAPI gateway, with Claude Code routing and a 100k Code token ceiling.",
  applicationName: "Regieren",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#060607" },
    { media: "(prefers-color-scheme: light)", color: "#eeeeee" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="carbon" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
