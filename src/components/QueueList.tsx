"use client";

// "Up next", Favorites and History share this component.

import { useState, type CSSProperties } from "react";
import { SORT_OPTIONS } from "@/config/site";
import { keyColor, keyName } from "@/lib/music";
import type { DigRecord, SortId } from "@/lib/types";

export type ListView = "queue" | "favorites" | "history";

const TITLES: Record<ListView, string> = { queue: "Up next", favorites: "Your favorites", history: "History" };

interface Props {
  view: ListView;
  onView: (v: ListView) => void;
  items: DigRecord[];
  countText: string;
  emptyText: string;
  favorites: Set<string>;
  sort: SortId;
  onSort: (s: SortId) => void;
  onPick: (r: DigRecord) => void;
  /** Clears the whole history (asked to confirm first). */
  onClearHistory: () => void;
  /** Copies the current dig's link (the button says "Link copied ✓" for a moment after). */
  onShare: () => void;
  shareLabel: string;
  /** A short message above the list, e.g. which preset is applied, with an optional action. */
  notice?: { text: string; action?: { label: string; onClick: () => void } } | null;
}

export default function QueueList({ view, onView, items, countText, emptyText, favorites, sort, onSort, onPick, onClearHistory, onShare, shareLabel, notice }: Props) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <div className="list-head" id="list-top">
        <div>
          <h2>{TITLES[view]}</h2>
          <div className="count">{countText}</div>
        </div>
        <div className="row">
          <div className="tabs">
            <button className={`chip${view === "queue" ? " on" : ""}`} onClick={() => onView("queue")}>Up next</button>
            <button className={`chip${view === "favorites" ? " on" : ""}`} onClick={() => onView("favorites")}>♥ Favorites</button>
            <button className={`chip${view === "history" ? " on" : ""}`} onClick={() => { setConfirming(false); onView("history"); }}>History</button>
          </div>
          {view === "history" ? (
            confirming ? (
              <span className="confirm">
                Clear your whole history?
                <button className="btn ghost danger" onClick={() => { setConfirming(false); onClearHistory(); }}>Yes, clear it</button>
                <button className="btn ghost" onClick={() => setConfirming(false)}>Cancel</button>
              </span>
            ) : (
              <button className="btn ghost" disabled={!items.length} onClick={() => setConfirming(true)}>Clear history</button>
            )
          ) : (
            <>
              <button className="btn ghost" onClick={onShare}>{shareLabel}</button>
              <select aria-label="Order" value={sort} onChange={(e) => onSort(e.target.value as SortId)}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>
      {notice && view === "queue" && (
        <div className="list-notice" role="status">
          <span>{notice.text}</span>
          {notice.action && <button className="btn ghost" onClick={notice.action.onClick}>{notice.action.label}</button>}
        </div>
      )}
      <div className="list">
        {items.length === 0 && <div className="empty-list">{emptyText}</div>}
        {items.map((r, i) => {
          const kn = keyName(r.key);
          const disc = r.kind === "talk" ? "#e8eaed" : keyColor(r.key);
          return (
            <button key={view === "history" ? `${r.id}-${i}` : r.id} className="item" onClick={() => onPick(r)}>
              <span className="pos">{i + 1}</span>
              <span className="disc" style={{ "--c": disc } as CSSProperties} />
              <span>
                <div className="it">{r.title}</div>
                <div className="ia">{r.artist} · {r.year || "?"}{r.styles.length ? ` · ${r.styles.join(", ")}` : ""}</div>
              </span>
              <span className="ic hide-small">{r.kind === "talk" ? "Voice" : `${r.bpm ?? "?"} BPM`}</span>
              <span className="ic hide-small">{r.kind === "talk" ? "" : kn ?? "?"}</span>
              <span className="ic h">{favorites.has(r.id) ? "♥" : ""}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
