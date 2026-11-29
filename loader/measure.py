"""Our own BPM + key measuring, for audio we're allowed to analyse: Internet Archive files only
(public domain / CC0 / CC BY). NEVER YouTube or any other site's audio.

For each Internet Archive music record not yet measured: ffmpeg streams ~60 seconds of the MP3 (from 0:30, or
from the start for short files), we estimate tempo from the beat pattern and key from which notes are loudest,
then save them with bpm_source / key_source = 'tabcrate'. Results we aren't confident about are left unknown.
Every record tried is marked measured_at so it isn't tried again.

Needs numpy (installed by the workflow) and ffmpeg (on GitHub's runners). Pure measuring code, no extra libraries.
"""

from __future__ import annotations

import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import quote

SR = 22050
USER_AGENT = "TabCrateDig/1.0 (+https://tabcrate.vercel.app; tabcrate@gmail.com)"
WORKERS = 3          # files measured at once (polite to archive.org)
BATCH = 30
MIN_KEY_CONFIDENCE = 0.55
MIN_TEMPO_CONFIDENCE = 0.08

# Krumhansl-Kessler key profiles (how strongly each note belongs to a major / minor key starting on C).
MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]


def decode(source: str, start: float = 30, seconds: float = 60):
    """Mono float samples at 22,050 Hz from a URL or file, or None."""
    import numpy as np
    cmd = ["ffmpeg", "-nostdin", "-loglevel", "error"]
    if source.startswith("http"):
        cmd += ["-user_agent", USER_AGENT]
    cmd += ["-ss", str(start), "-t", str(seconds), "-i", source, "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"]
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=120).stdout
    except subprocess.TimeoutExpired:
        return None
    y = np.frombuffer(out, dtype=np.float32)
    return y if y.size else None


def _frames(y, n_fft: int, hop: int):
    import numpy as np
    if y.size < n_fft:
        y = np.pad(y, (0, n_fft - y.size))
    count = 1 + (y.size - n_fft) // hop
    idx = np.arange(n_fft)[None, :] + hop * np.arange(count)[:, None]
    return y[idx] * np.hanning(n_fft)[None, :]


def tempo(y) -> tuple[float | None, float]:
    """(bpm, confidence) from the autocorrelation of an onset (note-start) envelope."""
    import numpy as np
    hop, n_fft = 512, 2048
    fps = SR / hop
    mag = np.abs(np.fft.rfft(_frames(y, n_fft, hop), axis=1))
    logmag = np.log1p(100 * mag)
    flux = np.maximum(0, np.diff(logmag, axis=0)).sum(axis=1)
    if flux.size < fps * 8:
        return None, 0.0
    k = int(fps)  # remove slow loudness changes (1-second moving average)
    flux = np.maximum(0, flux - np.convolve(flux, np.ones(k) / k, mode="same"))
    flux = flux - flux.mean()
    n = flux.size
    spec = np.fft.rfft(flux, 2 * n)
    ac = np.fft.irfft(spec * np.conj(spec))[:n]
    if ac[0] <= 0:
        return None, 0.0
    ac = ac / ac[0]

    def at(lag: float) -> float:
        if lag >= n - 1:
            return 0.0
        i = int(lag)
        return float(ac[i] + (ac[i + 1] - ac[i]) * (lag - i))

    best, best_score, best_raw = None, -1.0, 0.0
    for bpm in np.arange(60, 180.01, 0.25):
        lag = 60 * fps / bpm
        raw = at(lag)
        score = (raw + 0.5 * at(2 * lag) + 0.25 * at(4 * lag)) * np.exp(-0.5 * (np.log2(bpm / 110) / 0.8) ** 2)
        if score > best_score:
            best, best_score, best_raw = float(bpm), score, raw
    if best is None or best_raw < MIN_TEMPO_CONFIDENCE:
        return None, best_raw
    # Slow picks are often half the real speed: take double time when the beat at twice the speed is as strong.
    lag = 60 * fps / best
    # (Below 90 BPM, a clear beat at double speed usually means the real tempo is double. Half/double mix-ups
    # are also covered on the site by the "count half and double time" option.)
    if best < 90 and at(lag / 2) >= max(0.4 * at(lag), 0.2):
        best = best * 2
    # Fine pass: sharpen around the pick using several multiples of the beat (no preference for any tempo).
    def comb(b: float) -> float:
        l = 60 * fps / b
        return sum(at(l * m) for m in (1, 2, 3, 4))
    best = max(np.arange(best - 2, best + 2.001, 0.05), key=comb)
    return round(float(best), 1), best_raw


def key(y) -> tuple[int | None, str | None, float]:
    """(root 0-11 with C=0, 'maj'/'min', confidence) by matching note strengths to key profiles."""
    import numpy as np
    n_fft, hop = 8192, 4096
    mag = np.abs(np.fft.rfft(_frames(y, n_fft, hop), axis=1))
    freqs = np.fft.rfftfreq(n_fft, 1 / SR)
    keep = (freqs >= 65) & (freqs <= 2000)
    pcs = (np.round(12 * np.log2(freqs[keep] / 440.0)).astype(int) + 9) % 12  # A=9 when C=0
    frames = mag[:, keep]
    frames = frames / (frames.sum(axis=1, keepdims=True) + 1e-9)
    chroma = np.zeros(12)
    np.add.at(chroma, pcs, frames.sum(axis=0))
    if chroma.sum() <= 0:
        return None, None, 0.0
    best = (None, None, -2.0)
    for mode, profile in (("maj", MAJOR), ("min", MINOR)):
        p = np.array(profile)
        for root in range(12):
            r = float(np.corrcoef(chroma, np.roll(p, root))[0, 1])
            if r > best[2]:
                best = (root, mode, r)
    if best[2] < MIN_KEY_CONFIDENCE:
        return None, None, best[2]
    return best


def measure(source: str) -> dict:
    y = decode(source, 30, 60)
    if y is None or y.size < SR * 15:
        y = decode(source, 0, 60)
    if y is None or y.size < SR * 10:
        return {}
    out = {}
    bpm, _ = tempo(y)
    if bpm:
        out.update(bpm=bpm, bpm_source="tabcrate")
    root, mode, _ = key(y)
    if root is not None:
        out.update(key_root=root, key_mode=mode, key_source="tabcrate")
    return out


def audio_url(item: str, file: str) -> str:
    return f"https://archive.org/download/{quote(item)}/{'/'.join(quote(p) for p in file.split('/'))}"


def run(db, budget_minutes: float, dry_run: bool) -> int:
    try:
        import numpy  # noqa: F401
    except ImportError:
        print("Measure: numpy isn't installed, skipping.")
        return 0
    deadline = time.time() + budget_minutes * 60
    tried = bpm_found = key_found = 0
    with ThreadPoolExecutor(WORKERS) as pool:
        while time.time() < deadline:
            rows = db.select("select=id,archive_item,archive_file,bpm,key_root&source=eq.Internet%20Archive"
                             "&kind=eq.music&measured_at=is.null&archive_item=not.is.null"
                             f"&order=id.asc&limit={BATCH}")
            if not rows:
                break
            results = list(pool.map(lambda r: measure(audio_url(r["archive_item"], r["archive_file"])), rows))
            now = datetime.now(timezone.utc).isoformat()
            for r, found in zip(rows, results):
                fields = {"measured_at": now}
                if "bpm" in found and r.get("bpm") is None:
                    fields.update(bpm=found["bpm"], bpm_source="tabcrate")
                    bpm_found += 1
                if "key_root" in found and r.get("key_root") is None:
                    fields.update(key_root=found["key_root"], key_mode=found["key_mode"], key_source="tabcrate")
                    key_found += 1
                tried += 1
                if dry_run:
                    print(f"  {r['archive_item']}/{r['archive_file']}: {found or 'no confident result'}")
                else:
                    db.update_record(r["id"], fields)
            if dry_run:
                break
    print(f"Measure: done. Tried {tried} Internet Archive tracks: BPM for {bpm_found}, key for {key_found}.")
    return 0
