"use client";

// The digging page: holds the state (section, filters, current record, queue, favorites)
// and wires the pieces together. Each piece lives in its own file in this folder.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildQueue, emptyFilters, eraOf, matches, ordered, shuffledIds } from "@/lib/filtering";
import type { DigRecord, FilterState, SectionId, SortId } from "@/lib/types";
import FilterRail from "./FilterRail";
import Header from "./Header";
import NowPlaying from "./NowPlaying";
import QueueList from "./QueueList";

const FAVORITES_KEY = "tabcrate-favorites";

export default function Digger({ records }: { records: DigRecord[] }) {
  const [section, setSection] = useState<SectionId>("music");
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [current, setCurrent] = useState<DigRecord | null>(null);
  const [played, setPlayed] = useState<string[]>([]);
  const [sort, setSort] = useState<SortId>("random");
  const [shuffle, setShuffle] = useState<string[]>(() => records.map((r) => r.id));
  const [view, setView] = useState<"queue" | "favorites">("queue");
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Shuffle and load favorites in the browser only (avoids a server/browser mismatch).
  useEffect(() => {
    setShuffle(shuffledIds(records));
    try {
      const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
      if (Array.isArray(saved)) setFavorites(new Set(saved));
    } catch {
      /* storage unavailable: favorites just won't persist */
    }
  }, [records]);

  const eras = useMemo(() => [...new Set(records.map((r) => eraOf(r.year)))].sort(), [records]);
  const regions = useMemo(() => [...new Set(records.map((r) => r.region))], [records]);

  const matching = useMemo(
    () => ordered(records.filter((r) => matches(r, section, filters)), sort, shuffle),
    [records, section, filters, sort, shuffle],
  );
  const queue = useMemo(() => buildQueue(matching, current?.id ?? null, played), [matching, current, played]);

  const dig = useCallback(() => {
    const next = queue.items[0];
    if (!next) return;
    setPlayed((p) => (queue.recycled ? (current ? [current.id] : []) : current ? [...p, current.id] : p));
    setCurrent(next);
  }, [queue, current]);

  const pick = (r: DigRecord) => {
    if (current) setPlayed((p) => [...p, current.id]);
    setCurrent(r);
    if (window.innerWidth < 900) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const changeFilters = (f: FilterState) => {
    setFilters(f);
    setPlayed([]);
  };
  const changeSection = (s: SectionId) => {
    if (s === section) return;
    setSection(s);
    setCurrent(null);
    setPlayed([]);
  };
  const changeSort = (s: SortId) => {
    setSort(s);
    if (s === "random") setShuffle(shuffledIds(records));
  };

  const toggleFavorite = () => {
    if (!current) return;
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(current.id)) next.delete(current.id);
      else next.add(current.id);
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Space bar digs (unless you're typing or on a control).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === " " && !target.closest("input,button,select,a,summary,textarea")) {
        e.preventDefault();
        dig();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dig]);

  const favoriteRecords = records.filter((r) => favorites.has(r.id));
  const noun = { music: "records", wild: "records and voice clips", talk: "voice records" }[section];
  const listItems = view === "favorites" ? favoriteRecords : queue.items;
  const countText =
    view === "favorites"
      ? `${favoriteRecords.length} saved · music and dialogue`
      : queue.total
        ? `Next ${queue.items.length} of ${queue.total} matching ${noun}`
        : "";
  const emptyText =
    view === "favorites"
      ? "No favorites yet. Hit ♡ Favorite on a record to keep it here."
      : "Nothing matches all these filters. Loosen one, or turn on half/double time or compatible keys.";

  return (
    <>
      <Header
        favoriteCount={favorites.size}
        onFavorites={() => {
          setView("favorites");
          document.getElementById("list-top")?.scrollIntoView({ behavior: "smooth" });
        }}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen((o) => !o)}
      />
      <div className="wrap">
        <FilterRail
          open={filtersOpen}
          section={section}
          onSection={changeSection}
          filters={filters}
          onChange={changeFilters}
          records={records}
          eras={eras}
          regions={regions}
        />
        <main className="main">
          <NowPlaying
            record={current}
            isFavorite={!!current && favorites.has(current.id)}
            onDig={dig}
            onToggleFavorite={toggleFavorite}
          />
          <QueueList
            view={view}
            onView={setView}
            items={listItems}
            countText={countText}
            emptyText={emptyText}
            favorites={favorites}
            sort={sort}
            onSort={changeSort}
            onPick={pick}
          />
        </main>
      </div>
      <footer className="site-footer">
        <span>TabCrate</span>
        <Link href="/credits">Data credits</Link>
        <span>
          BPM and key data by <a href="https://getsongbpm.com">GetSongBPM</a>
        </span>
      </footer>
    </>
  );
}
