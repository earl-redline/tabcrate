// The default link preview image (og:image) for the home page and every page without its own.
import { ImageResponse } from "next/og";
import { CARD_SIZE, DefaultCard, cardFonts, logoDataUrl } from "@/og/card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = "TabCrate Dig: dig for samples by key, BPM, era and more";

export default async function Image() {
  const [fonts, logo] = await Promise.all([cardFonts(), logoDataUrl()]);
  return new ImageResponse(<DefaultCard logo={logo} />, { ...CARD_SIZE, fonts });
}
