// /faq: short answers to the questions producers ask about Dig. Owner to review.
import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/config/site";
import { robotsFor } from "@/lib/seo";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Questions about TabCrate Dig: is it free, does it clear samples, where BPM and key come from, why some show \"?\", public-domain labels, accounts and the Sampler.",
  alternates: { canonical: "/faq" },
  robots: robotsFor(true),
};

const QA: { q: string; a: React.ReactNode }[] = [
  {
    q: "What is TabCrate Dig?",
    a: (
      <>
        A sample-digging site. Stack filters (genre, style, key with Camelot matching, BPM with half and double time,
        era, region, source), press Dig, and a matching record plays. Or start from a ready-made{" "}
        <Link href="/crates">crate</Link>.
      </>
    ),
  },
  { q: "Is it free?", a: "Yes. Digging is free, with or without an account." },
  {
    q: "Do I need an account?",
    a: "No. A free account adds favorites, your play history and BPM/key suggestions, saved across devices.",
  },
  {
    q: "Does Dig clear samples for me?",
    a: (
      <>
        No. Clearing a sample is up to you, and nothing on Dig means a sample is cleared. Each record&apos;s{" "}
        <b>Clearing this sample</b> panel shows who to ask, and our <Link href="/guides/clear-a-sample">clearing guide</Link>{" "}
        explains the steps. Not legal advice.
      </>
    ),
  },
  {
    q: "Where do BPM and key come from?",
    a: (
      <>
        Automatic measurements: AcousticBrainz data matched through MusicBrainz, our own measuring of Internet Archive
        audio (never YouTube audio), and corrections suggested by users and checked by us. See{" "}
        <Link href="/credits">Data credits</Link>. They can be off, so check by ear.
      </>
    ),
  },
  {
    q: "Why do some records show \"?\" for BPM or key?",
    a: "Because we don't know yet, and we never guess. New data arrives nightly, and signed-in users can suggest a correction.",
  },
  {
    q: "Is a \"public domain\" label a guarantee?",
    a: (
      <>
        No. Licence labels on Internet Archive records come from uploaders and can be wrong, public-domain status depends
        on the country, and the song can have its own copyright. See the <Link href="/public-domain">public-domain crate</Link>{" "}
        for how to check.
      </>
    ),
  },
  {
    q: "Where do the records come from?",
    a: "Release details come from Discogs, and most records play through YouTube's own player. Audio-only records come from the Internet Archive.",
  },
  {
    q: "What's the TabCrate Sampler?",
    a: "A Chrome extension (coming soon) that records audio playing in your browser tab, detects BPM and key, and exports DAW-ready loops. It records the tab; it doesn't download from YouTube, Spotify or SoundCloud.",
  },
  {
    q: "Something's wrong with a record, or I own the rights to one.",
    a: (
      <>
        Use <b>⚑ Report a problem</b> on the record, or email{" "}
        <a href={`mailto:${SITE.reportEmail}`}>{SITE.reportEmail}</a>. Rights holders can also write to{" "}
        <a href="mailto:TabCrateSupport@gmail.com">TabCrateSupport@gmail.com</a>.
      </>
    ),
  },
];

export default function FaqPage() {
  return (
    <main className="credits guide-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>FAQ</h1>
      {QA.map(({ q, a }) => (
        <section key={q}>
          <h2>{q}</h2>
          <p>{a}</p>
        </section>
      ))}
    </main>
  );
}
