"""Matching helpers: is this track title the same song as that one?"""

from __future__ import annotations

import difflib
import re
import unicodedata

NOTES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FLAT_TO_SHARP = {"Db": "C#", "Eb": "D#", "Gb": "F#", "Ab": "G#", "Bb": "A#", "Cb": "B", "Fb": "E"}

_NOISE = re.compile(
    r"\((?:[^)]*(?:remaster|mono|stereo|version|mix|edit|live|single|lp|bonus|original|instrumental)[^)]*)\)|"
    r"\[(?:[^\]]*)\]|\b(?:remastered|remaster)\b.*$",
    re.I,
)


def norm(text: str) -> str:
    """Lowercase, strip accents, punctuation, and noise like "(Original Mono Version)"."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = _NOISE.sub(" ", text)
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def title_score(a: str, b: str) -> float:
    """0–1 similarity of two track titles; 1.0 when one contains the other."""
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb or (len(nb) >= 4 and nb in na) or (len(na) >= 4 and na in nb):
        return 1.0
    return difflib.SequenceMatcher(None, na, nb).ratio()


def best_match(title: str, candidates: list[tuple[str, str]], threshold: float = 0.8) -> str | None:
    """candidates: (candidate title, id). Returns the id of the best match above the threshold, if any."""
    best_id, best = None, 0.0
    for cand_title, cid in candidates:
        s = title_score(title, cand_title)
        if s > best:
            best_id, best = cid, s
    return best_id if best >= threshold else None


def key_from_name(key: str | None, scale: str | None) -> tuple[int, str] | None:
    """("A", "minor") -> (9, "min"). Accepts sharps or flats."""
    if not key or not scale:
        return None
    k = FLAT_TO_SHARP.get(key.strip(), key.strip())
    if k not in NOTES_SHARP:
        return None
    s = scale.strip().lower()
    if s.startswith("maj"):
        return NOTES_SHARP.index(k), "maj"
    if s.startswith("min"):
        return NOTES_SHARP.index(k), "min"
    return None


_JUNK = [
    re.compile(r"\*[^*]*\*"),                                   # *uploader tags*
    re.compile(r"\[[^\]]*\]"),                                  # [1987], [HQ]
    re.compile(r"\((?:[^)]*(?:full album|official|audio|video|hq|hd|lyrics|1080p|720p|remaster)[^)]*)\)", re.I),
    re.compile(r"\b(?:full album|official (?:audio|video)|hq audio|hd)\b", re.I),
    re.compile(r"\(\s*(?:19|20)\d\d\s*\)"),                      # (1976)
    re.compile(r"(?:^|\s)(?:19|20)\d\d(?=\s*[,/|-]|$)"),             # 1988, ...
]


def clean_video_title(video_title: str, artist: str, release_title: str | None = None) -> str:
    """Best-effort tidy-up of a YouTube title when no track on the release matches it."""
    t = video_title or ""
    for rx in _JUNK:
        t = rx.sub(" ", t)
    # Drop the artist name wherever it leads or trails ("Artist - Track", "Track - Artist", "Artist / Track").
    parts = [p.strip(" -–—/|,:") for p in re.split(r"\s+[-–—/|]\s+|\s*[|/]\s*", t) if p.strip(" -–—/|,:")]
    a = norm(artist.split(",")[0])
    kept = [p for p in parts if norm(p) != a and not (a and norm(p).startswith(a) and len(norm(p)) - len(a) < 3)]
    t = " - ".join(kept) if kept else t
    t = re.sub(r"\s{2,}", " ", t).strip(" -–—/|,:")
    return t or release_title or video_title


def title_from_tracklist(video_title: str, artist: str, tracklist: list[dict], release_title: str | None = None) -> tuple[str, bool]:
    """(title, matched): the release track this video plays, or a cleaned-up video title.
    Full-album videos are labelled as the album."""
    if re.search(r"full\s*album|full\s*lp", video_title or "", re.I) and release_title:
        return f"{release_title} (full album)", True
    tracks = [(t.get("title") or "", t.get("title") or "") for t in tracklist or []
              if (t.get("type_") or "track") == "track" and t.get("title")]
    hit = best_match(video_title, tracks, threshold=0.8)
    if hit:
        return hit, True
    cleaned = clean_video_title(video_title, artist, release_title)
    hit = best_match(cleaned, tracks, threshold=0.8)
    return (hit, True) if hit else (cleaned, False)
