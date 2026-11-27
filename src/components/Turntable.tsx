// The spinning record. It reacts to the record playing:
// glow colour = key (Camelot wheel), pulse = BPM, spin speed = BPM.

import type { CSSProperties } from "react";
import { keyColor, keyName } from "@/lib/music";
import type { DigRecord } from "@/lib/types";

const GROOVES = [140, 128, 116, 104, 92, 80];

export function deckVars(r: DigRecord | null): CSSProperties {
  const color = !r ? "#5f6368" : r.kind === "talk" ? "#e8eaed" : keyColor(r.key);
  const beat = r?.bpm ? `${(60 / r.bpm).toFixed(3)}s` : r?.kind === "talk" ? "4s" : "1s";
  const spin = r?.bpm ? `${(240 / r.bpm).toFixed(2)}s` : "3.2s";
  return { "--kc": color, "--beat": beat, "--spin": spin } as CSSProperties;
}

export default function Turntable({ record }: { record: DigRecord | null }) {
  const labelColor = !record ? "#3c4043" : record.kind === "talk" ? "#e8eaed" : keyColor(record.key);
  const name = record ? record.artist : "Hit dig";
  const shortName = name.length > 16 ? `${name.slice(0, 15)}…` : name;
  const kn = record ? keyName(record.key) : null;

  return (
    <div className="turntable">
      <svg className="vinyl" viewBox="0 0 300 300" role="img" aria-label="Record on the turntable">
        <circle className="ring" cx="150" cy="150" r="148" fill="none" stroke="var(--kc)" strokeWidth="3" />
        <g className="spin">
          <circle cx="150" cy="150" r="145" fill="#111" />
          {GROOVES.map((g) => (
            <circle key={g} cx="150" cy="150" r={g} fill="none" stroke="#2c2c2c" strokeWidth="1" />
          ))}
          <path d="M60 70 A110 110 0 0 1 130 42" stroke="rgba(255,255,255,.12)" strokeWidth="10" fill="none" strokeLinecap="round" />
          <circle cx="150" cy="150" r="56" fill={labelColor} />
          <text x="150" y="142" textAnchor="middle" fontFamily="var(--font-marker)" fontSize="15" fill="#1b1c1e">
            {shortName}
          </text>
          <text x="150" y="168" textAnchor="middle" fontFamily="var(--font-body)" fontWeight="800" fontSize="11" fill="#1b1c1e">
            {record ? record.year : "TABCRATE"}
          </text>
          <circle cx="150" cy="150" r="5" fill="#202124" />
        </g>
      </svg>
      {record && (
        <div className="legend">
          {record.kind === "talk"
            ? "Glow breathes slowly for voice records"
            : `${record.bpm ? `Pulses at ${record.bpm} BPM` : "Tempo unknown"} · colour = ${kn ? `${kn} on the key wheel` : "key unknown"}`}
        </div>
      )}
    </div>
  );
}
