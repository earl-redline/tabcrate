// A plain list of records that link to their pages (crate pages). Same look as "Up next".
import Link from "next/link";
import type { CSSProperties } from "react";
import { keyColor, keyName } from "@/lib/music";
import type { DigRecord } from "@/lib/types";

export default function RecordRows({ items }: { items: DigRecord[] }) {
  return (
    <div className="list">
      {items.map((r, i) => {
        const kn = keyName(r.key);
        return (
          <Link key={r.id} href={`/r/${r.id}`} className="item item-link">
            <span className="pos">{i + 1}</span>
            <span className="disc" style={{ "--c": r.kind === "talk" ? "#e8eaed" : keyColor(r.key) } as CSSProperties} />
            <span>
              <div className="it">{r.title}</div>
              <div className="ia">
                {r.artist} · {r.year || "?"}
                {r.styles.length ? ` · ${r.styles.slice(0, 3).join(", ")}` : ""}
              </div>
            </span>
            <span className="ic hide-small">{r.kind === "talk" ? "Voice" : `${r.bpm ?? "?"} BPM`}</span>
            <span className="ic hide-small">{r.kind === "talk" ? "" : kn ?? "?"}</span>
            <span className="ic h" />
          </Link>
        );
      })}
    </div>
  );
}
