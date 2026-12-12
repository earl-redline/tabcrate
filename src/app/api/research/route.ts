import { NextResponse } from "next/server";
import { currentUser, userRest } from "@/lib/auth";

export async function POST(req: Request) {
  const user = await currentUser();
  const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });
  if (!user) return fail("Sign in first.", 401);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return fail("Expected JSON.", 415);
  const body = await req.json().catch(() => null);
  if (!["view","settings","retry","approve","reject","undo"].includes(body?.op)) return fail("Unknown action.", 400);
  // Supabase validates the token and checks is_admin() within the transaction.
  const response = await userRest(user.token, "rpc/research_admin", {
    method: "POST", body: JSON.stringify({ op: body.op, p: body.p ?? {} })
  });
  if (response.status === 404) return fail("Apply the research migration to enable review.", 503);
  if (!response.ok) return fail("Action unavailable. Check access, refresh and verify the record.", response.status);
  return NextResponse.json({ ok: true, data: await response.json() });
}
