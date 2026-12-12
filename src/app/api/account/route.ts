// The signed-in user's account: email and the "updates and offers" choice.
import { NextResponse } from "next/server";
import { currentUser, userRest } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });
  const res = await userRest(user.token, `profiles?select=email,marketing_opt_in,is_admin&id=eq.${user.id}`);
  const rows = res.ok ? await res.json() : [];
  const p = rows[0] ?? {};
  return NextResponse.json({
    ok: true,
    email: p.email ?? user.email,
    marketingOptIn: !!p.marketing_opt_in,
    isAdmin: !!p.is_admin,
  });
}

export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (typeof body.marketingOptIn !== "boolean") {
    return NextResponse.json({ ok: false, error: "Nothing to change." }, { status: 400 });
  }
  const res = await userRest(user.token, `profiles?id=eq.${user.id}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      marketing_opt_in: body.marketingOptIn,
      marketing_opt_in_at: body.marketingOptIn ? new Date().toISOString() : null,
    }),
  });
  if (!res.ok) return NextResponse.json({ ok: false, error: "Couldn't save that." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
