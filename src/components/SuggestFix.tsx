"use client";

// "Suggest a correction" under the BPM/key boxes. Goes to the owner's review list; nothing changes until approved.
import { useState } from "react";
import { NOTES } from "@/lib/music";
import type { DigRecord } from "@/lib/types";

const KEY_OPTIONS = NOTES.flatMap((n, i) => [
  { value: `${i}:maj`, label: `${n} major` },
  { value: `${i}:min`, label: `${n} minor` },
]);

export default function SuggestFix({ record }: { record: DigRecord }) {
  const [open, setOpen] = useState(false);
  const [bpm, setBpm] = useState("");
  const [key, setKey] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordId: record.id, bpm: bpm || null, key: key || null, note }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        setMsg({ ok: true, text: "Thanks! We'll check it and update the record if it's right." });
        setBpm("");
        setKey("");
        setNote("");
      } else {
        setMsg({ ok: false, text: d.error ?? "Couldn't send that. Try again." });
      }
    } catch {
      setMsg({ ok: false, text: "Couldn't reach TabCrate. Try again." });
    }
    setBusy(false);
  };

  if (!open) {
    return (
      <button type="button" className="suggest-link" onClick={() => setOpen(true)}>
        ✎ Suggest a BPM/key correction
      </button>
    );
  }
  return (
    <form className="suggest-form" onSubmit={send}>
      <div className="suggest-row">
        <label>
          BPM
          <input type="number" inputMode="decimal" min={40} max={250} step={0.1} placeholder={record.bpm ? String(record.bpm) : "e.g. 92"} value={bpm} onChange={(e) => setBpm(e.target.value)} />
        </label>
        <label>
          Key
          <select value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">Not sure</option>
            {KEY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Note <span className="hint">(optional: how you checked)</span>
        <input type="text" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {msg && <p className={msg.ok ? "auth-info" : "auth-error"}>{msg.text}</p>}
      <div className="suggest-row">
        <button className="btn primary" disabled={busy || (!bpm && !key)}>{busy ? "Sending…" : "Send suggestion"}</button>
        <button type="button" className="btn ghost" onClick={() => { setOpen(false); setMsg(null); }}>Close</button>
      </div>
    </form>
  );
}
