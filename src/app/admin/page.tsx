import Link from "next/link";
import { redirect } from "next/navigation";
import AdminReview from "@/components/AdminReview";
import { currentUser, userRest } from "@/lib/auth";
import Coverage, { type Report } from "./Coverage";
import Research from "./Research";
import Traffic from "./Traffic";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

// Each tab is a web address (?tab=...), so only the open tab's data is loaded.
const TABS = [
  { id: "catalogue", label: "Catalogue", href: "/admin" },
  { id: "traffic", label: "Traffic", href: "/admin?tab=traffic" },
  { id: "reviews", label: "Reviews", href: "/admin?tab=reviews" },
  { id: "research", label: "Research", href: "/admin?tab=research" },
] as const;
type TabId = (typeof TABS)[number]["id"];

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

async function CatalogueTab({ token }: { token: string }) {
  const dialogue = countDialogue(token);
  let report: Report | null = null;
  let setup = false;
  try {
    const response = await userRest(token, "rpc/music_coverage", {
      method: "POST", body: "{}", signal: AbortSignal.timeout(12000),
    });
    setup = response.status === 404;
    if (response.ok) report = await response.json();
  } catch {
    // Reporting can be down; the rest of the page still opens.
  }
  return (
    <>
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
    </>
  );
}

function ReviewsTab() {
  return (
    <>
      <div className="cr-head">
        <h1>Reviews</h1>
      </div>
      <section id="review">
        <h2>BPM and key suggestions</h2>
        <p>Corrections sent in by visitors. Nothing changes until you approve it.</p>
        <AdminReview />
      </section>
    </>
  );
}

function ResearchTab() {
  return (
    <>
      <div className="cr-head">
        <h1>Research</h1>
      </div>
      <Research />
    </>
  );
}

// Only the owner's account (profiles.is_admin) can open this; everyone else goes back to digging.
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; env?: string }> }) {
  const user = await currentUser();
  if (!user) return redirect("/login?next=/admin");
  const res = await userRest(user.token, `profiles?select=is_admin&id=eq.${user.id}`);
  const rows = res.ok ? await res.json() : [];
  if (!rows[0]?.is_admin) redirect("/");
  const { tab, env } = await searchParams;
  const active: TabId = TABS.find((t) => t.id === tab)?.id ?? "catalogue";
  return (
    <main className="coverage">
      <header>
        <Link href="/" className="logo">Tab<span>Crate</span></Link>
        <nav className="admin-tabs" aria-label="Admin sections">
          {TABS.map((t) => (
            <Link key={t.id} href={t.href} aria-current={active === t.id ? "page" : undefined}>{t.label}</Link>
          ))}
        </nav>
        <Link href="/account">Account</Link>
      </header>
      {active === "catalogue" && <CatalogueTab token={user.token} />}
      {active === "traffic" && <Traffic token={user.token} env={env} />}
      {active === "reviews" && <ReviewsTab />}
      {active === "research" && <ResearchTab />}
    </main>
  );
}
