"""One read-only Tavily Basic search per eligible recording. Aggregate logs only."""
import os
import time
from collections import Counter

from common import Supabase
from research import Tavily, assess, evidence, queries

SOURCES = {"getsongbpm.com": "GetSongBPM", "www.getsongbpm.com": "GetSongBPM"}


def run(db, client):
    client.check_budget()
    cap = min(100, client.remaining)
    if not cap:
        raise SystemExit("No free budget")
    rows = db.select("select=artist,title&kind=eq.music&bpm=is.null"
                     "&artist=not.is.null&title=not.is.null&order=dig_order.asc,id.asc&limit=100")
    counts, seen = Counter(), set()
    try:
        for row in rows:
            variants = queries(row, {})
            if not variants or len(variants[0]) > 400:
                counts["ineligible"] += 1
                continue
            query = variants[0].removesuffix(" key")
            if query.casefold() in seen:
                counts["duplicate"] += 1
                continue
            if len(seen) >= cap:
                break
            if seen:
                time.sleep(1.1)
            seen.add(query.casefold())
            hits = client.search(query)
            proof = [e for h in hits for e in evidence(row, h, SOURCES, {})]
            counts["with_hits"] += bool(hits)
            counts[assess(proof, "bpm")["status"]] += 1
            counts["completed"] += 1
    finally:
        print("Sample", len(rows), "attempted", len(seen), "counts", dict(counts))
    if not counts["completed"]:
        raise SystemExit("No completed queries")


if __name__ == "__main__":
    try:
        run(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]),
            Tavily(os.environ["TAVILY_API_KEY"], SOURCES))
    except Exception as exc:
        raise SystemExit("Pilot stopped: " + type(exc).__name__) from None
