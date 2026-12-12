// POST /api/track: anonymous counts from the site (see src/lib/analytics.ts). Visitors have no account, so this route
// is public, but it can only add to counters. It always answers 204, so counting never shows on the page.
import { sameOrigin, sanitizeEvents } from "@/lib/analytics";
import { dbConfigured, recordEvents } from "@/lib/db";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8000;

export async function POST(req: Request) {
  const text = await req.text().catch(() => "");
  if (text.length > 0 && text.length <= MAX_BYTES && sameOrigin(req.headers.get("origin"), req.headers.get("host"))) {
    const events = sanitizeEvents(parse(text));
    if (events.length && dbConfigured()) {
      try {
        // VERCEL_ENV is "production" on the live site and "preview" on test builds, so the two are counted apart.
        await recordEvents(process.env.VERCEL_ENV ?? "development", events);
      } catch (e) {
        console.error("track:", (e as Error).message);
      }
    }
  }
  return new Response(null, { status: 204 });
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
