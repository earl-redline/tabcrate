// BPM/key suggestions. POST: any signed-in user suggests a correction (saved as "pending").
// GET / PATCH: the owner's review list (row rules only let accounts with is_admin see all and approve/reject).
import { NextResponse } from "next/server";
import { currentUser, userRest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const unauth = () => NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return unauth();
  const b = await req.json().catch(() => ({}));
  const recordId = String(b.recordId ?? "");
  if (!/^\d{1,18}$/.test(recordId)) return NextResponse.json({ ok: false, error: "No record given." }, { status: 400 });

  const bpm = b.bpm === null || b.bpm === undefined || b.bpm === "" ? null : Math.round(Number(b.bpm) * 10) / 10;
  if (bpm !== null && !(bpm >= 40 && bpm <= 250)) {
    return NextResponse.json({ ok: false, error: "BPM should be between 40 and 250." }, { status: 400 });
  }
  let keyRoot: number | null = null;
  let keyMode: string | null = null;
  if (b.key) {
    const [root, mode] = String(b.key).split(":");
    keyRoot = Number(root);
    keyMode = mode;
    if (!(Number.isInteger(keyRoot) && keyRoot >= 0 && keyRoot <= 11 && (mode === "maj" || mode === "min"))) {
      return NextResponse.json({ ok: false, error: "Pick a key from the list." }, { status: 400 });
    }
  }
  if (bpm === null && keyRoot === null) {
    return NextResponse.json({ ok: false, error: "Add a BPM, a key, or both." }, { status: 400 });
  }
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;

  const res = await userRest(user.token, "bpm_key_suggestions", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ record_id: Number(recordId), bpm, key_root: keyRoot, key_mode: keyMode, note }),
  });
  if (res.status === 409) {
    return NextResponse.json({ ok: false, error: "You already have a suggestion waiting for this record." }, { status: 409 });
  }
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't send that. Try again." }, { status: 502 });
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const user = await currentUser();
  if (!user) return unauth();
  const res = await userRest(
    user.token,
    "bpm_key_suggestions?select=id,bpm,key_root,key_mode,note,created_at,record:records(id,artist,title,year,bpm,key_root,key_mode,bpm_source,key_source,youtube_id,archive_item)" +
      "&status=eq.pending&order=created_at.asc&limit=200",
  );
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't load suggestions." }, { status: 502 });
  return NextResponse.json({ ok: true, suggestions: await res.json() });
}

export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return unauth();
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  const status = b.status;
  if (!/^\d{1,18}$/.test(id) || (status !== "approved" && status !== "rejected")) {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const res = await userRest(user.token, `bpm_key_suggestions?id=eq.${id}&status=eq.pending`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ status }),
  });
  const rows = res.ok ? await res.json() : [];
  if (!rows.length) return NextResponse.json({ ok: false, error: "Only the site owner can review suggestions." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
