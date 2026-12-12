// The signed-in user's History: every record they started playing, newest first (last 500).
// Row rules keep each history private. The database merges a record playing twice in a row into one
// entry and trims each history to 500 (triggers on public.play_history, see supabase/schema.sql).
import { NextResponse } from "next/server";
import { currentUser, userRest } from "@/lib/auth";
import { fetchByIds } from "@/lib/db";
import type { DigRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const unauth = () => NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });
const idOk = (v: unknown) => /^\d{1,18}$/.test(String(v ?? ""));

/** { ok, items: [{ playedAt, record }] }, newest first. */
export async function GET() {
  const user = await currentUser();
  if (!user) return unauth();
  const res = await userRest(user.token, "play_history?select=record_id,played_at&order=played_at.desc,id.desc&limit=500");
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't load your history." }, { status: 502 });
  const rows: { record_id: number; played_at: string }[] = await res.json();
  const ids = [...new Set(rows.map((r) => String(r.record_id)))];
  const byId = new Map<string, DigRecord>();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      for (const r of await fetchByIds(ids.slice(i, i + 200))) byId.set(r.id, r);
    }
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false, error: "Couldn't reach the record database." }, { status: 502 });
  }
  const items = rows
    .map((r) => ({ playedAt: r.played_at, record: byId.get(String(r.record_id)) }))
    .filter((e): e is { playedAt: string; record: DigRecord } => !!e.record);
  return NextResponse.json({ ok: true, items });
}

/** A record started playing: { id: "123" }. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return unauth();
  const body = await req.json().catch(() => ({}));
  if (!idOk(body.id)) return NextResponse.json({ ok: false, error: "No record given." }, { status: 400 });
  const res = await userRest(user.token, "play_history", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ record_id: Number(body.id) }),
  });
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't save to your history." }, { status: 502 });
  return NextResponse.json({ ok: true });
}

/** Clear the whole history. */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return unauth();
  const res = await userRest(user.token, `play_history?user_id=eq.${user.id}`, { method: "DELETE" });
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't clear your history." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
