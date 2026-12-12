"""Source: AcousticBrainz (https://acousticbrainz.org, CC0). BPM and key for MusicBrainz recordings.

AcousticBrainz stopped collecting in 2022 but published its data. We use the two compact feature files
(rhythm ≈1 GB, tonal ≈0.8 GB) and build a small lookup file once: one row per recording with its BPM and key.
GitHub keeps that lookup file between runs (see the cache step in daily-dig.yml), so normally this step
just looks up the records that MusicBrainz matched since last time.

Some recordings were analysed more than once; we take the median BPM and the most common key.
"""

from __future__ import annotations

import reporting

import csv
import os
import sqlite3
import subprocess
import sys
import tarfile
import time
import urllib.request
from datetime import datetime, timezone

from common import Supabase
from matching import key_from_name

BASE = "https://data.metabrainz.org/pub/musicbrainz/acousticbrainz/dumps/acousticbrainz-lowlevel-features-20220623"
FILES = {
    "rhythm": f"{BASE}/acousticbrainz-lowlevel-features-20220623-rhythm.tar.zst",
    "tonal": f"{BASE}/acousticbrainz-lowlevel-features-20220623-tonal.tar.zst",
}
CACHE_DIR = os.environ.get("AB_CACHE_DIR", os.path.join(os.path.dirname(__file__), ".cache"))
INDEX = os.path.join(CACHE_DIR, "acousticbrainz.sqlite")
USER_AGENT = "TabCrate/0.3 ( https://tabcrate.vercel.app )"
csv.field_size_limit(10_000_000)


def download(url: str, dest: str) -> None:
    print(f"  downloading {url.rsplit('/', 1)[-1]} …")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=600) as r, open(dest + ".part", "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    os.replace(dest + ".part", dest)


def csv_rows(path: str):
    """Yield CSV rows (as dicts) from every CSV inside a .tar.zst (or plain .tar, for tests)."""
    if path.endswith(".zst"):
        proc = subprocess.Popen(["zstd", "-dc", path], stdout=subprocess.PIPE)
        fileobj = proc.stdout
    else:
        proc, fileobj = None, open(path, "rb")
    with tarfile.open(fileobj=fileobj, mode="r|") as tar:
        for member in tar:
            if not member.isfile() or not member.name.endswith((".csv", ".tsv")):
                continue
            handle = tar.extractfile(member)
            # Streamed tar members can't be wrapped as text files, so decode line by line.
            text = (raw.decode("utf-8", "replace") for raw in iter(handle.readline, b""))
            first = next(text, "")
            delim = "\t" if first.count("\t") > first.count(",") else ","
            header = next(csv.reader([first], delimiter=delim))
            print(f"    reading {member.name} (columns: {', '.join(header[:6])}…)")
            for row in csv.reader(text, delimiter=delim):
                yield dict(zip(header, row))
    if proc:
        proc.wait()


def _col(row: dict, *names: str) -> str | None:
    for n in names:
        if n in row and row[n] not in ("", None):
            return row[n]
    return None


def build_index(rhythm_path: str, tonal_path: str, index_path: str = INDEX) -> int:
    """Build the lookup file: mbid -> median BPM, most common key. Returns the number of recordings."""
    started = time.time()
    tmp = index_path + ".building"
    if os.path.exists(tmp):
        os.remove(tmp)
    con = sqlite3.connect(tmp)
    con.executescript("""
        PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
        CREATE TABLE rhythm (mbid TEXT, bpm REAL);
        CREATE TABLE tonal (mbid TEXT, key TEXT, scale TEXT);
    """)

    def load(path, table, pick):
        batch, n = [], 0
        for row in csv_rows(path):
            values = pick(row)
            if values:
                batch.append(values)
            if len(batch) >= 50_000:
                con.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(batch[0]))})", batch)
                n += len(batch)
                batch = []
                if n % 2_000_000 == 0:
                    print(f"    {table}: {n:,} rows · {time.time() - started:,.0f}s")
        if batch:
            con.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(batch[0]))})", batch)
            n += len(batch)
        print(f"    {table}: {n:,} rows loaded")

    def pick_rhythm(row):
        mbid, bpm = _col(row, "mbid", "recording_mbid", "MBID"), _col(row, "bpm", "rhythm.bpm")
        try:
            b = float(bpm) if bpm else None
        except ValueError:
            b = None
        return (mbid.lower(), b) if mbid and b and 20 <= b <= 300 else None

    def pick_tonal(row):
        mbid = _col(row, "mbid", "recording_mbid", "MBID")
        key, scale = _col(row, "key_key", "tonal.key_key"), _col(row, "key_scale", "tonal.key_scale")
        return (mbid.lower(), key, scale) if mbid and key and scale else None

    load(rhythm_path, "rhythm", pick_rhythm)
    load(tonal_path, "tonal", pick_tonal)
    print("    combining…")
    con.executescript("""
        CREATE INDEX rhythm_mbid ON rhythm (mbid);
        CREATE INDEX tonal_mbid ON tonal (mbid);
        CREATE TABLE ab (mbid TEXT PRIMARY KEY, bpm REAL, key TEXT, scale TEXT);
        INSERT INTO ab (mbid, bpm)
          SELECT mbid, bpm FROM (
            SELECT mbid, bpm, ROW_NUMBER() OVER (PARTITION BY mbid ORDER BY bpm) AS rn,
                   COUNT(*) OVER (PARTITION BY mbid) AS cnt
            FROM rhythm) WHERE rn = (cnt + 1) / 2;
        INSERT INTO ab (mbid, key, scale)
          SELECT mbid, key, scale FROM (
            SELECT mbid, key, scale, ROW_NUMBER() OVER (PARTITION BY mbid ORDER BY COUNT(*) DESC) AS rn
            FROM tonal GROUP BY mbid, key, scale) WHERE rn = 1
          ON CONFLICT(mbid) DO UPDATE SET key = excluded.key, scale = excluded.scale;
        DROP TABLE rhythm; DROP TABLE tonal;
    """)
    con.commit()
    con.execute("VACUUM")
    total = con.execute("SELECT COUNT(*) FROM ab").fetchone()[0]
    con.close()
    os.replace(tmp, index_path)
    print(f"  lookup file ready: {total:,} recordings in {time.time() - started:,.0f}s")
    return total


def ensure_index() -> bool:
    if os.path.exists(INDEX):
        return True
    os.makedirs(CACHE_DIR, exist_ok=True)
    paths = {}
    for name, url in FILES.items():
        dest = os.path.join(CACHE_DIR, url.rsplit("/", 1)[-1])
        if not os.path.exists(dest):
            download(url, dest)
        paths[name] = dest
    build_index(paths["rhythm"], paths["tonal"])
    for p in paths.values():  # the lookup file is all we keep
        os.remove(p)
    return True


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    if db is None:
        return 0
    if not os.path.exists(INDEX):
        print("AcousticBrainz: building the lookup file (first run only, takes a while)…")
    try:
        ensure_index()
    except Exception as e:  # don't let this step break the whole dig
        print(f"AcousticBrainz: couldn't prepare the lookup file: {e}", file=sys.stderr)
        return 0
    deadline = time.time() + budget_minutes * 60  # start the clock after any one-off build
    con = sqlite3.connect(INDEX)
    found = checked = bpm_count = key_count = 0
    while time.time() < deadline - 5:
        rows = db.select("select=id,musicbrainz_recording_id,bpm,key_root&musicbrainz_recording_id=not.is.null"
                         "&kind=eq.music&ab_checked_at=is.null&order=id.asc&limit=200")
        if not rows:
            break
        now = datetime.now(timezone.utc).isoformat()
        for r in rows:
            hit = con.execute("SELECT bpm, key, scale FROM ab WHERE mbid = ?", (str(r["musicbrainz_recording_id"]).lower(),)).fetchone()
            fields: dict = {"ab_checked_at": now}
            if hit:
                bpm, key, scale = hit
                if bpm and r.get("bpm") is None:
                    fields.update(bpm=round(bpm, 1), bpm_source="acousticbrainz")
                k = key_from_name(key, scale)
                if k and r.get("key_root") is None:
                    fields.update(key_root=k[0], key_mode=k[1], key_source="acousticbrainz")
                if len(fields) > 1:
                    found += 1
            bpm_count += int("bpm" in fields)
            key_count += int("key_root" in fields)
            checked += 1
            if not dry_run:
                db.update_record(r["id"], fields)
        if dry_run:
            break
    con.close()
    print(f"AcousticBrainz: done. BPM/key found for {found} of {checked} matched records.")
    if not dry_run:
        reporting.report(db, "acousticbrainz", checked, found, bpm=bpm_count, keys_found=key_count)
    return 0
