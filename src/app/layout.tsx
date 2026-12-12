import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Archivo, Permanent_Marker } from "next/font/google";
import { SITE } from "@/config/site";
import { robotsFor } from "@/lib/seo";
import SiteFooter from "@/components/SiteFooter";
import "./globals.css";

const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--font-permanent-marker" });
const archivo = Archivo({ subsets: ["latin"], weight: ["400", "600", "800"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "TabCrate Dig", template: "%s · TabCrate Dig" },
  description: "Dig for samples: filter records by genre, key, BPM, era and more.",
  metadataBase: new URL(SITE.url),
  robots: robotsFor(true),
  // Big image previews on X; the images themselves come from the opengraph-image files.
  twitter: { card: "summary_large_image" },
  // Discord and others show the site name above the card. Pages with their own openGraph repeat it.
  openGraph: { siteName: "TabCrate Dig" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${marker.variable} ${archivo.variable}`}>
      <body>
        {children}
        <SiteFooter />
        {/* Vercel Web Analytics: anonymous page views, no cookies (turned on in the Vercel dashboard). */}
        <Analytics />
      </body>
    </html>
  );
}
