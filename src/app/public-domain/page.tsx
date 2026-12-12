// /public-domain: records in Dig whose source licence is public domain (Public Domain Mark) or CC0, newest added
// first, with simple filters. Public Domain Day (Jan 1, 2027) page for marketing. Not legal advice.
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { dbConfigured, fetchFilterOptions, fetchPublicDomain, type PublicDomainQuery } from "@/lib/db";
import { licenseInfo } from "@/lib/licenses";
import { keyColor, keyName } from "@/lib/music";
import { robotsFor } from "@/lib/seo";

const PER_PAGE = 50;

export const metadata: Metadata = {
  title: "Public-domain and CC0 samples",
  description:
    "Records in TabCrate Dig that their source marks public domain or CC0, newest first. On Jan 1, 2027, US sound recordings from 1926 enter the US public domain. Not legal advice.",
  alternates: { canonical: "/public-domain" },
  robots: robotsFor(true),
};

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function readQuery(sp: Search): PublicDomainQuery {
  const kind = one(sp.type);
  const license = one(sp.license);
  const era = parseInt(one(sp.era), 10);
  const page = parseInt(one(sp.page), 10);
  return {
    kind: kind === "talk" || kind === "all" ? kind : "music",
    license: license === "pd" || license === "cc0" ? license : "all",
    era: Number.isFinite(era) && era >= 1800 && era <= 2100 && era % 10 === 0 ? era : null,
    upTo1926: one(sp.old) === "1",
    page: Number.isFinite(page) && page > 0 && page < 1000 ? page : 1,
    perPage: PER_PAGE,
  };
}

/** A link to this page with some filters changed (page resets unless given). */
function hrefWith(q: PublicDomainQuery, change: Partial<PublicDomainQuery>): string {
  const n = { ...q, page: 1, ...change };
  const p = new URLSearchParams();
  if (n.kind !== "music") p.set("type", n.kind);
  if (n.license !== "all") p.set("license", n.license);
  if (n.era != null) p.set("era", String(n.era));
  if (n.upTo1926) p.set("old", "1");
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/public-domain?${s}` : "/public-domain";
}

function Chip({ on, href, children }: { on: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`chip${on ? " on" : ""}`} aria-current={on ? "true" : undefined} scroll={false}>
      {children}
    </Link>
  );
}

export default async function PublicDomainPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = readQuery(await searchParams);
  let result: Awaited<ReturnType<typeof fetchPublicDomain>> = { total: 0, items: [] };
  let eras: number[] = [];
  let error = false;
  if (dbConfigured()) {
    try {
      const [r, options] = await Promise.all([fetchPublicDomain(q), fetchFilterOptions()]);
      result = r;
      eras = options.eras.filter((d) => d <= 2020);
    } catch {
      error = true;
    }
  }
  const pages = Math.max(1, Math.ceil(result.total / PER_PAGE));
  const noun = q.kind === "talk" ? "dialogue records" : q.kind === "all" ? "records" : "music records";

  return (
    <main className="credits pd-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>Public-domain &amp; CC0 crate</h1>

      <p>
        Every record here is marked <b>public domain</b> or <b>CC0</b> by its source (the Internet Archive uploader).
        These are the records you&apos;re most likely to be able to sample freely, but a label is a starting point,
        not a promise. Check before you release anything. Not legal advice.
      </p>
      <h2>Public Domain Day: January 1, 2027</h2>
      <ul>
        <li>
          In the US, the Music Modernization Act gives recordings first published from 1923 to 1946 a 100-year term.
          So on <b>January 1, 2027</b>, US sound recordings from <b>1926</b> enter the US public domain.
        </li>
        <li>
          The song itself (the composition) has its own copyright, separate from the recording. Both need to be free
          before a sample is.
        </li>
        <li>
          Public-domain status is <b>per country</b>: something public domain in the US may still be protected
          elsewhere.
        </li>
        <li>
          Labels and years on Internet Archive come from uploaders and can be wrong. Check the recording&apos;s real
          release date, for example in the{" "}
          <a href="https://adp.library.ucsb.edu/">Discography of American Historical Recordings</a>, and keep a copy of
          the licence.
        </li>
      </ul>
      <p className="note">
        Where this data comes from: <Link href="/credits">Data credits</Link>.
      </p>

      <div className="pd-filters" aria-label="Filters">
        <div className="chips">
          <Chip on={q.kind === "music"} href={hrefWith(q, { kind: "music" })}>Music</Chip>
          <Chip on={q.kind === "talk"} href={hrefWith(q, { kind: "talk" })}>Dialogue</Chip>
          <Chip on={q.kind === "all"} href={hrefWith(q, { kind: "all" })}>Both</Chip>
        </div>
        <div className="chips">
          <Chip on={q.license === "all"} href={hrefWith(q, { license: "all" })}>Public domain + CC0</Chip>
          <Chip on={q.license === "pd"} href={hrefWith(q, { license: "pd" })}>Public Domain Mark</Chip>
          <Chip on={q.license === "cc0"} href={hrefWith(q, { license: "cc0" })}>CC0</Chip>
        </div>
        <div className="chips">
          <Chip on={q.upTo1926} href={hrefWith(q, { upTo1926: !q.upTo1926 })}>Dated 1926 or earlier</Chip>
          {eras.map((d) => (
            <Chip key={d} on={q.era === d} href={hrefWith(q, { era: q.era === d ? null : d })}>{`${d}s`}</Chip>
          ))}
        </div>
      </div>

      <h2 className="pd-count">
        {error ? "Couldn't reach the record database. Try again in a moment." : `${result.total.toLocaleString()} ${noun}`}
      </h2>
      <p className="note">Newest added first. Years come from the uploader; &quot;?&quot; means we don&apos;t know.</p>

      <div className="list">
        {!error && result.items.length === 0 && <div className="empty-list">Nothing matches these filters yet.</div>}
        {result.items.map((r, i) => {
          const lic = r.licenseUrl ? licenseInfo(r.licenseUrl) : null;
          const kn = keyName(r.key);
          const disc = r.kind === "talk" ? "#e8eaed" : keyColor(r.key);
          return (
            <Link key={r.id} href={`/r/${r.id}`} className="item pd-item">
              <span className="pos">{(q.page - 1) * PER_PAGE + i + 1}</span>
              <span className="disc" style={{ "--c": disc } as CSSProperties} />
              <span>
                <div className="it">{r.title}</div>
                <div className="ia">
                  {r.artist} · {r.year || "?"}
                  {r.isCover ? " · Cover" : ""}
                </div>
              </span>
              <span className="ic hide-small">{r.kind === "talk" ? "Voice" : `${r.bpm ?? "?"} BPM`}</span>
              <span className="ic hide-small">{r.kind === "talk" ? "" : kn ?? "?"}</span>
              <span className="ic lic" title={lic?.name}>{lic?.label ?? "?"}</span>
            </Link>
          );
        })}
      </div>

      {pages > 1 && (
        <nav className="pd-pages" aria-label="Pages">
          {q.page > 1 ? <Link href={hrefWith(q, { page: q.page - 1 })}>← Newer</Link> : <span />}
          <span>Page {q.page} of {pages}</span>
          {q.page < pages ? <Link href={hrefWith(q, { page: q.page + 1 })}>Older →</Link> : <span />}
        </nav>
      )}
    </main>
  );
}
