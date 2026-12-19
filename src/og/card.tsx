// Link preview cards (og:image), 1200×630, drawn by Next.js ImageResponse from our own design and the record's
// text only: never cover art or YouTube thumbnails (we don't hold the rights to them).
// Fonts are bundled in src/og/fonts (Permanent Marker: Apache 2.0, Archivo: SIL OFL 1.1; licences alongside).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SITE } from "@/config/site";
import { camelotLabel, keyName } from "@/lib/music";
import type { DigRecord } from "@/lib/types";

export const CARD_SIZE = { width: 1200, height: 630 };

// Dig's colours (src/app/globals.css).
const C = { navy: "#0d1117", panel: "#1b1c1e", line: "#3c4043", ink: "#e8eaed", quiet: "#9aa0a6", paint: "#ff5a36", mint: "#5fe3b8", gold: "#f2c14e" };

const asset = (name: string) => readFile(join(process.cwd(), "src/og", name));

export async function cardFonts() {
  const [marker, regular, heavy] = await Promise.all([
    asset("fonts/permanent-marker-latin-400-normal.woff"),
    asset("fonts/archivo-latin-400-normal.woff"),
    asset("fonts/archivo-latin-800-normal.woff"),
  ]);
  return [
    { name: "Marker", data: marker, weight: 400 as const, style: "normal" as const },
    { name: "Archivo", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Archivo", data: heavy, weight: 800 as const, style: "normal" as const },
  ];
}

export async function logoDataUrl() {
  return `data:image/png;base64,${(await asset("logo.png")).toString("base64")}`;
}

/** The site's address for the card footer, from SITE.url (so the custom domain is a one-line change). */
const host = () => new URL(SITE.url).host.replace(/^www\./, "");

/** Same hue as the deck's key glow (music.ts keyColor), as hex: the image renderer is pickier about hsl(). */
function keyHex(r: DigRecord): string {
  if (!r.key) return "#5f6368";
  const n = parseInt(camelotLabel(r.key) ?? "1", 10); // 1–12 on the Camelot wheel
  const h = ((n - 1) * 30) / 360;
  const [s, l] = r.key.mode === "maj" ? [0.85, 0.62] : [0.7, 0.52];
  const f = (k: number) => {
    const a = s * Math.min(l, 1 - l);
    const t = (k + h * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function Stamp({ size = 44 }: { size?: number }) {
  return (
    <div style={{ display: "flex", fontFamily: "Marker", fontSize: size, transform: "rotate(-3deg)" }}>
      <span style={{ color: C.paint }}>Tab</span>
      <span style={{ color: C.ink }}>Crate</span>
    </div>
  );
}

function Chip({ children, color = C.ink }: { children: string; color?: string }) {
  return (
    <div
      style={{
        display: "flex",
        padding: "10px 22px",
        border: `2px solid ${C.line}`,
        borderRadius: 999,
        background: C.panel,
        color,
        fontSize: 30,
        fontWeight: 800,
      }}
    >
      {children}
    </div>
  );
}

/** A record's card: a vinyl label in its key colour, then title, artist, year, BPM and key ("?" when unknown). */
export function RecordCard({ r }: { r: DigRecord }) {
  const talk = r.kind === "talk";
  const label = talk ? "#e8eaed" : keyHex(r);
  const kn = keyName(r.key);
  const chips: { text: string; color?: string }[] = [{ text: r.year > 0 ? String(r.year) : "Year ?" }];
  if (talk) chips.push({ text: "Dialogue", color: C.gold });
  else {
    chips.push({ text: r.bpm != null ? `${r.bpm} BPM` : "? BPM" });
    chips.push({ text: kn && r.key ? `${kn} · ${camelotLabel(r.key)}` : "Key ?", color: kn ? C.mint : C.ink });
  }
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.navy, fontFamily: "Archivo", color: C.ink, padding: 56 }}>
      {/* The record */}
      <div style={{ display: "flex", width: 470, height: 470, marginTop: 24, borderRadius: 999, background: "#111214", alignItems: "center", justifyContent: "center", border: `2px solid ${C.line}` }}>
        <div style={{ display: "flex", width: 400, height: 400, borderRadius: 999, border: "2px solid #23252a", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", width: 330, height: 330, borderRadius: 999, border: "2px solid #23252a", alignItems: "center", justifyContent: "center" }}>
            <div style={{ display: "flex", width: 200, height: 200, borderRadius: 999, background: label, alignItems: "center", justifyContent: "center" }}>
              <div style={{ display: "flex", width: 22, height: 22, borderRadius: 999, background: C.navy }} />
            </div>
          </div>
        </div>
      </div>
      {/* The words */}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: 56, justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Stamp />
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: r.title.length > 40 ? 48 : 64, fontWeight: 800, lineHeight: 1.08 }}>{clip(r.title, 60)}</div>
          <div style={{ display: "flex", fontSize: 36, color: C.mint, marginTop: 14 }}>{clip(r.artist, 48)}</div>
          <div style={{ display: "flex", gap: 14, marginTop: 30, flexWrap: "wrap" }}>
            {chips.map((c) => (
              <Chip key={c.text} color={c.color}>{c.text}</Chip>
            ))}
          </div>
          {!talk && (
            <div style={{ display: "flex", fontSize: 22, color: C.quiet, marginTop: 14 }}>
              {r.bpm == null && !r.key ? "BPM and key not known yet" : "BPM and key are automatic estimates"}
            </div>
          )}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: C.quiet }}>Dig for samples · {host()}</div>
      </div>
    </div>
  );
}

/** The card for the home page and every page without its own. */
export function DefaultCard({ logo }: { logo: string }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.navy, fontFamily: "Archivo", color: C.ink, alignItems: "center", padding: 72 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} width={360} height={360} alt="" style={{ borderRadius: 48 }} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 64, flex: 1 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>
          <Stamp size={96} />
          <span style={{ fontFamily: "Marker", fontSize: 64, color: C.gold }}>Dig</span>
        </div>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 800, marginTop: 24, lineHeight: 1.15 }}>
          Dig for samples by key, BPM, era and more.
        </div>
        <div style={{ display: "flex", fontSize: 28, color: C.quiet, marginTop: 18 }}>
          Camelot keys · half and double time · who to contact to clear it
        </div>
        <div style={{ display: "flex", fontSize: 26, color: C.mint, marginTop: 36 }}>{host()}</div>
      </div>
    </div>
  );
}
