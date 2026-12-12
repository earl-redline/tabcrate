// One crate page, e.g. /crates/a-minor, /crates/90-bpm, /crates/1970s-soul: a ready-made dig that search engines can
// find. The list and the "Dig this crate" link use the same filters (src/config/crates.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import RecordRows from "@/components/RecordRows";
import { MIN_INDEXED, crateBySlug, keyWords, relatedCrates, type Crate } from "@/config/crates";
import { dbConfigured, fetchDig } from "@/lib/db";
import { camelot } from "@/lib/music";
import { robotsFor } from "@/lib/seo";
import type { Mode } from "@/lib/types";
import { digStateToQuery } from "@/lib/urlState";

const SHOWN = 30;

/** A fixed shuffle per crate, so the page lists the same records between visits (search engines like that). */
function seedFor(slug: string): number {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 10000) / 10000;
}

const load = cache(async (slug: string) => {
  const crate = crateBySlug(slug);
  if (!crate) return null;
  if (!dbConfigured()) return { crate, total: 0, items: [] as Awaited<ReturnType<typeof fetchDig>>["items"], error: false };
  try {
    const page = await fetchDig({ section: "music", filters: crate.filters, sort: "random", seed: seedFor(slug), offset: 0, limit: SHOWN });
    return { crate, ...page, error: false };
  } catch {
    return { crate, total: 0, items: [], error: true };
  }
});

const digLink = (c: Crate, change: Partial<Crate["filters"]> = {}) =>
  `/?${digStateToQuery({ section: "music", sort: "random", seed: 0.5, filters: { ...c.filters, ...change } })}`;

function keyOf(c: Crate): { root: number; mode: Mode } {
  const id = c.filters.chips.key[0];
  return { root: parseInt(id, 10), mode: id.endsWith("maj") ? "maj" : "min" };
}

/** The short, specific intro for each kind of crate (what's in it, and how producers use it). */
function intro(c: Crate): { lead: string; tip: string } {
  if (c.kind === "key") {
    const { root, mode } = keyOf(c);
    const cam = camelot(root, mode);
    const rel = mode === "min" ? keyWords((root + 3) % 12, "maj") : keyWords((root + 9) % 12, "min");
    return {
      lead: `Records measured in ${c.name}, ${cam.n}${cam.l} on the Camelot wheel.`,
      tip: `Loops in ${c.name} sit well with its relative ${mode === "min" ? "major" : "minor"}, ${rel}, and the keys next to ${cam.n}${cam.l} on the wheel (listed below). Key detection is automatic and can be off, so trust your ears.`,
    };
  }
  if (c.kind === "bpm") {
    const low = Number(c.filters.bpmMin);
    return {
      lead: `Records measured between ${low} and ${low + 9.9} BPM.`,
      tip: `Working at ${low * 2} BPM? Loops from here fit in double time, and ${low / 2}-ish BPM records fit in half time. Dig can include both for you. Tempos are automatic measurements and can be off.`,
    };
  }
  const style = c.filters.chips.style[0];
  const decade = c.filters.chips.era[0];
  return {
    lead: `Records that Discogs lists as ${style}, released in the ${decade}s.`,
    tip: `Narrow it down in Dig by key or BPM to find a loop that fits your beat. BPM and key show "?" when we don't know them yet.`,
  };
}

const title = (c: Crate) => (c.kind === "style" ? `${c.name} samples` : `Samples in ${c.name}`);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "Crate not found", robots: robotsFor(false) };
  const { crate, total } = data;
  return {
    title: title(crate),
    description: `${total ? `${total.toLocaleString()} records` : "Records"}: ${intro(crate).lead} Listen, then dig deeper by key, BPM and era on TabCrate Dig.`,
    alternates: { canonical: `/crates/${crate.slug}` },
    robots: robotsFor(total >= MIN_INDEXED),
  };
}

export default async function CratePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) notFound();
  const { crate, total, items, error } = data;
  const { lead, tip } = intro(crate);
  const related = relatedCrates(crate);

  return (
    <main className="credits crate-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <p className="note crumbs">
        <Link href="/crates">Crates</Link> · {crate.kind === "key" ? "Keys" : crate.kind === "bpm" ? "Tempos" : "Styles and eras"}
      </p>
      <h1>{title(crate)}</h1>
      <p>
        {lead}{" "}
        <b>{error ? "Couldn't reach the record database right now." : `${total.toLocaleString()} records in the crate.`}</b>
      </p>
      <p>{tip}</p>

      <div className="btns crate-actions">
        <Link className="btn dig" href={digLink(crate)}>Dig this crate</Link>
        {crate.kind === "key" && (
          <Link className="btn ghost" href={digLink(crate, { compatibleKeys: true })}>…with keys that mix</Link>
        )}
        {crate.kind === "bpm" && (
          <Link className="btn ghost" href={digLink(crate, { halfDouble: true })}>…with half and double time</Link>
        )}
      </div>

      <h2>A taste of the crate</h2>
      {items.length ? <RecordRows items={items} /> : <div className="empty-list">Nothing here yet. New records arrive nightly.</div>}

      {related.length > 0 && (
        <>
          <h2>{crate.kind === "key" ? "Keys that mix with it" : crate.kind === "bpm" ? "Nearby tempos" : "More crates like this"}</h2>
          <div className="chips">
            {related.map((r) => (
              <Link key={r.slug} href={`/crates/${r.slug}`} className="chip">{r.name}</Link>
            ))}
          </div>
        </>
      )}

      <p className="note" style={{ marginTop: 28 }}>
        Found something? Clearing a sample is up to you, and nothing here means it&apos;s cleared. See{" "}
        <Link href="/guides/clear-a-sample">how to clear a sample</Link>. Not legal advice.
      </p>
    </main>
  );
}
