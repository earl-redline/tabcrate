"use client";

// The owner's review list for BPM/key suggestions.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { keyName } from "@/lib/music";
import type { Mode } from "@/lib/types";

interface Suggestion {
  id: number;
  bpm: number | null;
  key_root: number | null;
  key_mode: Mode | null;
  note: string | null;
  created_at: string;
  record: {
    id: number; artist: string; title: string; year: number | null;
    bpm: number | null; key_root: number | null; key_mode: Mode | null;
    bpm_source: string | null; key_source: string | null;
    youtube_id: string | null; archive_item: string | null;
  } | null;
}

const kn = (root: number | null, mode: Mode | null) => (root == null || !mode ? "?" : keyName({ root, mode }));

export default function AdminReview() {
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/suggestions");
    const d = await res.json().catch(() => ({}));
    if (d.ok) setItems(d.suggestions);
    else setError(d.error ?? "Couldn't load suggestions.");
  }, []);
  useEffect(() => { load(); }, [load]);

  const review = async (id: number, status: "approved" | "rejected") => {
    const res = await fetch("/api/suggestions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const d = await res.json().catch(() => ({}));
    if (d.ok) setItems((prev) => (prev ?? []).filter((s) => s.id !== id));
    else setError(d.error ?? "Couldn't save that.");
  };

  if (error) return <p className="auth-error">{error}</p>;
  if (!items) return <p className="hint">Loading…</p>;
  if (!items.length) return <p className="auth-info">No suggestions waiting. 🎉</p>;
  return (
    <ul className="review-list">
      {items.map((s) => {
        const r = s.record;
        const listen = r?.archive_item
          ? `https://archive.org/details/${r.archive_item}`
          : r?.youtube_id ? `https://www.youtube.com/watch?v=${r.youtube_id}` : null;
        return (
          <li key={s.id}>
            <div className="review-title">
              <b>{r?.title ?? "Deleted record"}</b> – {r?.artist}{r?.year ? ` (${r.year})` : ""}
              {listen && <> · <a href={listen} target="_blank" rel="noopener noreferrer">listen ↗</a></>}
            </div>
            <table className="review-table">
              <tbody>
                <tr><th></th><th>Now</th><th>Suggested</th></tr>
                <tr><td>BPM</td><td>{r?.bpm ?? "?"}{r?.bpm_source ? <span className="hint"> ({r.bpm_source})</span> : null}</td><td><b>{s.bpm ?? "—"}</b></td></tr>
                <tr><td>Key</td><td>{kn(r?.key_root ?? null, r?.key_mode ?? null)}{r?.key_source ? <span className="hint"> ({r.key_source})</span> : null}</td><td><b>{s.key_root == null ? "—" : kn(s.key_root, s.key_mode)}</b></td></tr>
              </tbody>
            </table>
            {s.note && <p className="hint">Note: {s.note}</p>}
            <div className="auth-row">
              <button className="btn primary" onClick={() => review(s.id, "approved")}>Approve</button>
              <button className="btn ghost" onClick={() => review(s.id, "rejected")}>Reject</button>
              <span className="hint">{new Date(s.created_at).toLocaleDateString()}</span>
            </div>
          </li>
        );
      })}
      <li className="hint"><Link href="/">Back to digging</Link></li>
    </ul>
  );
}
