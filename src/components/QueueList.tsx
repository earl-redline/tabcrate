"use client";

// "Up next" queue and the Favorites list share this component.

import type { CSSProperties } from "react";
import { SORT_OPTIONS } from "@/config/site";
import { keyColor, keyName } from "@/lib/music";
import type { DigRecord, SortId } from "@/lib/types";

interface Props {
  view: "queue" | "favorites";
  onView: (v: "queue" | "favorites") => void;
  items: DigRecord[];
  countText: string;
  emptyText: string;
  favorites: Set<string>;
  sort: SortId;
  onSort: (s: SortId) => void;
  onPick: (r: DigRecord) => void;
}

export default function QueueList({ view, onView, items, countText, emptyText, favorites, sort, onSort, onPick }: Props) {
  return (
    <>
      <div className="list-head" id="list-top">
        <div>
          <h2>{view === "favorites" ? "Your favorites" : "Up next"}</h2>
          <div className="count">{countText}</div>
        </div>
        <div className="row">
          <div className="tabs">
            <button className={`chip${view === "queue" ? " on" : ""}`} onClick={() => onView("queue")}>Up next</button>
            <button className={`chip${view === "favorites" ? " on" : ""}`} onClick={() => onView("favorites")}>♥ Favorites</button>
          </div>
          <select aria-label="Order" value={sort} onChange={(e) => onSort(e.target.value as SortId)}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="list">
        {items.length === 0 && <div className="empty-list">{emptyText}</div>}
        {items.map((r, i) => {
          const kn = keyName(r.key);
          const disc = r.kind === "talk" ? "#e8eaed" : keyColor(r.key);
          return (
            <button key={r.id} className="item" onClick={() => onPick(r)}>
              <span className="pos">{i + 1}</span>
              <span className="disc" style={{ "--c": disc } as CSSProperties} />
              <span>
                <div className="it">{r.title}</div>
                <div className="ia">{r.artist} · {r.year} · {r.styles.join(", ")}</div>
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
