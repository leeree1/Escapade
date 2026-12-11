import type { Metadata } from "next";
import { JetBrains_Mono, Orbitron, Space_Grotesk } from "next/font/google";
import "./globals.css";

// next/font pobiera fonty podczas builda i serwuje je z naszej domeny (szybciej, bez zewnętrznego CSS).
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });
const orbitron = Orbitron({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-orbitron" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-jetbrains-mono" });

export const metadata: Metadata = {
  title: "Station Alive · Kepler Town",
  description: "A tiny life sim on a space station: watch the people of Kepler Town work, eat, sleep and chat, and talk to them.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${orbitron.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen font-body antialiased">{children}</body>
    </html>
  );
}
