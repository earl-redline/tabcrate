"""Read-only Tavily source discovery. Only aggregate host frequencies leave this process."""
import os
import re
import time
from collections import Counter
from urllib.parse import urlsplit

from common import Supabase
from research import Tavily, queries


def result_hosts(results):
    if not isinstance(results, list):
        raise ValueError("Invalid result list")
    hosts = set()
    for hit in results[:5]:
        url = hit.get("url") if isinstance(hit, dict) else None
        if not isinstance(url, str):
            continue
        try:
            parsed = urlsplit(url)
            host = (parsed.hostname or "").removeprefix("www.").rstrip(".")
        except ValueError:
            continue
        if (parsed.scheme in {"http", "https"} and not parsed.username and len(host) <= 253
                and re.fullmatch(r"(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}", host)):
            hosts.add(host)
    return hosts


def discover(db, client):
    client.check_budget()
    cap = min(100, client.remaining)
    if not cap:
        raise SystemExit("No free discovery budget available.")
    rows = db.select("select=artist,title&kind=eq.music&bpm=is.null"
                     "&artist=not.is.null&title=not.is.null&order=dig_order.asc,id.asc&limit=100")
    seen, counts = set(), Counter()
    completed = with_hosts = 0
    try:
        for row in rows:
            variants = queries(row, {})
            if not variants or len(variants[0]) > 400 or variants[0].casefold() in seen:
                continue
            if len(seen) >= cap:
                break
            if seen:
                time.sleep(1.1)
            query = variants[0]
            seen.add(query.casefold())
            hosts = result_hosts(client.basic_results(query))
            counts.update(hosts)
            completed += 1
            with_hosts += bool(hosts)
    finally:
        print(f"Sample {len(rows)} | attempted {len(seen)} | completed {completed} | "
              f"with hosts {with_hosts} | distinct hosts {len(counts)}")
        for host, n in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0])):
            print(f"{host} {n}/{completed}")
    if not completed:
        raise SystemExit("No eligible searches completed.")


if __name__ == "__main__":
    try:
        discover(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]),
                 Tavily(os.environ["TAVILY_API_KEY"], {}))
    except Exception as exc:
        raise SystemExit("Discovery stopped: " + type(exc).__name__) from None
