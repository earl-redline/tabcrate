// /crates: every ready-made crate (keys, tempos, styles by decade), linking to its page.
import type { Metadata } from "next";
import Link from "next/link";
import { allCrates, type CrateKind } from "@/config/crates";
import { camelot } from "@/lib/music";
import { robotsFor } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Sample crates by key, BPM, style and era",
  description:
    "Ready-made sample crates: every major and minor key with Camelot codes, tempos from 60 to 180 BPM, and classic styles by decade. Listen, then dig deeper on TabCrate Dig.",
  alternates: { canonical: "/crates" },
  robots: robotsFor(true),
};

const GROUPS: { kind: CrateKind; title: string; note: string }[] = [
  { kind: "key", title: "By key", note: "In Camelot order, so neighbours mix." },
  { kind: "bpm", title: "By tempo", note: "10-BPM bands. Each page links its half- and double-time crates." },
  { kind: "style", title: "By style and era", note: "Classic sample territory, by decade." },
];

export default function CratesPage() {
  const crates = allCrates();
  return (
    <main className="credits crate-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>Crates</h1>
      <p>
        Ready-made digs to start from. Each crate is a set of Dig filters: open one to hear a taste, then dig the whole
        thing and narrow it down by key, BPM, era or region.
      </p>
      {GROUPS.map((g) => (
        <section key={g.kind}>
          <h2>{g.title}</h2>
          <p className="note">{g.note}</p>
          <div className="chips">
            {crates
              .filter((c) => c.kind === g.kind)
              .map((c) => {
                const id = c.filters.chips.key[0];
                const cam = id ? camelot(parseInt(id, 10), id.endsWith("maj") ? "maj" : "min") : null;
                return (
                  <Link key={c.slug} href={`/crates/${c.slug}`} className="chip">
                    {c.name}
                    {cam && <span className="n"> {cam.n}{cam.l}</span>}
                  </Link>
                );
              })}
          </div>
        </section>
      ))}
      <p className="note" style={{ marginTop: 28 }}>
        Also: the <Link href="/public-domain">public-domain &amp; CC0 crate</Link> and{" "}
        <Link href="/guides/clear-a-sample">how to clear a sample</Link>.
      </p>
    </main>
  );
}
