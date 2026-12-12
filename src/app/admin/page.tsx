import Research from "./Research";
import { redirect } from "next/navigation";
import Link from "next/link";
import Coverage, { type Report } from "./Coverage";
import "./admin.css";
import AdminReview from "@/components/AdminReview";
import { currentUser, userRest } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Music coverage" };

async function countDialogue(token: string): Promise<number | null> {
  try {
    const res = await userRest(token, "records?select=id&kind=eq.talk&limit=1", {
      method: "HEAD", headers: { Prefer: "count=exact" }, signal: AbortSignal.timeout(5000),
    });
    const count = res.headers.get("content-range")?.match(/\/(\d+)$/);
    return res.ok && count ? Number(count[1]) : null;
  } catch {
    return null;
  }
}

// Only the owner's account (profiles.is_admin) can open this; everyone else goes back to digging.
export default async function AdminPage() {
  const user = await currentUser();
  if (!user) return redirect("/login?next=/admin");
  const res = await userRest(user.token, `profiles?select=is_admin&id=eq.${user.id}`);
  const rows = res.ok ? await res.json() : [];
  if (!rows[0]?.is_admin) redirect("/");
  const dialogue = countDialogue(user.token);
  let report: Report | null = null;
  let setup = false;
  try {
    const response = await userRest(user.token, "rpc/music_coverage", {
      method: "POST", body: "{}", signal: AbortSignal.timeout(12000),
    });
    setup = response.status === 404;
    if (response.ok) report = await response.json();
  } catch {
    // Keep the independent review queue available during reporting outages.
  }
  return (
    <main className="coverage">
      <header>
        <Link href="/" className="logo">Tab<span>Crate</span></Link>
        <Link href="/account">Account</Link>
        <a href="#research">Research ↓</a>
        <a href="#review">Review suggestions ↓</a>
      </header>
      <div className="cr-head">
        <h1>Catalogue overview</h1>
        <a href="/admin" className="btn ghost">↻ Refresh</a>
      </div>
      {report ? <Coverage report={report} dialogue={await dialogue} /> : (
        <p className="auth-error" role="alert">
          {setup ? "To enable reporting, run supabase/migrations/20261212_music_coverage.sql in Supabase."
            : "Coverage is temporarily unavailable. Refresh to try again."}
        </p>
      )}
      <Research />
      <section id="review">
        <h2>Review suggestions</h2>
        <AdminReview />
      </section>
    </main>
  );
}
