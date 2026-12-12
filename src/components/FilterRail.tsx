"use client";

// The left filter rail: section switch (Music | Wildcard | Dialogue) and every filter.
// Genres, styles, eras, regions and sources come from the database (with counts);
// section names, dialogue types and themes come from src/config/site.ts.

import { DIALOGUE_TYPES, SECTIONS, STYLE_LIMIT, THEMES } from "@/config/site";
import { NOTES } from "@/lib/music";
import { EXCLUDE_GROUPS, eraLabel } from "@/lib/query";
import type { ChipGroup, ExcludeGroup, FilterOptions, FilterState, SectionId } from "@/lib/types";

const canExclude = (g: ChipGroup): g is ExcludeGroup => (EXCLUDE_GROUPS as ChipGroup[]).includes(g);

interface Props {
  open: boolean;
  section: SectionId;
  onSection: (s: SectionId) => void;
  filters: FilterState;
  onChange: (f: FilterState) => void;
  options: FilterOptions;
  /** Closes the drawer on mobile (the rail is always shown on desktop). */
  onClose: () => void;
}

/** Styles to offer: the most common ones under the chosen genres (or overall). */
function stylesFor(options: FilterOptions, genres: string[]): string[] {
  const list = genres.length ? options.styles.filter((s) => genres.includes(s.genre)) : options.styles;
  return list.slice(0, STYLE_LIMIT).map((s) => s.name);
}

export default function FilterRail({ open, section, onSection, filters, onChange, options, onClose }: Props) {
  // Splice-style: click the bubble to include it; click its "−" to leave it out.
  const toggleExclude = (group: ExcludeGroup, value: string) => {
    const current = filters.exclude[group];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    onChange({
      ...filters,
      exclude: { ...filters.exclude, [group]: next },
      chips: { ...filters.chips, [group]: filters.chips[group].filter((v) => v !== value) },
    });
  };
  const toggle = (group: ChipGroup, value: string) => {
    if (canExclude(group) && filters.exclude[group].includes(value)) {
      toggleExclude(group, value);
      return;
    }
    const current = filters.chips[group];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    const chips = { ...filters.chips, [group]: next };
    if (group === "genre" && next.length) {
      const allowed = options.styles.filter((s) => next.includes(s.genre)).map((s) => s.name);
      chips.style = chips.style.filter((s) => allowed.includes(s));
    }
    onChange({ ...filters, chips });
  };
  const clear = (group: ChipGroup) =>
    onChange({
      ...filters,
      chips: { ...filters.chips, [group]: [] },
      exclude: canExclude(group) ? { ...filters.exclude, [group]: [] } : filters.exclude,
      compatibleKeys: group === "key" ? false : filters.compatibleKeys,
    });
  const chip = (group: ChipGroup, value: string, label = value, count?: number) => {
    const on = filters.chips[group].includes(value);
    const off = canExclude(group) && filters.exclude[group].includes(value);
    const bubble = (
      <button
        key={canExclude(group) ? undefined : value}
        className={`chip${on ? " on" : ""}${off ? " out" : ""}`}
        aria-pressed={on}
        title={off ? "Left out: click to bring back" : undefined}
        onClick={() => toggle(group, value)}
      >
        {label}
        {count != null && <span className="n"> {count}</span>}
      </button>
    );
    if (!canExclude(group)) return bubble;
    return (
      <span key={value} className="chipwrap">
        {bubble}
        <button
          className={`minus${off ? " on" : ""}`}
          aria-pressed={off}
          aria-label={off ? `Bring back ${label}` : `Leave out ${label}`}
          title={off ? "Bring back" : "Leave out"}
          onClick={() => toggleExclude(group, value)}
        >
          −
        </button>
      </span>
    );
  };
  const head = (title: string, group?: ChipGroup, onClear?: () => void) => (
    <div className="fhead">
      <h3>{title}</h3>
      <button className="clear" onClick={onClear ?? (() => group && clear(group))}>clear</button>
    </div>
  );
  const note = SECTIONS.find((s) => s.id === section)?.note;
  const styles = stylesFor(options, filters.chips.genre);
  const styleCount = new Map(options.styles.map((s) => [s.name, s.n]));
  // Keep selected styles visible even if they fall outside the top list.
  const shownStyles = [...new Set([...filters.chips.style, ...styles])];

  return (
    <aside className={`rail${open ? " open" : ""}`} aria-label="Filters">
      <div className="rail-top">
        <div className="seg" role="tablist">
          {SECTIONS.map((s) => (
            <button key={s.id} role="tab" aria-selected={section === s.id} className={section === s.id ? "on" : ""} onClick={() => onSection(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <button className="btn ghost rail-done mobile-only" onClick={onClose}>Done</button>
      </div>
      <p className="note">{note}</p>
      <p className="note">Click a bubble to include it. Click its − to leave it out.</p>

      {/* Set by "More from this artist / speaker / label" on a record; click the bubble or "clear" to remove. */}
      {filters.chips.artist.length > 0 && (
        <>
          {head(section === "talk" ? "Speaker" : "Artist", "artist")}
          <div className="chips">{filters.chips.artist.map((v) => chip("artist", v))}</div>
        </>
      )}
      {filters.chips.label.length > 0 && (
        <>
          {head("Label", "label")}
          <div className="chips">{filters.chips.label.map((v) => chip("label", v))}</div>
        </>
      )}

      {section === "music" && (
        <>
          {head("Genre", "genre")}
          <div className="chips">{options.genres.map((g) => chip("genre", g.name, g.name, g.n))}</div>
          {head("Style", "style")}
          <div className="chips">
            {shownStyles.length ? shownStyles.map((s) => chip("style", s, s, styleCount.get(s))) : <span className="note">Styles appear as records arrive.</span>}
          </div>
          {head("Major / minor", "mode")}
          <div className="modes">
            {chip("mode", "maj", "Major")}
            {chip("mode", "min", "Minor")}
          </div>
          {head("Key", "key")}
          <div className="lbl">Major</div>
          <div className="keys">{NOTES.map((n, i) => chip("key", `${i}maj`, n))}</div>
          <div className="lbl">Minor</div>
          <div className="keys">{NOTES.map((n, i) => chip("key", `${i}min`, `${n}m`))}</div>
          <label className="check">
            <input type="checkbox" checked={filters.compatibleKeys} onChange={(e) => onChange({ ...filters, compatibleKeys: e.target.checked })} />
            <span>Include compatible keys<small>Relative major/minor and neighbours on the Camelot wheel</small></span>
          </label>
          {head("BPM", undefined, () => onChange({ ...filters, bpmMin: "", bpmMax: "", halfDouble: false }))}
          <div className="row">
            <input className="num" type="number" inputMode="numeric" placeholder="Min" aria-label="Minimum BPM" value={filters.bpmMin} onChange={(e) => onChange({ ...filters, bpmMin: e.target.value })} />
            <span>to</span>
            <input className="num" type="number" inputMode="numeric" placeholder="Max" aria-label="Maximum BPM" value={filters.bpmMax} onChange={(e) => onChange({ ...filters, bpmMax: e.target.value })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={filters.halfDouble} onChange={(e) => onChange({ ...filters, halfDouble: e.target.checked })} />
            <span>Count half and double time<small>A 70 BPM record matches a 140 search</small></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={filters.hideUnknown} onChange={(e) => onChange({ ...filters, hideUnknown: e.target.checked })} />
            <span>Hide records with unknown BPM or key</span>
          </label>
        </>
      )}

      {section === "wild" && (
        <>
          {head("Theme", "theme")}
          <div className="chips">{THEMES.map((t) => chip("theme", t, t, options.themes[t] ?? 0))}</div>
          <p className="note" style={{ marginTop: 8 }}>Themes cut across music and dialogue. More arrive as the crate grows.</p>
          {head("Show", "type")}
          <div className="chips">
            {chip("type", "music", "Music")}
            {chip("type", "talk", "Dialogue")}
          </div>
        </>
      )}

      {section === "talk" && (
        <>
          {head("Dialogue type", "talk")}
          <div className="chips">{DIALOGUE_TYPES.map((t) => chip("talk", t, t, options.talk[t] ?? 0))}</div>
        </>
      )}

      {head("Era", "era")}
      <div className="chips">{options.eras.map((d) => chip("era", String(d), eraLabel(d)))}</div>
      {head("Years", undefined, () => onChange({ ...filters, yearMin: "", yearMax: "" }))}
      <div className="row">
        <input className="num" type="number" inputMode="numeric" placeholder="From" aria-label="From year" value={filters.yearMin} onChange={(e) => onChange({ ...filters, yearMin: e.target.value })} />
        <span>to</span>
        <input className="num" type="number" inputMode="numeric" placeholder="To" aria-label="To year" value={filters.yearMax} onChange={(e) => onChange({ ...filters, yearMax: e.target.value })} />
      </div>
      {head("Region", "region")}
      <div className="chips">{options.regions.map((r) => chip("region", r.name, r.name, r.n))}</div>
      <p className="note">Most Internet Archive records have no region, so picking one leaves them out.</p>
      {head("Pulled from", "source")}
      <div className="chips">{options.sources.map((s) => chip("source", s))}</div>
    </aside>
  );
}
