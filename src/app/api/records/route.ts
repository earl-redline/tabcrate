// GET /api/records?ids=1,2,3: specific records (used for the Favorites list).

import { fetchByIds } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    return Response.json({ items: await fetchByIds(ids) });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach the record database." }, { status: 502 });
  }
}
