"""GetSongBPM pilot. Only an explicit, provider-only dry run can start the pilot."""

from __future__ import annotations

import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timezone

import reporting
from common import Supabase, NETWORK_ERRORS
from matching import key_from_name

API = "https://api.getsong.co/search/"
KEY_RE = re.compile(r"^\s*([A-G])\s*([#♯b♭]?)\s*(m|min|minor)?\s*$", re.I)


def parse_key(text: str | None) -> tuple[int, str] | None:
    m = KEY_RE.match(text or "")
    if not m:
        return None
    note = m.group(1).upper() + {"♯": "#", "♭": "b"}.get(m.group(2), m.group(2))
    return key_from_name(note, "minor" if m.group(3) else "major")


def normalized(value):
    # Keep version, featured artist and remix qualifiers. Never pick a different cut.
    if not isinstance(value, str):
        return ""
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def candidate(row, hits):
    artist, title = normalized(row["artist"]), normalized(row["title"])
    if not artist or not title or artist in ("unknown", "various", "various artists"):
        return {}
    matches = []
    for hit in hits:
        if not isinstance(hit, dict) or not isinstance(hit.get("artist"), dict):
            raise ValueError("Unexpected search result")
        if normalized(hit["artist"].get("name")) == artist and normalized(hit.get("title")) == title:
            matches.append(hit)
    if len(matches) != 1:
        return {}
    hit = matches[0]
    if "tempo" not in hit:
        raise ValueError("Search result has no tempo field")
    tempo = float(hit["tempo"] or 0)
    if row["bpm"] is not None or not 20 <= tempo <= 300:
        return {}
    fields = {"bpm": round(tempo, 1), "bpm_source": "getsongbpm"}
    if row["key_root"] is None:
        parsed = parse_key(hit.get("key_of"))
        if parsed:
            fields.update(key_root=parsed[0], key_mode=parsed[1], key_source="getsongbpm")
    return fields


def lookup(row, key):
    query = urllib.parse.urlencode({"type": "both", "lookup": f"song:{row['title']} artist:{row['artist']}"})
    request = urllib.request.Request(f"{API}?{query}")
    # Do not forward the API credential to a redirect destination.
    request.add_unredirected_header("X-API-KEY", key)
    with urllib.request.urlopen(request, timeout=15) as response:
        data = json.load(response)
    hits = data.get("search") if isinstance(data, dict) else None
    if not isinstance(hits, list):
        raise ValueError("Unexpected API response")
    return candidate(row, hits)


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    pilot = dry_run and os.getenv("ONLY", "").strip() == "getsongbpm"
    if not pilot and (dry_run or os.getenv("GETSONGBPM_ENABLE_WRITES") != "1"):
        print("GetSongBPM: disabled. Pilot requires ONLY=getsongbpm and DRY_RUN=1.")
        return 0
    key = os.getenv("GETSONGBPM_KEY", "").strip()
    if not key or db is None:
        raise RuntimeError("GetSongBPM requires a database connection and GETSONGBPM_KEY.")
    # dig_order is randomized at insertion and stable across retries.
    rows = db.select("select=id,artist,title,bpm,key_root,source&kind=eq.music&bpm=is.null"
                     "&gsb_checked_at=is.null&order=dig_order.asc,id.asc&limit=500")
    deadline = time.monotonic() + (1800 if pilot else budget_minutes * 60)
    attempts = errors = matches = keys = consecutive = 0
    by_source = {}
    abort = False
    for row in rows:
        if time.monotonic() >= deadline - 16:
            break
        if attempts:
            time.sleep(1.3)  # Below 3,000 requests/hour even with instant responses.
        attempts += 1
        counts = by_source.setdefault(row["source"], [0, 0])
        counts[0] += 1
        try:
            fields = lookup(row, key)
        except (*NETWORK_ERRORS, ValueError, TypeError) as exc:
            errors += 1
            consecutive += 1
            code = getattr(exc, "code", None)
            print(f"GetSongBPM lookup failed ({code or type(exc).__name__}).")
            if code in (401, 403, 429) or consecutive >= 5:
                abort = True
                break
            continue
        consecutive = 0
        if not pilot:
            patch = dict(fields, gsb_checked_at=datetime.now(timezone.utc).isoformat())
            if not db.save_getsongbpm(row["id"], patch):
                continue
        if fields:
            counts[1] += 1
            matches += 1
            keys += int("key_root" in fields)
    label = "pilot candidates (no writes)" if pilot else "saved"
    print(f"GetSongBPM {label}: {matches} BPM, {keys} keys, {attempts}/{len(rows)} attempted, {errors} errors.")
    for source, (checked, found) in by_source.items():
        print(f"  {source}: {found}/{checked} BPM")
    if not pilot and attempts:
        reporting.report(db, "getsongbpm", attempts, matches, errors=errors, bpm=matches, keys_found=keys)
    if abort or (pilot and attempts < len(rows)):
        raise RuntimeError("Incomplete GetSongBPM run. Check the provider response before retrying.")
    return 0
