import Link from "next/link";
import { SITE } from "@/config/site";

export const metadata = {
  title: "Terms",
  description: "The rules for using TabCrate Dig, in plain words: what it is, clearing samples, BPM/key estimates and accounts.",
};

// DRAFT (Dec 12, 2026): written for the owner to review. Not legal advice. Update the date line when it changes.
export default function TermsPage() {
  return (
    <main className="credits">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>Terms</h1>
      <p className="note">Draft, last updated December 12, 2026. A plain-English summary, not legal advice.</p>

      <h2>What TabCrate Dig is</h2>
      <p>
        TabCrate Dig helps you find records to sample. You filter by genre, key, BPM, era and more, and Dig plays a
        match. It&apos;s a discovery tool: it doesn&apos;t sell, license or give you rights to any recording.
      </p>

      <h2>Records and videos belong to their owners</h2>
      <p>
        The recordings, videos, artwork and names you find through Dig belong to their artists, labels and publishers.
        Most records play through YouTube&apos;s own player, so YouTube&apos;s{" "}
        <a href="https://www.youtube.com/t/terms">Terms of Service</a> apply to them. Record details come from the
        sources listed on our <Link href="/credits">Data credits</Link> page.
      </p>

      <h2>Clearing samples is your job</h2>
      <p>
        If you sample something you find on Dig, getting permission (clearing the sample) is up to you. Nothing on Dig
        means a sample is cleared or free to use: not a record being listed, not the &quot;Clearing this sample&quot;
        panel, and not a contact we show. That panel is a starting point for finding who to ask, and it can be
        incomplete or wrong.
      </p>

      <h2>BPM and key are estimates</h2>
      <p>
        BPM and key come from automatic measurements and outside databases, so they can be wrong. When we don&apos;t
        know a value, Dig shows &quot;?&quot; instead of guessing. Check by ear before you rely on them.
      </p>

      <h2>Public-domain and Creative Commons labels</h2>
      <p>
        Licence labels on Internet Archive records (such as public domain, CC0 or CC BY) come from whoever uploaded
        them, and we pass them on as the source states them. They can be wrong. Public-domain status also differs
        from country to country (what&apos;s public domain in the US may not be elsewhere). Check a recording&apos;s
        date and licence yourself before you use it.
      </p>

      <h2>Accounts</h2>
      <p>
        Anyone can dig without an account. A free account adds favorites, history and BPM/key suggestions. Keep your
        log-in to yourself, give a real email address, and don&apos;t use Dig to harass anyone, overload the site or
        copy its data in bulk. We may suspend accounts that break these rules.
      </p>

      <h2>Suggestions and reports</h2>
      <p>
        BPM/key suggestions are reviewed by us before they change anything, and we may decline them. When you send a
        suggestion or a problem report, you let us use it to fix and improve the information on Dig. Please only send
        corrections you believe are right.
      </p>

      <h2>Changes</h2>
      <p>
        TabCrate is a small, independent project. We can change, pause or remove records and features at any time, and
        we may update these terms. When we do, the date at the top changes.
      </p>

      <h2>No guarantees</h2>
      <p>
        Dig is offered as it is, without any promise that it&apos;s complete, accurate or always available. Use what
        you find at your own risk.
      </p>

      <h2>If you own the rights to a record</h2>
      <p>
        If a recording, video or listing on Dig is yours and you want it removed, email{" "}
        <a href="mailto:TabCrateSupport@gmail.com">TabCrateSupport@gmail.com</a> with the record&apos;s link on Dig, what
        you own, and how we can reach you. We&apos;ll look into it and can hide the record from Dig. Videos that play
        through YouTube can also be reported to YouTube directly.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <a href={`mailto:${SITE.reportEmail}`}>{SITE.reportEmail}</a>. See also our{" "}
        <Link href="/privacy">Privacy</Link> page.
      </p>
    </main>
  );
}
