"use client";

// The digging page: holds the state (section, filters, current record, queue, favorites, history)
// and wires the pieces together. Records come from /api/dig, a page at a time.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FETCH_SIZE, QUEUE_SIZE } from "@/config/site";
import { presetFor, type PresetId } from "@/lib/query";
import type { DigRecord, FilterOptions, FilterState, SectionId, SortId } from "@/lib/types";
import { track } from "@/lib/track";
import { digStateToQuery, paramsToDigState, type DigState } from "@/lib/urlState";
import FilterRail from "./FilterRail";
import Header from "./Header";
import LoginPrompt from "./LoginPrompt";
import NowPlaying from "./NowPlaying";
import { preloadPlayer, startPlayback } from "./Player";
import QueueList, { type ListView } from "./QueueList";

const FAVORITES_KEY = "tabcrate-favorites"; // old browser-only favorites, moved to the account on first visit
const HISTORY_SIZE = 500; // the database keeps the same number (play_history_trim)
const PROMPT_KEY = "tabcrate-login-prompt"; // the first-visit log-in offer was closed

const PRESET_NAMES: Record<PresetId, string> = { artist: "More from this artist", label: "More from this label", like: "More like this" };

interface Notice {
  text: string;
  action?: { label: string; onClick: () => void };
}

interface Props {
  options: FilterOptions;
  startupError: string | null;
  /** Section, order, shuffle and filters read from the URL (a shared link opens the same dig). */
  initial: DigState;
}

export default function Digger({ options, startupError, initial }: Props) {
  const [section, setSection] = useState<SectionId>(initial.section);
  const [filters, setFilters] = useState<FilterState>(initial.filters);
  const [sort, setSort] = useState<SortId>(initial.sort);
  const [seed, setSeed] = useState(initial.seed);

  const [queue, setQueue] = useState<DigRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [loading, setLoading] = useState(!startupError);
  const [error, setError] = useState<string | null>(startupError);

  const [current, setCurrent] = useState<DigRecord | null>(null);
  const [previous, setPrevious] = useState<DigRecord | null>(null); // one step of "Back"

  const [view, setView] = useState<ListView>("queue");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteRecords, setFavoriteRecords] = useState<DigRecord[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [history, setHistory] = useState<DigRecord[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [accountChecked, setAccountChecked] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [shareLabel, setShareLabel] = useState("Share this dig");

  const requestId = useRef(0);
  // Fetch YouTube's player script as soon as the page opens, so the first Dig doesn't wait for it.
  useEffect(() => preloadPlayer(), []);
  const currentRef = useRef<DigRecord | null>(null);
  currentRef.current = current;
  // Set by a "More like this" preset: when its first page arrives, dig from it (or say nothing matched).
  const pendingPreset = useRef<{ name: string; skipped: string[]; undo: () => void } | null>(null);

  // Who's here? /api/account answers 401 for visitors without an account, so the site works for them too.
  useEffect(() => {
    let alive = true;
    fetch("/api/account", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive) return;
        setSignedIn(data?.ok === true);
        setAccountChecked(true);
      })
      .catch(() => {
        if (alive) setAccountChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // First visit without an account: offer to log in, once. Closing it keeps the site fully usable.
  useEffect(() => {
    if (!accountChecked || signedIn) return;
    try {
      if (localStorage.getItem(PROMPT_KEY)) return;
    } catch {
      /* storage unavailable: show it anyway */
    }
    setPromptOpen(true);
  }, [accountChecked, signedIn]);

  const closePrompt = () => {
    setPromptOpen(false);
    try {
      localStorage.setItem(PROMPT_KEY, "1");
    } catch {
      /* ignore */
    }
  };
  const needAccount = () => setPromptOpen(true);

  // Favorites from the account, once we know there is one
  // (moving any favorites saved in this browser before accounts existed).
  useEffect(() => {
    if (!signedIn) return;
    (async () => {
      let ids: string[] = [];
      try {
        const res = await fetch("/api/favorites");
        const data = await res.json();
        if (data.ok) ids = data.ids;
      } catch {
        /* offline: start with none */
      }
      try {
        const old = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
        const missing = Array.isArray(old) ? old.map(String).filter((id: string) => !ids.includes(id)) : [];
        if (missing.length) {
          const res = await fetch("/api/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: missing }),
          });
          if (!res.ok) throw new Error("couldn't move old favorites"); // keep them in the browser for next time
          ids = [...missing, ...ids];
        }
        localStorage.removeItem(FAVORITES_KEY);
      } catch {
        /* storage unavailable */
      }
      setFavorites(ids);
    })();
  }, [signedIn]);

  // Keep the address bar matching the dig, so any dig can be shared or bookmarked.
  useEffect(() => {
    const q = digStateToQuery({ section, sort, seed, filters });
    window.history.replaceState(null, "", q ? `/?${q}` : "/");
  }, [section, sort, seed, filters]);

  // A shared link, or the browser's Back/Forward: read the state back from the URL.
  useEffect(() => {
    const onPop = () => {
      const next = paramsToDigState(new URLSearchParams(window.location.search), seed);
      setSection(next.section);
      setSort(next.sort);
      setSeed(next.seed);
      setFilters(next.filters);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [seed]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      track("share_dig_copied");
      setShareLabel("Link copied ✓");
    } catch {
      setShareLabel("Couldn't copy");
    }
    setTimeout(() => setShareLabel("Share this dig"), 1600);
  };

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
        const now = currentRef.current;
        const items = page.items.filter((r) => r.id !== now?.id); // don't queue the record that's playing
        setTotal(page.total);
        setNextOffset(page.items.length);
        setError(null);
        const preset = pendingPreset.current;
        pendingPreset.current = null;
        if (preset && items.length) {
          // Dig from the new queue: play its first record (Back returns to the one you were on).
          setPrevious(now);
          setCurrent(items[0]);
          setQueue(items.slice(1));
          const left = preset.skipped.length ? ` · left out (unknown on this record): ${preset.skipped.join(", ")}` : "";
          setNotice({ text: `Filters set to “${preset.name}”${left}.`, action: { label: "↶ Previous filters", onClick: preset.undo } });
        } else {
          setQueue(items);
          if (preset) {
            setNotice({
              text: `Nothing else matches “${preset.name}” for this record.`,
              action: { label: "↶ Back to your previous filters", onClick: preset.undo },
            });
          }
        }
      } catch (e) {
        pendingPreset.current = null;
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
      startPlayback(next); // inside the click/key press, so the sound can start straight away
      setPrevious(current);
      setCurrent(next);
      setQueue((q) => q.filter((r) => r.id !== next.id));
    },
    [current],
  );

  const dig = useCallback(() => {
    track("dig_pressed");
    if (queue[0]) {
      playNext(queue[0]);
    } else if (total > 0 && !loading) {
      setSeed(Math.random()); // went through everything: reshuffle and start again
    }
  }, [queue, total, loading, playNext]);

  // One step back: return to the previous record; the current one goes back to the front of the queue.
  const back = () => {
    if (!previous) return;
    startPlayback(previous);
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
    setNotice(null);
    resetQueue();
  };
  const changeSection = (s: SectionId) => {
    if (s === section) return;
    setNotice(null);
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

  // History: clicking an entry plays it again without touching the filters or the queue.
  const playFromHistory = (r: DigRecord) => {
    startPlayback(r);
    if (r.id !== current?.id) setPrevious(current);
    setCurrent(r);
    if (window.innerWidth < 900) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // A record started playing: save it to History (the database merges a repeat and keeps the last 500).
  // Without an account there is nowhere to save it, so it's skipped quietly.
  const logPlay = useCallback((r: DigRecord) => {
    track("play_started", [{ type: "source", value: r.audioUrl ? "archive" : "youtube" }]);
    if (!signedIn) return;
    setHistory((h) => (h[0]?.id === r.id ? h : [r, ...h].slice(0, HISTORY_SIZE)));
    fetch("/api/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id }) }).catch(() => {
      /* not saved this time; digging carries on */
    });
  }, [signedIn]);

  const clearHistory = async () => {
    try {
      const res = await fetch("/api/history", { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      setHistory([]);
      setHistoryError(null);
    } catch {
      setHistoryError("Couldn't clear your history. Try again in a moment.");
    }
  };

  // Load History from the account each time the list is opened.
  useEffect(() => {
    if (view !== "history" || !signedIn) return;
    fetch("/api/history")
      .then((r) => r.json())
      .then((b) => {
        if (!b.ok) throw new Error(b.error);
        setHistory((b.items as { record: DigRecord }[]).map((e) => e.record));
        setHistoryError(null);
      })
      .catch(() => setHistoryError("Couldn't load your history. Try again in a moment."));
  }, [view, signedIn]);

  // "More from this artist / label" and "More like this": replace the filters with the preset (shown in the
  // rail, so it can be tweaked or cleared), then dig from the new queue when it arrives.
  const applyPreset = (r: DigRecord, id: PresetId) => {
    const preset = presetFor(r, id);
    if (!preset) return;
    track("preset_used", [{ type: "variant", value: id }]);
    const before = { section, filters };
    const undo = () => {
      pendingPreset.current = null;
      setNotice(null);
      setSection(before.section);
      setFilters(before.filters);
      resetQueue();
    };
    const name = r.kind === "talk" && id === "artist" ? "More from this speaker" : PRESET_NAMES[id];
    pendingPreset.current = { name, skipped: preset.skipped, undo };
    setNotice({ text: `Digging “${name}”…` });
    setSection(preset.section); // stays on the record that's playing (no reset like a section switch)
    setFilters(preset.filters);
    setView("queue");
    resetQueue();
    document.getElementById("list-top")?.scrollIntoView({ behavior: "smooth" });
  };

  const toggleFavorite = async () => {
    if (!current) return;
    if (!signedIn) {
      needAccount();
      return;
    }
    const id = current.id;
    const adding = !favorites.includes(id);
    track("favorite_toggled", [{ type: "variant", value: adding ? "added" : "removed" }]);
    setFavorites((prev) => (adding ? [id, ...prev.filter((x) => x !== id)] : prev.filter((x) => x !== id)));
    try {
      const res = adding
        ? await fetch("/api/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })
        : await fetch(`/api/favorites?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      // Put it back the way it was if saving failed.
      setFavorites((prev) => (adding ? prev.filter((x) => x !== id) : [id, ...prev]));
    }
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

  // Keyboard shortcuts: Space digs, B goes back, F favorites, S jumps to the filters, ? shows the list.
  // Ignored while typing in a box (and with Ctrl/Cmd/Alt held, so browser shortcuts still work).
  const [showKeys, setShowKeys] = useState(false);
  const keyActions = useRef({ dig, back, toggleFavorite });
  keyActions.current = { dig, back, toggleFavorite };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest("input,select,textarea,[contenteditable='true']")) return;
      const a = keyActions.current;
      if (e.key === " ") {
        if (target.closest("button,a,summary")) return; // Space presses the focused button instead
        e.preventDefault();
        a.dig();
      } else if (e.key === "b" || e.key === "B") {
        a.back();
      } else if (e.key === "f" || e.key === "F") {
        a.toggleFavorite();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        setFiltersOpen(true);
        const rail = document.querySelector<HTMLElement>(".rail");
        rail?.scrollIntoView({ behavior: "smooth", block: "start" });
        rail?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
      } else if (e.key === "?") {
        setShowKeys((v) => !v);
      } else if (e.key === "Escape") {
        setShowKeys(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Esc closes the filter drawer on mobile.
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  // Favorites and History live in the account: offer to log in instead of opening an empty list.
  const changeView = (v: ListView) => {
    if ((v === "favorites" || v === "history") && !signedIn) {
      needAccount();
      return;
    }
    setView(v);
  };

  const favSet = new Set(favorites);
  const noun = { music: "records", wild: "records and voice clips", talk: "voice records" }[section];
  const shown = view === "favorites" ? favoriteRecords : view === "history" ? history : queue.slice(0, QUEUE_SIZE);
  const countText =
    view === "favorites"
      ? `${favorites.length} saved · music and dialogue`
      : view === "history"
        ? historyError && history.length
          ? historyError
          : history.length
          ? `${history.length} played · newest first · last ${HISTORY_SIZE} kept`
          : ""
      : loading
        ? "Digging…"
        : total
          ? `Next ${shown.length} of ${total.toLocaleString()} matching ${noun}`
          : "";
  const emptyText =
    view === "favorites"
      ? "No favorites yet. Hit ♡ Favorite on a record to keep it here."
      : view === "history"
        ? historyError ?? "Nothing here yet. Records you play show up here, newest first."
      : error ??
        (loading
          ? "Digging…"
          : "Nothing matches all these filters. Loosen one, or turn on half/double time or compatible keys.");

  return (
    <>
      <Header
        favoriteCount={favorites.length}
        signedIn={signedIn}
        onFavorites={() => {
          if (!signedIn) {
            needAccount();
            return;
          }
          setView("favorites");
          document.getElementById("list-top")?.scrollIntoView({ behavior: "smooth" });
        }}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen((o) => !o)}
      />
      <div className="wrap">
        <FilterRail open={filtersOpen} section={section} onSection={changeSection} filters={filters} onChange={changeFilters} options={options} onClose={() => setFiltersOpen(false)} />
        <main className="main">
          <NowPlaying
            record={current}
            isFavorite={!!current && favSet.has(current.id)}
            canGoBack={!!previous}
            signedIn={signedIn}
            onNeedAccount={needAccount}
            onDig={dig}
            onBack={back}
            onToggleFavorite={toggleFavorite}
            onStart={logPlay}
            onPreset={applyPreset}
          />
          <QueueList
            view={view}
            onView={changeView}
            items={shown}
            countText={countText}
            emptyText={emptyText}
            favorites={favSet}
            sort={sort}
            onSort={changeSort}
            onPick={view === "history" ? playFromHistory : pick}
            onClearHistory={clearHistory}
            onShare={share}
            shareLabel={shareLabel}
            notice={notice}
          />
        </main>
      </div>
      <LoginPrompt open={promptOpen} onClose={closePrompt} />
      {showKeys && (
        <div className="keys-help" role="dialog" aria-label="Keyboard shortcuts">
          <b>Keyboard shortcuts</b>
          <ul>
            <li><kbd>Space</kbd> Dig</li>
            <li><kbd>B</kbd> Back to the last record</li>
            <li><kbd>F</kbd> Favorite / unfavorite</li>
            <li><kbd>S</kbd> Jump to the filters</li>
            <li><kbd>?</kbd> Show or hide this list</li>
          </ul>
          <button type="button" className="btn ghost" onClick={() => setShowKeys(false)}>Close</button>
        </div>
      )}
    </>
  );
}
