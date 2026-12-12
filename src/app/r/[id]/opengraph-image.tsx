// The link preview image for a record page (og:image), e.g. when a dig link is pasted into X or Discord.
import { ImageResponse } from "next/og";
import { dbConfigured, fetchByIds } from "@/lib/db";
import { CARD_SIZE, DefaultCard, RecordCard, cardFonts, logoDataUrl } from "@/og/card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = "TabCrate Dig record card";

// Cards are cached by Vercel's CDN for a week (a day if the record wasn't found), so ~30k record pages don't each
// cost a fresh render on every share. A record's card can lag its BPM/key by up to a week; that's fine.
const CACHE = "public, max-age=3600, s-maxage=604800, stale-while-revalidate=86400";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [fonts, r] = await Promise.all([
    cardFonts(),
    dbConfigured() && /^\d{1,18}$/.test(id) ? fetchByIds([id]).then((rows) => rows[0] ?? null).catch(() => null) : null,
  ]);
  const body = r ? <RecordCard r={r} /> : <DefaultCard logo={await logoDataUrl()} />;
  return new ImageResponse(body, {
    ...CARD_SIZE,
    fonts,
    headers: { "Cache-Control": r ? CACHE : "public, max-age=600, s-maxage=86400" },
  });
}
