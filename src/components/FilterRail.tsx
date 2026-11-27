"use client";

// The left filter rail: section switch (Music | Wildcard | Dialogue) and every filter.
// Filter options come from src/config/site.ts.

import { DIALOGUE_TYPES, GENRES, SECTIONS, SOURCES, THEMES } from "@/config/site";
import { availableStyles } from "@/lib/filtering";
import { NOTES } from "@/lib/music";
import type { ChipGroup, DigRecord, FilterState, SectionId } from "@/lib/types";

interface Props {
  open: boolean;
  section: SectionId;
  onSection: (s: SectionId) => void;
  filters: FilterState;
  onChange: (f: FilterState) => void;
  records: DigRecord[];
  eras: string[];
  regions: string[];
}

export default function FilterRail({ open, section, onSection, filters, onChange, records, eras, regions }: Props) {
  const toggle = (group: ChipGroup, value: string) => {
    const current = filters.chips[group];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    const chips = { ...filters.chips, [group]: next };
    if (group === "genre") {
      const allowed = availableStyles(next);
      chips.style = chips.style.filter((s) => allowed.includes(s));
    }
    onChange({ ...filters, chips });
  };
  const clear = (group: ChipGroup) => {
    onChange({
      ...filters,
      chips: { ...filters.chips, [group]: [] },
      compatibleKeys: group === "key" ? false : filters.compatibleKeys,
    });
  };
  const chip = (group: ChipGroup, value: string, label = value) => {
    const on = filters.chips[group].includes(value);
    return (
      <button key={value} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(group, value)}>
        {label}
      </button>
    );
  };
  const head = (title: string, group?: ChipGroup, onClear?: () => void) => (
    <div className="fhead">
      <h3>{title}</h3>
      <button className="clear" onClick={onClear ?? (() => group && clear(group))}>clear</button>
    </div>
  );
  const note = SECTIONS.find((s) => s.id === section)?.note;

  return (
    <aside className={`rail${open ? " open" : ""}`} aria-label="Filters">
      <div className="seg" role="tablist">
        {SECTIONS.map((s) => (
          <button key={s.id} role="tab" aria-selected={section === s.id} className={section === s.id ? "on" : ""} onClick={() => onSection(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="note">{note}</p>

      {section === "music" && (
        <>
          {head("Genre", "genre")}
          <div className="chips">{Object.keys(GENRES).map((g) => chip("genre", g))}</div>
          {head("Style", "style")}
          <div className="chips">{availableStyles(filters.chips.genre).map((s) => chip("style", s))}</div>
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
          <div className="chips">
            {THEMES.map((t) => chip("theme", t, `${t} · ${records.filter((r) => r.themes.includes(t)).length}`))}
          </div>
          <p className="note" style={{ marginTop: 8 }}>Themes cut across music and dialogue. More arrive with the real catalogue.</p>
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
          <div className="chips">{DIALOGUE_TYPES.map((t) => chip("talk", t))}</div>
        </>
      )}

      {head("Era", "era")}
      <div className="chips">{eras.map((e) => chip("era", e))}</div>
      {head("Region", "region")}
      <div className="chips">{regions.map((r) => chip("region", r))}</div>
      {head("Pulled from", "source")}
      <div className="chips">{Object.values(SOURCES).map((s) => chip("source", s))}</div>
    </aside>
  );
}
