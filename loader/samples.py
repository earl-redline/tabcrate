"""Sample links from MusicBrainz (CC0): what each matched record samples, and which recordings sample it.

Uses MusicBrainz's recording-to-recording "samples material" relationship. Direction "forward" = this recording
samples the other one; "backward" = the other one samples this. No timestamps (MusicBrainz doesn't keep them).
Only records already matched to a MusicBrainz recording can be looked up; 1 request per record, ~1 req/s.
Marks samples_checked_at; stores null lists when there are none, so the site shows nothing extra.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone

from musicbrainz import MBClient

MAX_LINKS = 25  # per direction, to keep rows small


def credit(rec: dict) -> str:
    parts = []
    for c in rec.get("artist-credit") or []:
        if isinstance(c, dict):
            parts.append((c.get("name") or (c.get("artist") or {}).get("name") or "") + (c.get("joinphrase") or ""))
    return "".join(parts).strip()


def links(data: dict | None) -> tuple[list[dict], list[dict]]:
    samples, sampled_by = [], []
    seen = set()
    for rel in (data or {}).get("relations") or []:
        if rel.get("target-type") != "recording" or "sampl" not in (rel.get("type") or "").lower():
            continue
        rec = rel.get("recording") or {}
        if not rec.get("id"):
            continue
        key = (rel.get("direction"), rec["id"])
        if key in seen:
            continue
        seen.add(key)
        item = {"mbid": rec["id"], "title": (rec.get("title") or "")[:200], "artist": credit(rec)[:200]}
        (samples if rel.get("direction") == "forward" else sampled_by).append(item)
    return samples[:MAX_LINKS], sampled_by[:MAX_LINKS]


def run(db, budget_minutes: float, dry_run: bool) -> int:
    deadline = time.time() + budget_minutes * 60
    client = MBClient()
    if dry_run:  # self-check on a famously sampled recording: should list many "sampled by" links
        found = client.get("recording", {"query": 'recording:"Amen, Brother" AND artist:"The Winstons"', "limit": 3})
        for rec in (found or {}).get("recordings", [])[:3]:
            s, b = links(client.get(f"recording/{rec['id']}", {"inc": "recording-rels+artist-credits"}))
            print(f"  self-check {rec.get('title')} ({rec['id']}): samples {len(s)}, sampled by {len(b)}")
    checked = with_samples = with_sampled = 0
    while time.time() < deadline:
        rows = db.select("select=id,musicbrainz_recording_id&musicbrainz_recording_id=not.is.null"
                         "&samples_checked_at=is.null&order=id.asc&limit=50")
        if not rows:
            break
        for r in rows:
            if time.time() >= deadline:
                break
            data = client.get(f"recording/{r['musicbrainz_recording_id']}", {"inc": "recording-rels+artist-credits"})
            if data is None and client.last_failed_softly:
                continue  # network trouble: try this record again another night
            s, b = links(data)
            checked += 1
            with_samples += bool(s)
            with_sampled += bool(b)
            if dry_run:
                print(f"  {r['musicbrainz_recording_id']}: samples {len(s)}, sampled by {len(b)}")
            else:
                db.update_record(r["id"], {"samples": s or None, "sampled_by": b or None,
                                           "samples_checked_at": datetime.now(timezone.utc).isoformat()})
        if dry_run:
            break
    print(f"Samples: done. Checked {checked} records: {with_samples} sample something, {with_sampled} were sampled.")
    return 0
