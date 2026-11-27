"""The daily TabCrate dig: runs every data source in turn, each with its own time budget.

To add a source: write loader/<name>.py with a run(db, budget_minutes, dry_run) function
that returns how many records it added, then add it to SOURCES below.

Settings (environment variables):
  SUPABASE_URL, SUPABASE_SECRET_KEY   database (GitHub secrets)
  ONLY                                comma-separated source names to run (default: all)
  DRY_RUN                             "1" = fetch and count, but don't write
  <NAME>_MINUTES                      override a source's budget, e.g. DISCOGS_MINUTES=20
"""

from __future__ import annotations

import os
import sys
import time

import discogs_api
from common import Supabase

# name -> (run function, default minutes per daily run). Planned next: musicbrainz/acousticbrainz (BPM + key),
# deezer (BPM gaps), internet_archive (dialogue), youtube (official API, quota-limited).
SOURCES = {
    "discogs": (discogs_api.run, 40),
}


def main() -> None:
    dry = os.environ.get("DRY_RUN") == "1"
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SECRET_KEY", "")
    if not url or not key:
        sys.exit("SUPABASE_URL and SUPABASE_SECRET_KEY must be set (GitHub repository secrets).")
    db = Supabase(url, key)
    only = [s.strip() for s in os.environ.get("ONLY", "").split(",") if s.strip()]
    before = db.count_records()
    print(f"Records in database before: {before}{' (dry run)' if dry else ''}")

    total = 0
    for name, (run, minutes) in SOURCES.items():
        if only and name not in only:
            continue
        minutes = float(os.environ.get(f"{name.upper()}_MINUTES", minutes))
        print(f"\n== {name} ({minutes:g} min) ==")
        started = time.time()
        added = run(db, minutes, dry)
        total += added
        print(f"{name}: {added} records in {(time.time() - started) / 60:.1f} min")

    print(f"\nAdded this run: {total}. Records in database now: {db.count_records()}")


if __name__ == "__main__":
    main()
