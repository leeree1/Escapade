import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Silkscreen } from "next/font/google";
import "./globals.css";

// next/font pobiera fonty podczas builda i serwuje je z naszej domeny (szybciej, bez zewnętrznego CSS, bez skoku układu).
// Silkscreen: pikselowy font do "napisów z gry". IBM Plex Sans + Mono: jedna rodzina do czytania i do danych.
const silkscreen = Silkscreen({ subsets: ["latin"], weight: ["400"], variable: "--font-silkscreen" });
const plexSans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "Station Alive · Kepler Town",
  description: "A tiny life sim on a space station: watch the people of Kepler Town work, eat, sleep and chat, and talk to them.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${silkscreen.variable} ${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-screen font-body antialiased">{children}</body>
    </html>
  );
}
