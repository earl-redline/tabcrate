// The footer on every page (added once, in src/app/layout.tsx): Data credits · Privacy · Terms · Report a problem.
import Link from "next/link";
import { SITE } from "@/config/site";
import { fetchFilterOptions } from "@/lib/db";
import { reportLink } from "@/lib/report";

export default async function SiteFooter() {
  // "N records and growing" (cached by fetchFilterOptions for 10 minutes); just "TabCrate" if the database is unreachable.
  let total: number | null = null;
  try {
    total = (await fetchFilterOptions()).total;
  } catch {
    total = null;
  }
  return (
    <footer className="site-footer">
      <span>{total ? `TabCrate · ${total.toLocaleString()} records and growing` : SITE.name}</span>
      <nav className="footer-links" aria-label="Site information">
        <Link href="/crates">Crates</Link>
        <Link href="/guides/clear-a-sample">Clearing guide</Link>
        <Link href="/faq">FAQ</Link>
        <Link href="/credits">Data credits</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href={reportLink()}>Report a problem</a>
      </nav>
    </footer>
  );
}
