// The signed-in user's favorites, saved to their account (Supabase row rules keep each list private).
import { NextResponse } from "next/server";
import { currentUser, userRest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const unauth = () => NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });
const idOk = (v: unknown) => /^\d{1,18}$/.test(String(v ?? ""));

export async function GET() {
  const user = await currentUser();
  if (!user) return unauth();
  const res = await userRest(user.token, "favorites?select=record_id&order=created_at.desc&limit=2000");
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't load favorites." }, { status: 502 });
  const rows: { record_id: number }[] = await res.json();
  return NextResponse.json({ ok: true, ids: rows.map((r) => String(r.record_id)) });
}

/** Add one or more favorites: { ids: ["123", ...] } (several at once when moving browser favorites over). */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return unauth();
  const body = await req.json().catch(() => ({}));
  const ids: string[] = (Array.isArray(body.ids) ? body.ids : [body.id]).filter(idOk).slice(0, 500).map(String);
  if (!ids.length) return NextResponse.json({ ok: false, error: "No record given." }, { status: 400 });
  const res = await userRest(user.token, "favorites?on_conflict=user_id,record_id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(ids.map((id) => ({ user_id: user.id, record_id: Number(id) }))),
  });
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't save that favorite." }, { status: 502 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return unauth();
  const id = new URL(req.url).searchParams.get("id");
  if (!idOk(id)) return NextResponse.json({ ok: false, error: "No record given." }, { status: 400 });
  const res = await userRest(user.token, `favorites?record_id=eq.${id}`, { method: "DELETE" });
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't remove that favorite." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
