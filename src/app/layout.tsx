import type { Metadata } from "next";
import { Archivo, Permanent_Marker } from "next/font/google";
import "./globals.css";

const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--font-permanent-marker" });
const archivo = Archivo({ subsets: ["latin"], weight: ["400", "600", "800"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "TabCrate Dig", template: "%s · TabCrate Dig" },
  description: "Dig for samples: filter records by genre, key, BPM, era and more.",
  // The site is public but kept out of search engines for now (owner's decision, Dec 12).
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${marker.variable} ${archivo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
