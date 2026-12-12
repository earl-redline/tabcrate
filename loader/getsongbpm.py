"""Source: GetSongBPM (https://getsongbpm.com). BPM and key by artist + title.

Off unless the GETSONGBPM_KEY secret is set (their sign-up form wasn't working for us).
Their terms require a backlink to getsongbpm.com, which the site has on the homepage and /credits.
Only fills records that still have no BPM or key after AcousticBrainz. Untested against the live API:
check the first run's log when the key is added.
"""

from __future__ import annotations

import reporting

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from common import Supabase, NETWORK_ERRORS
from matching import key_from_name, title_score

API = "https://api.getsong.co/search/"
KEY_RE = re.compile(r"^\s*([A-G])\s*([#♯b♭]?)\s*(m|min|minor)?\s*$", re.I)


def parse_key(text: str | None) -> tuple[int, str] | None:
    m = KEY_RE.match(text or "")
    if not m:
        return None
    note = m.group(1).upper() + {"♯": "#", "♭": "b"}.get(m.group(2), m.group(2))
    return key_from_name(note, "minor" if m.group(3) else "major")


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    key = os.environ.get("GETSONGBPM_KEY", "")
    if not key or db is None:
        print("GetSongBPM: skipped (no GETSONGBPM_KEY secret).")
        return 0
    deadline = time.time() + budget_minutes * 60
    errors = 0
    found = checked = bpm_count = key_count = 0
    while time.time() < deadline - 10:
        rows = db.select("select=id,artist,title,bpm,key_root&kind=eq.music&or=(bpm.is.null,key_root.is.null)"
                         "&gsb_checked_at=is.null&order=id.asc&limit=50")
        if not rows:
            break
        for r in rows:
            if time.time() > deadline - 5:
                break
            artist = r["artist"].split(",")[0].strip()
            q = urllib.parse.urlencode({"api_key": key, "type": "both", "lookup": f"song:{r['title']} artist:{artist}"})
            fields: dict = {"gsb_checked_at": datetime.now(timezone.utc).isoformat()}
            try:
                with urllib.request.urlopen(f"{API}?{q}", timeout=30) as resp:
                    data = json.loads(resp.read())
                hits = data.get("search") if isinstance(data, dict) else None
                for h in hits if isinstance(hits, list) else []:
                    if title_score(r["title"], h.get("title", "")) >= 0.85 and title_score(artist, (h.get("artist") or {}).get("name", "")) >= 0.6:
                        try:
                            tempo = float(h.get("tempo") or 0)
                        except ValueError:
                            tempo = 0
                        if r.get("bpm") is None and 20 <= tempo <= 300:
                            fields.update(bpm=round(tempo, 1), bpm_source="getsongbpm")
                        k = parse_key(h.get("key_of"))
                        if r.get("key_root") is None and k:
                            fields.update(key_root=k[0], key_mode=k[1], key_source="getsongbpm")
                        break
            except (*NETWORK_ERRORS, ValueError) as e:
                errors += 1
                print(f"  GetSongBPM error: {e}")
            bpm_count += int("bpm" in fields)
            key_count += int("key_root" in fields)
            checked += 1
            found += 1 if len(fields) > 1 else 0
            if not dry_run:
                db.update_record(r["id"], fields)
            time.sleep(1.2)
        if dry_run:
            break
    print(f"GetSongBPM: done. Found BPM/key for {found} of {checked} records.")
    if not dry_run:
        reporting.report(db, "getsongbpm", checked, found, errors=errors, bpm=bpm_count, keys_found=key_count)
    return 0
