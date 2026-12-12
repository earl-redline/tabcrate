"""Helpers shared by the TabCrate loaders: cleaning names, YouTube ids, and writing to Supabase."""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import http.client

# Every way a web request can fail because of the network or the other server (dropped connections included).
# HTTPError (a server's error reply) is handled separately where it matters, before this.
NETWORK_ERRORS = (OSError, http.client.HTTPException)

SOURCE_YOUTUBE = "YouTube (via Discogs)"

# Discogs styles that become Wildcard themes (they cut across music and dialogue).
THEME_STYLES = {"Political": "Political", "Religious": "Religious", "Field Recording": "Field Recording", "Holiday": "Holiday"}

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


def clean_name(name: str) -> str:
    """Discogs adds "(2)" to tell same-named artists or labels apart; drop it."""
    return re.sub(r"\s*\(\d+\)$", "", name.strip())


def track_title(video_title: str, artist: str) -> str:
    """Video titles are often "Artist - Track": keep just the track part."""
    if " - " in video_title and video_title.lower().startswith(artist.lower()[:12]):
        return video_title.split(" - ", 1)[1].strip() or video_title
    return video_title


MASTER_ROLES = re.compile(r"phonographic|copyright \(p\)|licensed (to|from)|record company|marketed by", re.I)
PUBLISHING_ROLES = re.compile(r"published by|publishing|administered by|copyright \(c\)", re.I)
WRITER_ROLES = re.compile(r"written|composed|songwriter|lyrics by|music by", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
URL = re.compile(r"https?://[^\s<>\"']+")
# A link counts as a contact only if it's the company's own site (a word from its name is in the web
# address), one of its social pages, or an official company registry. Reference/history pages are dropped.
CONTACT_HOSTS = re.compile(r"(^|\.)(facebook|instagram|x|twitter|soundcloud|youtube|bandcamp|linkedin)\.com$|"
                           r"company-information\.service\.gov\.uk$|companieshouse\.gov\.uk$", re.I)
GENERIC_WORDS = {"records", "record", "recordings", "music", "musical", "ltd", "limited", "inc", "the", "and", "company",
                 "corp", "discos", "disques", "dischi", "schallplatten", "gmbh", "label", "sound", "sounds", "group",
                 "productions", "publishing", "entertainment", "industria", "comercio", "editions", "edition"}


def is_contact_site(url: str, company: str) -> bool:
    host = urllib.parse.urlparse(url).hostname or ""
    if not host or "*" in url:
        return False
    if CONTACT_HOSTS.search(host):
        return True
    words = [w for w in re.split(r"[^a-z0-9]+", company.lower()) if len(w) >= 3 and w not in GENERIC_WORDS]
    bare = host.lower().removeprefix("www.")
    return any(w in bare for w in words)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def rights_from_release(rel: dict, track_title: str | None = None) -> tuple[list[dict], list[dict], list[str]]:
    """Who holds the rights, from a Discogs release: (recording side, publishing side, songwriters).
    Songwriters come from the matching track's credits when Discogs has them, else the release's own credits."""
    master: list[dict] = []
    publishing: list[dict] = []
    seen: set[tuple[str, str]] = set()

    def add(target: list[dict], name: str, role: str, discogs_id) -> None:
        name = clean_name(name or "")
        if not name or name.lower().startswith("not on label") or (name, role) in seen:
            return
        seen.add((name, role))
        target.append({"name": name, "role": role, "discogs_id": discogs_id if isinstance(discogs_id, int) else None})

    for lab in rel.get("labels") or []:
        add(master, lab.get("name", ""), "Label", lab.get("id"))
    for co in rel.get("companies") or []:
        role = co.get("entity_type_name") or ""
        if MASTER_ROLES.search(role):
            add(master, co.get("name", ""), role, co.get("id"))
        elif PUBLISHING_ROLES.search(role):
            add(publishing, co.get("name", ""), role, co.get("id"))
    people = list(rel.get("extraartists") or [])
    want = _norm(track_title or "")
    if want:
        for track in rel.get("tracklist") or []:
            t = _norm(track.get("title") or "")
            if t and (t in want or want in t):
                track_people = [p for p in track.get("extraartists") or [] if WRITER_ROLES.search(p.get("role") or "")]
                if track_people:
                    people = track_people
                break
    writers = list(dict.fromkeys(clean_name(p.get("anv") or p.get("name") or "")
                                 for p in people if WRITER_ROLES.search(p.get("role") or "")))
    return master[:8], publishing[:8], [w for w in writers if w][:12]


def contact_from_label(label: dict) -> dict:
    """Contact details from a Discogs label/company page. Only what the page lists; nothing guessed."""
    text = label.get("contact_info") or ""
    sites = [u for u in (label.get("urls") or []) if isinstance(u, str) and u.startswith("http")]
    sites += [u.rstrip(".,);") for u in URL.findall(text)]
    name = clean_name(label.get("name") or "")
    sites = [u for u in sites if is_contact_site(u, name)]
    parent = label.get("parent_label") or {}
    return {
        "discogs_id": label["id"],
        "name": clean_name(label.get("name") or ""),
        "emails": list(dict.fromkeys(EMAIL.findall(text)))[:5],
        "websites": list(dict.fromkeys(sites))[:5],
        "parent_name": clean_name(parent.get("name") or "") or None,
        "parent_discogs_id": parent.get("id"),
    }


def kind_for(genres: list[str]) -> str:
    return "talk" if genres and all(g == "Non-Music" for g in genres) else "music"


def themes_for(styles: list[str]) -> list[str]:
    return sorted({THEME_STYLES[s] for s in styles if s in THEME_STYLES})


class Supabase:
    """Minimal client for the records table (uses the REST API, no extra libraries)."""

    def __init__(self, url: str, key: str):
        self.base = f"{url.rstrip('/')}/rest/v1"
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        if key.startswith("eyJ"):  # legacy service_role JWT
            self.headers["Authorization"] = f"Bearer {key}"

    def _call(self, method: str, path: str, body=None, extra=None):
        headers = {**self.headers, **(extra or {})}
        data = json.dumps(body).encode() if body is not None else None
        for attempt in range(5):
            try:
                req = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
                with urllib.request.urlopen(req, timeout=120) as r:
                    raw = r.read()
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors="replace")[:500]
                if e.code < 500:
                    sys.exit(f"Database refused the request ({e.code}): {detail}")
                print(f"  database error {e.code}, retrying… {detail}")
            except NETWORK_ERRORS as e:
                print(f"  network error, retrying… {e}")
            time.sleep(5 * (attempt + 1))
        sys.exit("Gave up after 5 failed attempts to reach the database.")

    def existing_release_ids(self, ids: list[int]) -> set[int]:
        if not ids:
            return set()
        found: set[int] = set()
        for i in range(0, len(ids), 100):
            chunk = ",".join(str(x) for x in ids[i:i + 100])
            rows = self._call("GET", f"/records?select=discogs_release_id&discogs_release_id=in.({chunk})")
            found |= {r["discogs_release_id"] for r in rows or []}
        return found

    def existing_master_ids(self, ids: list[int]) -> set[int]:
        found: set[int] = set()
        for i in range(0, len(ids), 100):
            chunk = ",".join(str(x) for x in ids[i:i + 100])
            rows = self._call("GET", f"/records?select=discogs_master_id&discogs_master_id=in.({chunk})")
            found |= {r["discogs_master_id"] for r in rows or []}
        return found

    def known_contact_ids(self, ids: list[int]) -> set[int]:
        found: set[int] = set()
        for i in range(0, len(ids), 100):
            chunk = ",".join(str(x) for x in ids[i:i + 100])
            rows = self._call("GET", f"/rights_contacts?select=discogs_id&discogs_id=in.({chunk})")
            found |= {r["discogs_id"] for r in rows or []}
        return found

    def upsert_contacts(self, rows: list[dict]) -> None:
        if rows:
            self._call("POST", "/rights_contacts?on_conflict=discogs_id", rows,
                       {"Prefer": "resolution=merge-duplicates,return=minimal"})

    def select(self, query: str) -> list[dict]:
        """GET /records?<query> (or another table if the query starts with one), returning rows."""
        path = query if query.startswith("/") else f"/records?{query}"
        return self._call("GET", path) or []

    def update_record(self, record_id: int, fields: dict) -> None:
        self._call("PATCH", f"/records?id=eq.{int(record_id)}", fields, {"Prefer": "return=minimal"})

    def save_getsongbpm(self, record_id: int, fields: dict) -> bool:
        """Only fill gaps that are still open when this lookup completes."""
        path = f"/records?id=eq.{int(record_id)}&kind=eq.music&bpm=is.null&gsb_checked_at=is.null&select=id"
        if "key_root" in fields:
            path += "&key_root=is.null"
        return bool(self._call("PATCH", path, fields, {"Prefer": "return=representation"}))

    def save_measurement(self, record_id: int, fields: dict) -> bool:
        """Skip the write if a correction arrived during decoding. Revisit remaining gaps later."""
        path = f"/records?id=eq.{int(record_id)}&kind=eq.music&source=eq.Internet%20Archive&select=id"
        if "bpm" in fields:
            path += "&bpm=is.null"
        if "key_root" in fields:
            path += "&key_root=is.null"
        return bool(self._call("PATCH", path, fields, {"Prefer": "return=representation"}))

    def insert_records(self, rows: list[dict], conflict: str = "youtube_id") -> None:
        """Add new records; rows already stored (same youtube_id, or archive_id for Internet Archive) are skipped."""
        if rows:
            self._call("POST", f"/records?on_conflict={conflict}", rows,
                       {"Prefer": "resolution=ignore-duplicates,return=minimal"})

    def existing_archive_items(self, items: list[str]) -> set[str]:
        found: set[str] = set()
        for i in range(0, len(items), 50):
            chunk = ",".join('"' + x.replace('"', "") + '"' for x in items[i:i + 50])
            rows = self._call("GET", "/records?select=archive_item&archive_item=in.(" + urllib.parse.quote(chunk, safe='",') + ")")
            found |= {r["archive_item"] for r in rows or []}
        return found

    def style_names(self) -> dict[str, str]:
        """Discogs style names already in the crate, lower-case -> exact name (for matching archive.org subjects)."""
        data = self._call("POST", "/rpc/filter_options", {}) or {}
        return {s["name"].lower(): s["name"] for s in data.get("styles", []) if s.get("name")}

    def count_records(self) -> int | None:
        """Total records, or None (with the reason printed) if the database can't be read."""
        req = urllib.request.Request(self.base + "/records?select=id&limit=1", headers={**self.headers, "Prefer": "count=exact"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                total = r.headers.get("Content-Range", "").split("/")[-1]
                return int(total) if total.isdigit() else None
        except urllib.error.HTTPError as e:
            print(f"  Couldn't read the database ({e.code}): {e.read().decode(errors='replace')[:300]}")
            if e.code in (401, 403):
                print("  -> Check the SUPABASE_SECRET_KEY secret: it should be the secret key (sb_secret_...) or service_role key.")
            if e.code == 404:
                print("  -> Check the SUPABASE_URL secret: it should be https://<project>.supabase.co with nothing after it.")
            return None
        except NETWORK_ERRORS as e:
            print(f"  Couldn't reach the database: {e} -> check the SUPABASE_URL secret.")
            return None
