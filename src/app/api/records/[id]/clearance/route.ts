// GET /api/records/[id]/clearance: one record's rights-holder contacts, fetched by the home
// clearance panel only when it is expanded (bulk dig/favorites payloads carry no emails).
// Single-record by design: anti-bulk-scrape, not secrecy — the /r/[id] page shows the same
// contacts server-rendered.

import { fetchRecordById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const record = await fetchRecordById(id);
    if (!record) return Response.json({ error: "Record not found." }, { status: 404 });
    return Response.json({ masterRights: record.masterRights, publishingRights: record.publishingRights });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach the record database." }, { status: 502 });
  }
}
