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
