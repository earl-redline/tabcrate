import { redirect } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import AdminReview from "@/components/AdminReview";
import { currentUser, userRest } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review suggestions · TabCrate Dig" };

// Only the owner's account (profiles.is_admin) can open this; everyone else goes back to digging.
export default async function AdminPage() {
  const user = await currentUser();
  if (!user) return redirect("/login?next=/admin");
  const res = await userRest(user.token, `profiles?select=is_admin&id=eq.${user.id}`);
  const rows = res.ok ? await res.json() : [];
  if (!rows[0]?.is_admin) redirect("/");
  return (
    <AuthCard title="BPM/key suggestions">
      <AdminReview />
    </AuthCard>
  );
}
