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
import traceback

import acousticbrainz
import discogs_api
import getsongbpm
import internet_archive
import measure
import musicbrainz
import retitle
import samples
from common import Supabase

# name -> (run function, default minutes per daily run), run in this order.
# discogs adds records; retitle fixes titles on older records; musicbrainz links them to MusicBrainz recordings; acousticbrainz and getsongbpm
# fill in BPM and key. internet_archive adds audio-only records (public domain / CC BY only).
# Planned: our own BPM/key measuring for Internet Archive audio, user corrections.
# Deezer is deliberately NOT used: its API terms forbid storing its data in our own database.
SOURCES = {
    "discogs": (discogs_api.run, 15),  # ~400 new records/night: MusicBrainz can check ~1,200, so it keeps up
    "internet_archive": (internet_archive.run, 10),
    "retitle": (retitle.run, 10),
    "musicbrainz": (musicbrainz.run, 165),
    "acousticbrainz": (acousticbrainz.run, 5),
    "measure": (measure.run, 40),  # our own BPM/key for Internet Archive audio (never YouTube)
    "samples": (samples.run, 20),  # "Samples / Sampled by" from MusicBrainz for matched records
    "getsongbpm": (getsongbpm.run, 5),
}


def main() -> None:
    dry = os.environ.get("DRY_RUN") == "1"
    url, key = os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_SECRET_KEY", "")
    if not url or not key:
        sys.exit("SUPABASE_URL and SUPABASE_SECRET_KEY must be set (GitHub repository secrets).")
    db = Supabase(url, key)
    only = [s.strip() for s in os.environ.get("ONLY", "").split(",") if s.strip()]
    before = db.count_records()
    if before is None:
        sys.exit("Stopping: the database can't be read with these secrets (see the reason above).")
    print(f"Records in database before: {before}{' (dry run)' if dry else ''}")
    print("Secrets found: " + ", ".join(f"{n}={'yes' if os.environ.get(n) else 'MISSING'}" for n in
                                         ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "DISCOGS_TOKEN")))

    total = 0
    failed: list[str] = []
    for name, (run, minutes) in SOURCES.items():
        if only and name not in only:
            continue
        minutes = float(os.environ.get(f"{name.upper()}_MINUTES", minutes))
        print(f"\n== {name} ({minutes:g} min) ==")
        started = time.time()
        try:
            added = run(db, minutes, dry) or 0
        except Exception:  # one step breaking must never stop the rest of the dig
            traceback.print_exc()
            print(f"!! {name} stopped with an error after {(time.time() - started) / 60:.1f} min; moving on.")
            failed.append(name)
            continue
        total += added
        print(f"{name}: {added} records in {(time.time() - started) / 60:.1f} min")

    print(f"\nAdded this run: {total}. Records in database now: {db.count_records()}")
    if failed:
        # Shown as a failed run on GitHub so it gets noticed, even though the other steps finished.
        sys.exit(f"These steps hit an error (the others finished normally): {', '.join(failed)}")


if __name__ == "__main__":
    main()
