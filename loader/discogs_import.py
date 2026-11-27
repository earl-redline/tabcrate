"""Load a batch of Discogs records that have YouTube videos into the TabCrate database.

Runs on GitHub's computers (see .github/workflows/load-discogs.yml), because the
Discogs monthly dump is many gigabytes. It streams the file, never storing it whole.

Each YouTube video on a Discogs release becomes one TabCrate record.

Settings come from environment variables:
  SUPABASE_URL          your project URL (https://xxxx.supabase.co)
  SUPABASE_SECRET_KEY   a secret/service key (GitHub secret, never commit it)
  MAX_RECORDS           stop after this many records (default 40000)
  SAMPLE_PERCENT        keep this % of releases, spread across the whole catalogue (default 3)
  MAX_YEAR              only releases up to this year (default 1999); 0 = no limit
  VIDEOS_PER_RELEASE    at most this many videos per release (default 2)
  DUMP_URL              optional: a specific dump file instead of the newest
  DRY_RUN               "1" = parse and count but don't write to the database
"""

from __future__ import annotations

import gzip
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Iterator

from regions import region_for

SITE = "https://data.discogs.com"
SOURCE = "YouTube (via Discogs)"
USER_AGENT = "TabCrateLoader/0.1 +https://tabcrate.vercel.app"

# Discogs styles that become Wildcard themes (they cut across music and dialogue).
THEME_STYLES = {"Political": "Political", "Religious": "Religious", "Field Recording": "Field Recording", "Holiday": "Holiday"}

try:  # lxml is much faster on a multi-gigabyte file; fall back to the standard library.
    from lxml import etree as LX  # type: ignore

    def iter_releases(stream) -> Iterator:
        for _, el in LX.iterparse(stream, events=("end",), tag="release", huge_tree=True):
            yield el
            el.clear()
            while el.getprevious() is not None:
                del el.getparent()[0]
except ImportError:  # pragma: no cover
    def iter_releases(stream) -> Iterator:
        for _, el in ET.iterparse(stream, events=("end",)):
            if el.tag == "release":
                yield el
                el.clear()


def env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def latest_dump_url() -> str:
    """Find the newest releases dump on data.discogs.com (Discogs moved the dumps there in 2026;
    the old S3 bucket now refuses access). Reads the year listing page and picks the newest file."""
    year = time.gmtime().tm_year
    for y in (year, year - 1):
        listing = f"{SITE}/?prefix=" + urllib.parse.quote(f"data/{y}/", safe="")
        req = urllib.request.Request(listing, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=60) as r:
            page = r.read().decode(errors="replace")
        names = sorted(set(re.findall(r"discogs_(\d{8})_releases\.xml\.gz", page)))
        if names:
            path = f"data/{y}/discogs_{names[-1]}_releases.xml.gz"
            return f"{SITE}/?download=" + urllib.parse.quote(path, safe="")
    sys.exit(f"No releases dump found on {SITE}. Pass an exact file link as the dump_url input.")


YT_PATTERNS = [
    re.compile(r"[?&]v=([A-Za-z0-9_-]{11})"),
    re.compile(r"youtu\.be/([A-Za-z0-9_-]{11})"),
    re.compile(r"/embed/([A-Za-z0-9_-]{11})"),
]


def youtube_id(src: str | None) -> str | None:
    if not src or "youtu" not in src:
        return None
    for p in YT_PATTERNS:
        m = p.search(src)
        if m:
            return m.group(1)
    return None


def clean_artist(name: str) -> str:
    return re.sub(r"\s*\(\d+\)$", "", name.strip())  # Discogs adds "(2)" to tell same-named artists apart


def text(el, path: str) -> str | None:
    found = el.find(path)
    return found.text.strip() if found is not None and found.text else None


def keep(release_id: int, percent: int) -> bool:
    """Deterministic sample spread evenly across the catalogue."""
    if percent >= 100:
        return True
    h = int(hashlib.md5(str(release_id).encode()).hexdigest()[:8], 16)
    return h % 10000 < percent * 100


def release_to_rows(el, max_year: int, videos_per_release: int) -> list[dict]:
    if el.get("status") not in (None, "Accepted"):
        return []
    videos = el.findall("videos/video")
    if not videos:
        return []
    master = el.find("master_id")
    if master is not None and master.get("is_main_release") == "false":
        return []  # one pressing per album is enough
    released = text(el, "released") or ""
    year = int(released[:4]) if released[:4].isdigit() else None
    if max_year and (year is None or year > max_year):
        return []

    names = []
    for a in el.findall("artists/artist"):
        n = text(a, "anv") or text(a, "name")
        if n:
            names.append(clean_artist(n))
    artist = ", ".join(dict.fromkeys(names)) or "Unknown artist"
    genres = [g.text.strip() for g in el.findall("genres/genre") if g.text]
    styles = [s.text.strip() for s in el.findall("styles/style") if s.text]
    labels = el.findall("labels/label")
    label = clean_artist(labels[0].get("name", "")) if labels else None
    country = text(el, "country")
    kind = "talk" if genres and all(g == "Non-Music" for g in genres) else "music"
    themes = sorted({THEME_STYLES[s] for s in styles if s in THEME_STYLES})
    release_title = text(el, "title")

    rows = []
    for v in videos:
        yid = youtube_id(v.get("src"))
        if not yid:
            continue
        title = text(v, "title") or release_title or "Untitled"
        # Video titles are often "Artist - Track": keep just the track part.
        if " - " in title and title.lower().startswith(artist.lower()[:12]):
            title = title.split(" - ", 1)[1].strip() or title
        rows.append({
            "kind": kind,
            "artist": artist[:300],
            "title": title[:300],
            "release_title": (release_title or "")[:300] or None,
            "year": year,
            "country": country,
            "region": region_for(country),
            "label": label,
            "genres": genres,
            "styles": styles,
            "themes": themes,
            "source": SOURCE,
            "youtube_id": yid,
            "discogs_release_id": int(el.get("id")),
            "discogs_master_id": int(master.text) if master is not None and master.text and master.text.isdigit() else None,
        })
        if len(rows) >= videos_per_release:
            break
    return rows


def insert(rows: list[dict], url: str, key: str) -> None:
    endpoint = f"{url.rstrip('/')}/rest/v1/records?on_conflict=youtube_id"
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
        "Prefer": "resolution=ignore-duplicates,return=minimal",
    }
    if key.startswith("eyJ"):  # legacy service_role JWT
        headers["Authorization"] = f"Bearer {key}"
    body = json.dumps(rows).encode()
    for attempt in range(5):
        try:
            req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=120):
                return
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:500]
            if e.code < 500:
                sys.exit(f"Database refused the batch ({e.code}): {detail}")
            print(f"  server error {e.code}, retrying… {detail}")
        except urllib.error.URLError as e:
            print(f"  network error, retrying… {e}")
        time.sleep(5 * (attempt + 1))
    sys.exit("Gave up after 5 failed attempts to write to the database.")


def main() -> None:
    max_records = env_int("MAX_RECORDS", 40000)
    sample = env_int("SAMPLE_PERCENT", 3)
    max_year = env_int("MAX_YEAR", 1999)
    per_release = env_int("VIDEOS_PER_RELEASE", 2)
    dry = os.environ.get("DRY_RUN") == "1"
    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_SECRET_KEY", "")
    if not dry and (not url or not key):
        sys.exit("SUPABASE_URL and SUPABASE_SECRET_KEY must be set (GitHub repository secrets).")

    source = os.environ.get("DUMP_URL") or latest_dump_url()
    print(f"Dump: {source}")
    print(f"Settings: max {max_records} records, {sample}% sample, up to year {max_year or 'any'}, "
          f"{per_release} video(s) per release{' (dry run)' if dry else ''}")

    if source.startswith("http"):
        raw = urllib.request.urlopen(urllib.request.Request(source, headers={"User-Agent": USER_AGENT}), timeout=300)
    else:
        raw = open(source, "rb")
    stream = gzip.GzipFile(fileobj=raw) if source.endswith(".gz") else raw

    batch: list[dict] = []
    seen = kept = written = 0
    started = time.time()
    for el in iter_releases(stream):
        seen += 1
        rid = el.get("id")
        if rid and rid.isdigit() and keep(int(rid), sample):
            rows = release_to_rows(el, max_year, per_release)
            if rows:
                kept += 1
                batch.extend(rows)
        if len(batch) >= 500:
            if not dry:
                insert(batch, url, key)
            written += len(batch)
            batch = []
            print(f"  {written} records written · {seen:,} releases scanned · {time.time() - started:,.0f}s")
        if written >= max_records:
            break
        if seen % 500000 == 0:
            print(f"  …{seen:,} releases scanned")
    if batch and written < max_records:
        batch = batch[: max_records - written]
        if not dry:
            insert(batch, url, key)
        written += len(batch)

    print(f"Done: {written} records from {kept} releases ({seen:,} releases scanned) in {time.time() - started:,.0f}s")


if __name__ == "__main__":
    main()
