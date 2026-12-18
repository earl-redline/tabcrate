import Link from "next/link";
import { SITE } from "@/config/site";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <main className="credits">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <h1>Privacy</h1>
      <p>This page explains what TabCrate Dig keeps about you, in plain words.</p>

      <h2>Your account</h2>
      <p>
        You don&apos;t need an account to dig. An account lets you save favorites and history and suggest corrections. We
        keep your email address and a protected copy of your password (we never see the password itself). Accounts are
        handled by our database provider, Supabase.
      </p>

      <h2>What we save</h2>
      <ul>
        <li>Your favorites, so they follow you to any device.</li>
        <li>
          Your History: which records you started playing and when (your last 500). Only you can see it, and
          &quot;Clear history&quot; deletes it.
        </li>
        <li>BPM or key corrections you suggest, linked to your account so we can review them.</li>
        <li>Whether you ticked &quot;Email me TabCrate updates and offers&quot;, and when.</li>
      </ul>

      <h2>Visit counts</h2>
      <p>
        We count page views, plays, digs, shares, favorites and log-in prompts across the whole site, as daily totals. For
        page views we also record the name of the site a visit came from (for example google.com) and any campaign tags in
        a link. A play is counted only once the sound actually starts, with the kind of page (the dig page or a record
        page) and the player (YouTube or Internet Archive); these counts don&apos;t include which record you played. The counts are anonymous: no cookies, no IP addresses, no visitor IDs and no record of your filters.
        Browsers that send &quot;Do Not Track&quot; aren&apos;t counted at all. Only the site owner can see the totals.
      </p>
      <p>
        Our host, Vercel, can also record anonymous page views for its analytics dashboard: the page you opened, the site you
        came from, your country and region, and your device and browser. It doesn&apos;t use third-party cookies, and it
        identifies a visit only by a hash that is discarded after 24 hours.
      </p>

      <h2>Emails</h2>
      <p>
        We email you to confirm your account and when you ask to reset your password. We only send updates and offers if
        you ticked the box, and you can turn that off any time on your <Link href="/account">account page</Link>. Every
        such email will include a way to unsubscribe.
      </p>

      <h2>What we don&apos;t do</h2>
      <p>We don&apos;t sell your email address or share it with advertisers.</p>

      <h2>Questions or deleting your account</h2>
      <p>
        Email <a href={`mailto:${SITE.reportEmail}`}>{SITE.reportEmail}</a> and we&apos;ll help, including deleting your
        account and everything saved with it.
      </p>
    </main>
  );
}
