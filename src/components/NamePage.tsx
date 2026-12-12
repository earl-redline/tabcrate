// The body of an artist page (/artists/[slug]) or a label page (/labels/[slug]): every record in Dig by that artist or
// on that label, oldest first, with the years, styles, labels/artists it connects to, and a "Dig all" link.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import RecordRows from "@/components/RecordRows";
import { dbConfigured, fetchByNames, namesForSlug } from "@/lib/db";
import { MIN_ARTIST_RECORDS, MIN_LABEL_RECORDS, artistPath, isGenericArtist, isGenericLabel, labelPath, readSlug } from "@/lib/names";
import { emptyFilters } from "@/lib/query";
import { robotsFor } from "@/lib/seo";
import type { DigRecord } from "@/lib/types";
import { digStateToQuery } from "@/lib/urlState";

export type NameKind = "artist" | "label";
const SHOWN = 120;

export const loadName = cache(async (kind: NameKind, rawSlug: string) => {
  const slug = readSlug(rawSlug);
  if (!slug || !dbConfigured()) return null;
  try {
    const names = await namesForSlug(kind, slug);
    if (!names.length) return null;
    const { total, items } = await fetchByNames(kind, names, SHOWN);
    return { slug, names, name: names[0], total, items, error: false };
  } catch {
    return { slug, names: [] as string[], name: slug, total: 0, items: [] as DigRecord[], error: true };
  }
});

/** Most common values, e.g. the top styles or labels across the records shown. */
function top(values: string[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([v]) => v);
}

function facts(items: DigRecord[]) {
  const years = items.map((r) => r.year).filter((y) => y > 0);
  const span = years.length ? (Math.min(...years) === Math.max(...years) ? `${Math.min(...years)}` : `${Math.min(...years)}–${Math.max(...years)}`) : null;
  const styles = top(items.flatMap((r) => r.styles), 5);
  const talk = items.filter((r) => r.kind === "talk").length > items.length / 2;
  return { span, styles, talk };
}

const generic = (kind: NameKind, name: string) => (kind === "artist" ? isGenericArtist(name) : isGenericLabel(name));
const minRecords = (kind: NameKind) => (kind === "artist" ? MIN_ARTIST_RECORDS : MIN_LABEL_RECORDS);
const pathFor = (kind: NameKind, slug: string) => `/${kind === "artist" ? "artists" : "labels"}/${encodeURIComponent(slug)}`;

export async function nameMetadata(kind: NameKind, rawSlug: string): Promise<Metadata> {
  const data = await loadName(kind, rawSlug);
  if (!data || data.error) return { title: "Not found", robots: robotsFor(false) };
  const { name, total, items } = data;
  const f = facts(items);
  const what = kind === "label" ? `records on ${name}` : f.talk ? `recordings of ${name}` : `records by ${name}`;
  const bits = [f.span, f.styles.slice(0, 3).join(", ")].filter(Boolean).join(" · ");
  return {
    title: kind === "label" ? `${name} records to sample` : `${name}: records to sample`,
    description: `${total.toLocaleString()} ${what} on TabCrate Dig${bits ? ` (${bits})` : ""}. Listen, check BPM and key, and see who to contact to clear a sample.`,
    alternates: { canonical: pathFor(kind, data.slug) },
    robots: robotsFor(total >= minRecords(kind) && !generic(kind, name)),
  };
}

export default async function NamePage({ kind, rawSlug }: { kind: NameKind; rawSlug: string }) {
  const data = await loadName(kind, rawSlug);
  if (!data) notFound();
  const { names, name, total, items, error } = data;
  const f = facts(items);

  const filters = emptyFilters();
  filters.chips[kind] = names;
  const digHref = `/?${digStateToQuery({ section: f.talk ? "talk" : "music", sort: "random", seed: 0.5, filters })}`;
  const linked =
    kind === "artist"
      ? top(items.map((r) => r.label).filter((l) => l && !isGenericLabel(l)), 12).map((l) => ({ name: l, href: labelPath(l) }))
      : top(items.map((r) => r.artist).filter((a) => !isGenericArtist(a)), 16).map((a) => ({ name: a, href: artistPath(a) }));

  return (
    <main className="credits crate-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <p className="note crumbs">
        <Link href="/crates">Crates</Link> · {kind === "artist" ? (f.talk ? "Speaker" : "Artist") : "Label"}
      </p>
      <h1>{name}</h1>
      {error ? (
        <p>Couldn&apos;t reach the record database right now. Try again in a moment.</p>
      ) : (
        <p>
          <b>{total.toLocaleString()} {total === 1 ? "record" : "records"} in Dig</b>
          {f.span ? ` · ${f.span}` : ""}
          {f.styles.length ? ` · ${f.styles.join(", ")}` : ""}
        </p>
      )}
      {names.length > 1 && <p className="note">Also listed as: {names.slice(1).join(", ")}</p>}

      <div className="btns crate-actions">
        <Link className="btn dig" href={digHref}>{kind === "artist" ? `Dig all from ${f.talk ? "this speaker" : "this artist"}` : "Dig this label"}</Link>
      </div>

      {linked.length > 0 && (
        <>
          <h2>{kind === "artist" ? "Labels" : "Artists on this label"}</h2>
          <div className="chips">
            {linked.map((l) => (
              <Link key={l.name} href={l.href} className="chip">{l.name}</Link>
            ))}
          </div>
        </>
      )}

      <h2>Records</h2>
      {total > items.length && <p className="note">The first {items.length} by year. Dig them all with the button above.</p>}
      {items.length ? <RecordRows items={items} /> : <div className="empty-list">Nothing here yet.</div>}

      <p className="note" style={{ marginTop: 28 }}>
        BPM and key are automatic estimates (&quot;?&quot; when unknown). Clearing a sample is up to you, and nothing here
        means it&apos;s cleared: each record page shows who to contact. See{" "}
        <Link href="/guides/clear-a-sample">how to clear a sample</Link>. Not legal advice.
      </p>
    </main>
  );
}

