"use client";

// The digging page: holds the state (section, filters, current record, queue, favorites)
// and wires the pieces together. Records come from /api/dig, a page at a time.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FETCH_SIZE, QUEUE_SIZE, SITE } from "@/config/site";
import { emptyFilters } from "@/lib/query";
import { reportLink } from "@/lib/report";
import type { DigRecord, FilterOptions, FilterState, SectionId, SortId } from "@/lib/types";
import FilterRail from "./FilterRail";
import Header from "./Header";
import NowPlaying from "./NowPlaying";
import QueueList from "./QueueList";

const FAVORITES_KEY = "tabcrate-favorites";

interface Props {
  options: FilterOptions;
  startupError: string | null;
}

export default function Digger({ options, startupError }: Props) {
  const [section, setSection] = useState<SectionId>("music");
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [sort, setSort] = useState<SortId>("random");
  const [seed, setSeed] = useState(0.5);

  const [queue, setQueue] = useState<DigRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [loading, setLoading] = useState(!startupError);
  const [error, setError] = useState<string | null>(startupError);

  const [current, setCurrent] = useState<DigRecord | null>(null);
  const [previous, setPrevious] = useState<DigRecord | null>(null); // one step of "Back"

  const [view, setView] = useState<"queue" | "favorites">("queue");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteRecords, setFavoriteRecords] = useState<DigRecord[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const requestId = useRef(0);

  // Browser-only setup: a random shuffle seed and saved favorites.
  useEffect(() => {
    setSeed(Math.random());
    try {
      const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
      if (Array.isArray(saved)) setFavorites(saved.map(String));
    } catch {
      /* storage unavailable: favorites just won't persist */
    }
  }, []);

  const fetchPage = useCallback(
    async (offset: number) => {
      const params = new URLSearchParams({
        section,
        sort,
        seed: String(seed),
        offset: String(offset),
        limit: String(FETCH_SIZE),
        filters: JSON.stringify(filters),
      });
      const res = await fetch(`/api/dig?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Something went wrong.");
      return body as { total: number; items: DigRecord[] };
    },
    [section, sort, seed, filters],
  );

  // New filters, section, order or shuffle seed: load a fresh queue (short pause while typing BPM).
  useEffect(() => {
    if (startupError) return;
    const id = ++requestId.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const page = await fetchPage(0);
        if (id !== requestId.current) return;
        setQueue(page.items);
        setTotal(page.total);
        setNextOffset(page.items.length);
        setError(null);
      } catch (e) {
        if (id === requestId.current) setError((e as Error).message);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchPage, startupError]);

  // Keep the queue topped up as records get played (one top-up at a time).
  const topping = useRef(false);
  useEffect(() => {
    if (loading || topping.current || queue.length >= QUEUE_SIZE || nextOffset >= total) return;
    const id = requestId.current;
    topping.current = true;
    fetchPage(nextOffset)
      .then((page) => {
        if (id !== requestId.current) return;
        setQueue((q) => {
          const have = new Set(q.map((r) => r.id));
          return [...q, ...page.items.filter((r) => !have.has(r.id) && r.id !== current?.id)];
        });
        setNextOffset((o) => o + Math.max(page.items.length, 1));
      })
      .catch(() => {
        /* try again on the next dig */
      })
      .finally(() => {
        topping.current = false;
      });
  }, [queue.length, nextOffset, total, loading, fetchPage, current]);

  const playNext = useCallback(
    (next: DigRecord) => {
      setPrevious(current);
      setCurrent(next);
      setQueue((q) => q.filter((r) => r.id !== next.id));
    },
    [current],
  );

  const dig = useCallback(() => {
    if (queue[0]) {
      playNext(queue[0]);
    } else if (total > 0 && !loading) {
      setSeed(Math.random()); // went through everything: reshuffle and start again
    }
  }, [queue, total, loading, playNext]);

  // One step back: return to the previous record; the current one goes back to the front of the queue.
  const back = () => {
    if (!previous) return;
    const now = current;
    setCurrent(previous);
    setPrevious(null);
    if (now) setQueue((q) => [now, ...q.filter((r) => r.id !== now.id)]);
  };

  const pick = (r: DigRecord) => {
    playNext(r);
    if (window.innerWidth < 900) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resetQueue = () => {
    setQueue([]);
    setNextOffset(0);
  };
  const changeFilters = (f: FilterState) => {
    setFilters(f);
    resetQueue();
  };
  const changeSection = (s: SectionId) => {
    if (s === section) return;
    setSection(s);
    setCurrent(null);
    setPrevious(null);
    resetQueue();
  };
  const changeSort = (s: SortId) => {
    setSort(s);
    if (s === "random") setSeed(Math.random());
    resetQueue();
  };

  const toggleFavorite = () => {
    if (!current) return;
    setFavorites((prev) => {
      const next = prev.includes(current.id) ? prev.filter((id) => id !== current.id) : [...prev, current.id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Load favorite records when the Favorites list is open.
  useEffect(() => {
    if (view !== "favorites") return;
    if (!favorites.length) {
      setFavoriteRecords([]);
      return;
    }
    fetch(`/api/records?ids=${favorites.join(",")}`)
      .then((r) => r.json())
      .then((b) => {
        const items: DigRecord[] = Array.isArray(b.items) ? b.items : [];
        const byId = new Map(items.map((r) => [r.id, r]));
        setFavoriteRecords(favorites.map((id) => byId.get(id)).filter((r): r is DigRecord => !!r));
      })
      .catch(() => setFavoriteRecords([]));
  }, [view, favorites]);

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

  const favSet = new Set(favorites);
  const noun = { music: "records", wild: "records and voice clips", talk: "voice records" }[section];
  const shown = view === "favorites" ? favoriteRecords : queue.slice(0, QUEUE_SIZE);
  const countText =
    view === "favorites"
      ? `${favorites.length} saved · music and dialogue`
      : loading
        ? "Digging…"
        : total
          ? `Next ${shown.length} of ${total.toLocaleString()} matching ${noun}`
          : "";
  const emptyText =
    view === "favorites"
      ? "No favorites yet. Hit ♡ Favorite on a record to keep it here."
      : error ??
        (loading
          ? "Digging…"
          : filters.search.trim()
            ? `Nothing in ${section === "music" ? "Music" : section === "talk" ? "Dialogue" : "Wildcard"} matches "${filters.search.trim()}" with these filters. Try another section, clear some filters, or check the spelling.`
            : "Nothing matches all these filters. Loosen one, or turn on half/double time or compatible keys.");

  return (
    <>
      <Header
        favoriteCount={favorites.length}
        onFavorites={() => {
          setView("favorites");
          document.getElementById("list-top")?.scrollIntoView({ behavior: "smooth" });
        }}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen((o) => !o)}
      />
      <div className="wrap">
        <FilterRail open={filtersOpen} section={section} onSection={changeSection} filters={filters} onChange={changeFilters} options={options} />
        <main className="main">
          <NowPlaying
            record={current}
            isFavorite={!!current && favSet.has(current.id)}
            canGoBack={!!previous}
            onDig={dig}
            onBack={back}
            onToggleFavorite={toggleFavorite}
          />
          <QueueList
            view={view}
            onView={setView}
            items={shown}
            countText={countText}
            emptyText={emptyText}
            favorites={favSet}
            sort={sort}
            onSort={changeSort}
            onPick={pick}
          />
        </main>
      </div>
      <footer className="site-footer">
        <span>TabCrate · {options.total.toLocaleString()} records and growing</span>
        <Link href="/credits">Data credits</Link>
        <a href={reportLink()}>Report a problem ({SITE.reportEmail})</a>
      </footer>
    </>
  );
}
