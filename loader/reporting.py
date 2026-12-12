"""Best-effort run summaries. A reporting outage must never interrupt catalogue updates."""

import json
import urllib.request

from common import NETWORK_ERRORS


def report(db, provider, attempts, matched, *, errors=0, retries=0, bpm=0, keys_found=0):
    summary = dict(provider=provider, attempts=attempts, matched=matched, errors=errors,
                   retries=retries, bpm=bpm, keys_found=keys_found)
    # Single short POST. The general database client exits on errors and retries ambiguous writes.
    req = urllib.request.Request(f"{db.base}/enrichment_runs", data=json.dumps(summary).encode(),
                                 headers={**db.headers, "Prefer": "return=minimal"})
    try:
        with urllib.request.urlopen(req, timeout=10):
            pass
    except NETWORK_ERRORS as exc:
        print(f"Coverage summary for {provider} unavailable ({type(exc).__name__}).")
