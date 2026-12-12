// /guides/clear-a-sample: a plain-English guide to clearing a sample. Not legal advice (owner to review).
import type { Metadata } from "next";
import Link from "next/link";
import { robotsFor } from "@/lib/seo";

export const metadata: Metadata = {
  title: "How to clear a sample",
  description:
    "A plain-English guide to sample clearance: the two rights in every record, how to find who owns them, what to ask, what it can cost, and the myths to ignore. Not legal advice.",
  alternates: { canonical: "/guides/clear-a-sample" },
  robots: robotsFor(true),
};

export default function ClearASampleGuide() {
  return (
    <main className="credits guide-page">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>How to clear a sample</h1>
      <p className="note">A plain-English guide, not legal advice. For a release that matters, talk to a music lawyer or a sample clearance service.</p>

      <p>
        Clearing a sample means getting permission, in writing, from the people who own what you sampled, before you
        release your track. Digging and making beats with uncleared samples for yourself is one thing; putting them out
        is another. Here&apos;s how it works.
      </p>

      <h2>1. Every record has two owners</h2>
      <ul>
        <li>
          <b>The recording</b> (the &quot;master&quot;): usually the record label, shown as the ℗ owner.
        </li>
        <li>
          <b>The song</b> (the &quot;composition&quot;): the songwriters and their music publishers.
        </li>
      </ul>
      <p>
        Sampling the actual recording needs a yes from <b>both</b>. Replaying it yourself (an interpolation) only needs
        the song side, but you still need that.
      </p>

      <h2>2. Find who owns them now</h2>
      <ul>
        <li>
          Every music record on Dig has a <b>Clearing this sample</b> panel listing the label, ℗ owner, publishers and
          songwriters from its Discogs credits, with contact emails when we found them.
        </li>
        <li>
          For the song side, search the US performing-rights databases:{" "}
          <a href="https://www.ascap.com/repertory">ASCAP</a> and <a href="https://repertoire.bmi.com/">BMI</a> list the
          publishers for most songs. Other countries have their own (PRS in the UK, SOCAN in Canada and so on).
        </li>
        <li>
          Catalogues get bought and sold, so the company on an old record may not own it today. Check the current owner
          before you send anything.
        </li>
      </ul>

      <h2>3. Ask, with the details they need</h2>
      <p>Email each owner and include:</p>
      <ul>
        <li>Your name or artist name, and the record you sampled (title, artist, year).</li>
        <li>Exactly what you used: the timestamp and length, and whether it&apos;s a loop, a chop or a short hit.</li>
        <li>How prominent it is in your track, ideally with a short private link to listen.</li>
        <li>Where you&apos;ll release it and roughly how many sales or streams you expect.</li>
      </ul>
      <p>Smaller and indie owners often reply faster. Clearance services can do all of this for you, for a fee.</p>

      <h2>4. What it can cost</h2>
      <p>
        There&apos;s no standard price. Owners might ask for an upfront fee, a share of your track&apos;s royalties or
        publishing, both, or nothing. They can also say no, and you don&apos;t get to use it then.
      </p>

      <h2>5. Get it in writing, before you release</h2>
      <p>
        A signed licence from the recording owner and one from the song owner. An email saying &quot;sounds fine&quot;
        isn&apos;t enough. Keep copies with your project files.
      </p>

      <h2>Myths to ignore</h2>
      <ul>
        <li>
          <b>&quot;Under a few seconds is fine.&quot;</b> There&apos;s no safe length. Courts have disagreed about tiny
          samples, so don&apos;t count on &quot;it&apos;s too short to matter&quot;.
        </li>
        <li>
          <b>&quot;I credited the artist.&quot;</b> Credit isn&apos;t permission.
        </li>
        <li>
          <b>&quot;I&apos;m not selling it.&quot;</b> A free release can still infringe.
        </li>
        <li>
          <b>&quot;I chopped it and pitched it.&quot;</b> Still a sample.
        </li>
      </ul>

      <h2>The easier routes</h2>
      <ul>
        <li>
          <b>Public domain and CC0 records:</b> see the <Link href="/public-domain">public-domain crate</Link>. Labels come
          from uploaders and can be wrong, public-domain status depends on the country, and the song can have its own
          copyright, so check the date and keep a copy of the licence.
        </li>
        <li>
          <b>CC BY records</b> are free to use with credit to the artist, as their licence says.
        </li>
        <li>
          <b>Replay it</b> with your own players (you still need the song side), or use sample packs that come with a
          licence for releases.
        </li>
      </ul>

      <p className="note" style={{ marginTop: 28 }}>
        TabCrate Dig helps you find records and who to ask. It never clears samples, and nothing on Dig means a sample is
        cleared. See our <Link href="/terms">Terms</Link> and the <Link href="/faq">FAQ</Link>.
      </p>
    </main>
  );
}
