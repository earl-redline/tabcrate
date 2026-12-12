"""Internet Archive source: audio that plays on TabCrate with no video, and that producers may sample.

Only items whose license is public domain (Public Domain Mark, CC0) or plain CC BY (credit the creator)
are kept. CC BY-NC (no commercial use), BY-ND (no changes) and BY-SA (share-alike) are skipped: they don't
fit sampling for beats that get sold. The item's own license is checked again before anything is saved.

How it digs: picks a random page of search results in each collection below, reads each new item's file
list (1 request per item) and adds up to TRACKS_PER_ITEM audio files as records (one record per file).
archive.org publishes no fixed rate limit; we go about 1 request per second with an identifying User-Agent
and back off when asked (HTTP 429 / Retry-After).
"""

from __future__ import annotations

import json
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from common import NETWORK_ERRORS

SOURCE = "Internet Archive"
USER_AGENT = "TabCrateDig/1.0 (+https://tabcrate.vercel.app; tabcrate@gmail.com)"
PAUSE = 1.0
TRACKS_PER_ITEM = 4
MAX_RECORDS_PER_RUN = 600   # keeps the crate balanced and the free database growing slowly
MAX_SECONDS = {"music": 15 * 60, "talk": 60 * 60}

# Licenses we accept (both http and https spellings are checked).
_BY = [f"creativecommons.org/licenses/by/{v}" for v in ("1.0", "2.0", "2.5", "3.0", "4.0")]
_PD = ["creativecommons.org/publicdomain/zero/1.0", "creativecommons.org/publicdomain/mark/1.0"]
OK_LICENSES = _BY + _PD

# Collections to dig: (archive.org collection, kind, default dialogue style or None).
# Collections to dig: (collection, kind, default dialogue style, tracks per item, max items per run or None).
# LibriVox gets 1 chapter per book and 25 books a night: before Dec 3 it added ~4 chapters x ~200 books a night
# and crowded out music and other dialogue.
COLLECTIONS = [
    ("librivoxaudio", "talk", "Audiobook", 1, 25),   # LibriVox: public-domain readings of books and poems
    ("netlabels", "music", None, TRACKS_PER_ITEM, None),        # free-culture music labels
    ("opensource_audio", None, None, TRACKS_PER_ITEM, None),    # community uploads; kind worked out from subjects
]

# Audiobooks (owner's decision, Dec 12): none for two weeks, then about half of what was coming in.
# "Audiobook" = any LibriVox item (books and poetry readings, whichever collection it turns up in: most arrived via
# opensource_audio, not librivoxaudio) or any item we classify as "Audiobook". Each gets 1 chapter.
# Dec 9-12 brought in ~340 a night, crowding out music. Nothing already in the crate is removed.
AUDIOBOOKS_PAUSED_UNTIL = date(2026, 12, 26)  # first run (UTC date) where audiobooks come back
AUDIOBOOKS_PER_RUN = 170                      # after the pause: ~half of the ~340 a night before it
AUDIOBOOK_CHAPTERS = 1


def audiobook_allowance(today: date | None = None) -> int:
    """How many audiobook items tonight's run may add."""
    today = today or datetime.now(timezone.utc).date()
    return 0 if today < AUDIOBOOKS_PAUSED_UNTIL else AUDIOBOOKS_PER_RUN


def is_audiobook(item: str, collection: str, rows: list[dict] | None = None) -> bool:
    if collection == "librivoxaudio" or "librivox" in item.lower():
        return True
    return any("Audiobook" in (r.get("styles") or []) for r in rows or [])


# archive.org subjects -> Discogs genre names (the site's genre filter uses Discogs' exact names).
GENRE_WORDS = [
    (r"hip[\s-]?hop|rap\b|boom ?bap|beats?\b|lo-?fi", "Hip Hop"),
    (r"jazz", "Jazz"),
    (r"funk|soul|r&b|rhythm (and|&) blues", "Funk / Soul"),
    (r"electro|techno|house|ambient|idm|downtempo|trance|dub ?step|drum (and|&|n) bass|chiptune|synth", "Electronic"),
    (r"rock|punk|metal|grunge|indie", "Rock"),
    (r"blues", "Blues"),
    (r"reggae|\bdub\b|ska\b|dancehall", "Reggae"),
    (r"latin|salsa|cumbia|bossa|samba", "Latin"),
    (r"classical|orchestra|baroque|piano sonata|symphon", "Classical"),
    (r"folk|country|bluegrass|world music", "Folk, World, & Country"),
    (r"\bpop\b", "Pop"),
    (r"soundtrack|score\b", "Stage & Screen"),
]
# Subjects that mean a voice recording, -> the Dialogue style used on the site.
TALK_WORDS = [
    (r"poe(m|try)", "Poetry"), (r"speech|lecture|address\b", "Speech"), (r"interview", "Interview"),
    (r"comedy|stand-?up", "Comedy"), (r"radio (play|drama)|old time radio|otr\b", "Radioplay"),
    (r"audio ?book|librivox", "Audiobook"), (r"spoken word", "Spoken Word"), (r"sermon|lesson|education", "Education"),
]
THEME_WORDS = [
    (r"field recording|soundscape|nature sounds", "Field Recording"), (r"politic|election|protest", "Political"),
    (r"relig|gospel|sermon|church|spiritual", "Religious"), (r"christmas|holiday|halloween", "Holiday"),
    (r"\bspace\b|nasa|astronaut|cosmos", "Space"), (r"protest", "Protest"),
]


# Covers are KEPT and marked (is_cover): the uploader can license their recording, but not someone else's song,
# so the site's clearance panel says the song still needs clearing. Owner's rule: keep everything, label it.
COVER_TRACK = re.compile(r"[\(\[][^\)\]]*\bcover\b[^\)\]]*[\)\]]|\bcover (song|version)s?\b", re.I)
COVER_ALBUM = re.compile(r"\bcovers\b|\bcover (song|version)s\b", re.I)
COVER_SUBJECT = re.compile(r"^(covers?|cover songs?|cover versions?)$", re.I)
# Old recordings (1926–1972) are KEPT too; the site warns that most US recordings from then are still protected
# (Music Modernization Act), so a public-domain label on them may be wrong. That check is done on the site by year.
TITLE_YEAR = re.compile(r"\b(19[2-7]\d)\b")


def is_cover(track: str, album: str, subjects: list[str]) -> bool:
    return bool(COVER_TRACK.search(track) or COVER_ALBUM.search(album) or any(COVER_SUBJECT.match(s.strip()) for s in subjects))


# Audiobook and reading titles that mean nothing alone ("Chapter 3") get the book name added.
GENERIC_TALK = re.compile(r"^(chapter|part|section|volume|vol\.?|book|canto|letter|act|scene|preface|introduction|"
                          r"epilogue|prologue|appendix|\d)", re.I)


def license_ok(url: str | None) -> bool:
    if not url:
        return False
    bare = re.sub(r"^https?://(www\.)?", "", url.strip().lower()).rstrip("/")
    return bare in OK_LICENSES


def license_query() -> str:
    urls = [f'"{scheme}://{u}/"' for u in OK_LICENSES for scheme in ("http", "https")]
    return "licenseurl:(" + " OR ".join(urls) + ")"


class IAClient:
    def __init__(self):
        self.requests = 0
        self.last = 0.0

    def get(self, url: str, params: dict | None = None) -> dict | None:
        if params:
            url += "?" + urllib.parse.urlencode(params)
        for attempt in range(4):
            wait = PAUSE - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            self.requests += 1
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    return json.loads(r.read() or b"null")
            except urllib.error.HTTPError as e:
                if e.code == 429 or e.code >= 500:
                    delay = int(e.headers.get("Retry-After") or 0) or 10 * (attempt + 1)
                    print(f"  archive.org asked us to slow down ({e.code}); waiting {delay}s")
                    time.sleep(min(delay, 120))
                    continue
                print(f"  archive.org refused {url[:100]} ({e.code})")
                return None
            except (*NETWORK_ERRORS, json.JSONDecodeError) as e:
                print(f"  network problem, retrying… {e}")
                time.sleep(5 * (attempt + 1))
        return None


def as_list(v) -> list[str]:
    if v is None:
        return []
    if isinstance(v, list):
        return [str(x) for x in v]
    return [s.strip() for s in re.split(r"[;,]", str(v)) if s.strip()]


def seconds(length) -> float | None:
    """File lengths come as "471.22" or "07:51" or "1:02:03"."""
    if length is None:
        return None
    s = str(length).strip()
    try:
        if ":" in s:
            total = 0.0
            for part in s.split(":"):
                total = total * 60 + float(part)
            return total
        return float(s)
    except ValueError:
        return None


def year_from(date) -> int | None:
    m = re.search(r"(1[89]\d\d|20\d\d)", str(date or ""))
    return int(m.group(1)) if m else None


def matches(table: list[tuple[str, str]], text: str) -> list[str]:
    return list(dict.fromkeys(name for pattern, name in table if re.search(pattern, text, re.I)))


def audio_files(files: list[dict]) -> list[dict]:
    """One playable MP3 per track: prefer VBR MP3, then 128Kbps MP3, then any MP3."""
    rank = {"VBR MP3": 0, "128Kbps MP3": 1, "MP3": 2}
    best: dict[str, dict] = {}
    for f in files:
        fmt, name = f.get("format") or "", f.get("name") or ""
        if fmt not in rank or not name.lower().endswith(".mp3"):
            continue
        stem = re.sub(r"(_(64|128)kb|_vbr)?\.mp3$", "", name, flags=re.I)
        if stem not in best or rank[fmt] < rank[best[stem]["format"]]:
            best[stem] = f
    out = list(best.values())
    out.sort(key=lambda f: (str(f.get("track") or "").zfill(4), f.get("name") or ""))
    return out


def track_title(f: dict) -> str:
    t = (f.get("title") or "").strip()
    if not t:
        t = re.sub(r"\.mp3$", "", (f.get("name") or "").rsplit("/", 1)[-1], flags=re.I)
        t = re.sub(r"[_]+", " ", t)
    return re.sub(r"^\d{1,3}\s*[-.]?\s+", "", t).strip() or t


def item_rows(item: str, meta: dict, kind_hint: str | None, talk_default: str | None, styles_known: dict[str, str],
              max_tracks: int = TRACKS_PER_ITEM) -> list[dict]:
    md = meta.get("metadata") or {}
    lic = md.get("licenseurl")
    if isinstance(lic, list):
        lic = lic[0] if lic else None
    if not license_ok(lic):
        return []
    subjects = as_list(md.get("subject"))
    text = " ; ".join(subjects + [str(md.get("title") or "")])  # not collection names (e.g. "audio_bookspoetry")
    talk_styles = matches(TALK_WORDS, text)
    kind = kind_hint or ("talk" if talk_styles else "music")
    if kind == "talk":
        genres = ["Non-Music"]
        styles = talk_styles or ([talk_default] if talk_default else ["Spoken Word"])
    else:
        genres = matches(GENRE_WORDS, text)
        styles = list(dict.fromkeys(styles_known[s.lower()] for s in subjects if s.lower() in styles_known))
    themes = sorted(set(matches(THEME_WORDS, text)))
    artist = (as_list(md.get("creator")) or ["Unknown artist"])[0]
    album = str(md.get("title") or item)
    year = year_from(md.get("date") or md.get("year"))
    if year is None:  # e.g. "The Little Old Church In The Valley 1931" with no date field
        found = TITLE_YEAR.findall(album)
        year = int(found[0]) if found else None
    now = datetime.now(timezone.utc).isoformat()
    rows = []
    for f in audio_files(meta.get("files") or []):
        length = seconds(f.get("length"))
        if length is not None and (length < 5 or length > MAX_SECONDS[kind]):
            continue
        name = f["name"]
        title = track_title(f)
        if kind == "talk" and GENERIC_TALK.match(title) and album.lower() not in title.lower():
            title = f"{title}: {album}"
        rows.append({
            "kind": kind,
            "artist": (f.get("creator") or artist)[:300],
            "title": title[:300],
            "release_title": album[:300],
            "year": year,
            "genres": genres[:3],
            "styles": styles[:6],
            "themes": themes,
            "source": SOURCE,
            "archive_id": f"{item}/{name}"[:500],
            "archive_item": item,
            "archive_file": name,
            "license_url": lic,
            "is_cover": is_cover(title, album, subjects),
            "title_checked_at": now,
        })
        if len(rows) >= max_tracks:
            break
    return rows


def search_page(client: IAClient, collection: str, rows: int = 50) -> list[str]:
    q = f"collection:{collection} AND mediatype:audio AND {license_query()}"
    base = {"q": q, "fl[]": "identifier", "rows": rows, "output": "json"}
    first = client.get("https://archive.org/advancedsearch.php", {**base, "page": 1})
    found = ((first or {}).get("response") or {}).get("numFound") or 0
    if not found:
        print(f"  {collection}: no matching items (or search error)")
        return []
    pages = max(1, min(found // rows, 9000 // rows))  # the search API refuses very deep pages
    page = random.randint(1, pages)
    data = first if page == 1 else client.get("https://archive.org/advancedsearch.php", {**base, "page": page})
    ids = [d["identifier"] for d in ((data or {}).get("response") or {}).get("docs", []) if d.get("identifier")]
    print(f"  {collection}: {found:,} usable items; trying page {page}")
    random.shuffle(ids)
    return ids


def run(db, budget_minutes: float, dry_run: bool) -> int:
    deadline = time.time() + budget_minutes * 60
    client = IAClient()
    styles_known = db.style_names()
    added = items_used = skipped_license = 0
    rounds = 0
    used_per_collection: dict[str, int] = {}
    audiobooks_left = audiobook_allowance()
    audiobooks_added = audiobooks_skipped = 0
    if not audiobooks_left:
        print(f"  Audiobooks paused until {AUDIOBOOKS_PAUSED_UNTIL.isoformat()} (owner's decision, Dec 12).")
    while time.time() < deadline and rounds < 30 and added < MAX_RECORDS_PER_RUN:
        rounds += 1
        for collection, kind_hint, talk_default, max_tracks, max_items in COLLECTIONS:
            if time.time() >= deadline or added >= MAX_RECORDS_PER_RUN:
                break
            if max_items is not None and used_per_collection.get(collection, 0) >= max_items:
                continue
            if collection == "librivoxaudio" and not audiobooks_left:
                continue  # nothing allowed from here tonight: don't spend requests on it
            ids = search_page(client, collection)
            have = db.existing_archive_items(ids) if ids else set()
            new = [i for i in ids if i not in have]
            batch: list[dict] = []
            for item in new:
                if time.time() >= deadline or added + len(batch) >= MAX_RECORDS_PER_RUN:
                    break
                if max_items is not None and used_per_collection.get(collection, 0) >= max_items:
                    break
                if not audiobooks_left and is_audiobook(item, collection):
                    audiobooks_skipped += 1
                    continue  # known audiobook from its name: skip before fetching its details
                meta = client.get(f"https://archive.org/metadata/{urllib.parse.quote(item)}")
                if not meta:
                    continue
                rows = item_rows(item, meta, kind_hint, talk_default, styles_known, max_tracks)
                if not rows:
                    skipped_license += 1
                    continue
                if is_audiobook(item, collection, rows):
                    if not audiobooks_left:
                        audiobooks_skipped += 1
                        continue
                    rows = rows[:AUDIOBOOK_CHAPTERS]
                    audiobooks_left -= 1
                    audiobooks_added += 1
                items_used += 1
                used_per_collection[collection] = used_per_collection.get(collection, 0) + 1
                batch += rows[:MAX_RECORDS_PER_RUN - added - len(batch)]
                if len(batch) >= 40:
                    if not dry_run:
                        db.insert_records(batch, conflict="archive_id")
                    added += len(batch)
                    batch = []
            if batch:
                if not dry_run:
                    db.insert_records(batch, conflict="archive_id")
                added += len(batch)
    print(f"Internet Archive: done. {added} records from {items_used} items {used_per_collection} "
          f"({skipped_license} skipped: license or no playable audio), {client.requests} requests. "
          f"Audiobooks: {audiobooks_added} added, {audiobooks_skipped} skipped.")
    return added
