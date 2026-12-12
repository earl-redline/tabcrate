"""Independent worker. No page crawling, audio, model inference or automatic acceptance."""
import argparse
import hashlib
import json
import os
import re
import time
import unicodedata
import urllib.request
import uuid
from datetime import datetime, timezone
from typing import Protocol
from urllib.parse import urlsplit

from common import Supabase
from matching import key_from_name

VERSION = r"\b(?:live|cover|remix|mix|edit|remaster(?:ed)?|instrumental|acoustic|demo|karaoke|version|sped up|slowed|mono|stereo)\b"
UNKNOWN = {"unknown", "various", "various artists", "unknown artist", "va"}


def clean(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"(?i)\s*[\[(](?:official )?(?:music video|audio|video|lyrics?|hd)[\])]", "", s)
    return " ".join(s.replace('"', " ").split())


def norm(s):
    s = clean(s).casefold().replace("’", "").replace("'", "")
    s = re.sub(r"\b(?:ft|featuring|feat)\b", "feat", s)
    return " ".join(re.findall(r"[^\W_]+", s))


def identity(r):
    a, t = clean(r["artist"]), clean(r["title"])
    t = re.sub("^" + re.escape(a) + r"\s*[-–—:]+\s*", "", t, flags=re.I)
    return a, t


def queries(r, aliases):
    a, t = identity(r)
    if not norm(a) or norm(a) in UNKNOWN or not norm(t) or re.search(r"(?i)\bfull album\b", t):
        return []
    base = f'"{a}" "{t}"'
    album = clean(r.get("release_title"))
    extra = " ".join(str(x) for x in (album, r.get("year")) if x)
    code = r.get("musicbrainz_recording_id") or r.get("discogs_release_id")
    alt = aliases.get(norm(a)) or re.split(r"(?i)\s+(?:feat\.?|ft\.?|featuring)\s+", a)[0]
    return list(dict.fromkeys(filter(None, [
        base + " BPM key", f"{base} {extra} tempo" if extra else "",
        f"{base} {code} BPM" if code else "", f'"{alt}" "{t}" tempo musical key'
    ])))


def parse_key(value):
    v = value.strip().replace("♭", "b").replace("♯", "#")
    wheel = re.fullmatch(r"(1[0-2]|[1-9])([AB])", v, re.I)
    if wheel:
        minor = wheel[2].upper() == "A"
        return ((int(wheel[1])-8)*7 + (9 if minor else 0)) % 12, "min" if minor else "maj"
    m = re.fullmatch(r"([A-G])([#b]?)\s*(maj(?:or)?|min(?:or)?|m)", v, re.I)
    if m:
        # Common compact notation uses A for major and Am for minor. Require explicit mode.
        if m[3] == "M":
            return None
        return key_from_name(m[1].upper()+m[2], "major" if m[3].lower().startswith("maj") else "minor")


def extract(text):
    for m in re.finditer(r"(?i)(?:\b(?:tempo|bpm)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)\b|(?<![\d.])\b(\d{2,3}(?:\.\d+)?)\s*bpm\b)", text):
        bpm = float(m[1] or m[2])
        if 20 <= bpm <= 300:
            yield "bpm", str(round(bpm, 1)), m.start()
    for m in re.finditer(r"(?i)\b(?:key(?: of)?|camelot)\s*[:=]?\s*((?:1[0-2]|[1-9])[AB]|[a-g][b♭#♯]?\s*(?:maj(?:or)?|min(?:or)?|m))\b", text):
        k = parse_key(m[1])
        if k:
            yield "key", f"{k[0]}:{k[1]}", m.start()


def evidence(row, hit, sources, aliases):
    # Map approved hosts to an independent publisher, not one vote per search hit.
    url = hit.get("url", "")
    u = urlsplit(url)
    publisher = sources.get(u.hostname)
    if not publisher or u.scheme != "https" or u.netloc.lower() != u.hostname or u.query and len(u.query)>150:
        return []
    a,t = identity(row)
    if any(u.hostname == d or u.hostname.endswith("."+d) for d in
           ("youtube.com","youtu.be","deezer.com","tunebat.com")):
        return []
    title = norm(hit.get("name"))
    artists = [norm(a), norm(aliases.get(norm(a)))]
    contains = lambda x: x and " "+x+" " in " "+title+" "
    if not contains(norm(t)) or not any(map(contains,artists)) or norm(t) in artists and title.count(norm(t))<2:
        return []
    # Require complete title and artist segments. A longer song with the same prefix is unsafe.
    parts = [norm(x) for x in re.split(r"\s+[-–—|:/]\s+|\s+by\s+",hit["name"],flags=re.I)]
    parts = [re.sub(r"^(?:bpm and key (?:for|of) |key and bpm (?:for|of) )","",x) for x in parts]
    if norm(t) not in parts or not set(artists).intersection(filter(None,parts)):
        return []
    versions = lambda s: sorted(re.findall(VERSION, s))
    if versions(title) != versions(norm(a+" "+t)):
        return []
    years = re.findall(r"\b(?:19|20)\d\d\b", title)
    if row.get("year") and years and str(row["year"]) not in years:
        return []
    # Only short, attributed extracts. Discard lists, different cuts and mixed-song snippets.
    snippet = (hit.get("snippet") or hit.get("text") or "")[:600]
    if re.search(r"(?i)\b(?:playlist|tracklist|top \d+|full album)\b", title+" "+snippet):
        return []
    if set(versions(norm(snippet))) - set(versions(title)):
        return []
    now = datetime.now(timezone.utc).isoformat()
    result = []
    for field, value, pos in extract(hit.get("name","")+" "+snippet):
        text = hit["name"]+" "+snippet
        result.append(dict(field=field, value=value, url=url, publisher=publisher,
                           excerpt=text[max(0,pos-85):pos+85], checked=now))
    return result


def assess(items, field):
    seen = {}
    for e in items:
        if e["field"] == field:
            seen.setdefault((e["publisher"],e["value"]), e)
    proof = list(seen.values())
    values = sorted({e["value"] for e in proof})
    if not values:
        return dict(status="unresolved", evidence=[])
    if len(values)>1:
        half = field=="bpm" and any(abs(float(x)*2-float(y))<=1 for x in values for y in values)
        return dict(status="conflicting", reason="half/double time" if half else "different values", evidence=proof)
    distinct = {norm(e["excerpt"]) for e in proof}
    return dict(status="high" if len(distinct)>=2 else "uncertain", value=values[0], evidence=proof)


class SearchProvider(Protocol):
    def search(self, query: str) -> list[dict]: ...


class Fake:
    def __init__(self, fixtures=None):
        self.fixtures = fixtures or {}

    def search(self, query):
        return self.fixtures.get(query, [])


class LangSearch:
    def __init__(self, key):
        self.key = key

    def search(self, query):
        body = dict(query=query, count=5, contents={"text":{"maxCharacters":3000}}, freshness="noLimit")
        req = urllib.request.Request("https://api.langsearch.com/v1/web-search",
                                     json.dumps(body).encode(), {"Content-Type":"application/json"})
        req.add_unredirected_header("Authorization", "Bearer "+self.key)
        with urllib.request.urlopen(req, timeout=20) as response:
            data = json.loads(response.read(1_000_000))
        hits = data["data"]["webPages"]["value"]
        if not isinstance(hits, list):
            raise ValueError("invalid result list")
        return hits[:5]


def investigate(row, fields, provider: SearchProvider, sources, aliases):
    items = []
    for q in queries(row, aliases):
        for hit in provider.search(q):
            items.extend(evidence(row,hit,sources,aliases))
        if all(assess(items,f)["status"] in ("high","conflicting") for f in fields):
            break
    return {f:assess(items,f) for f in fields}


class Paused(Exception):
    """No eligible quota or lease, so do not spend a retry."""


class Metered:
    def __init__(self, rpc, provider, sources, lease, ceiling):
        self.rpc, self.provider, self.sources = rpc, provider, sources
        self.lease, self.ceiling = lease, ceiling

    def search(self, query):
        digest = hashlib.sha256(("langsearch-v1:"+query).encode()).hexdigest()
        ticket = self.rpc("reserve", dict(token=self.lease, digest=digest, ceiling=self.ceiling))
        if ticket is None:
            raise Paused
        if isinstance(ticket,list):
            return ticket
        time.sleep(1.1)
        hits = [h for h in self.provider.search(query)
                if urlsplit(h.get("url","")).hostname in self.sources]
        hits = [dict(name=h.get("name","")[:240],url=h["url"],snippet=(h.get("snippet") or h.get("text") or "")[:600])
                for h in hits if len(h["url"])<=1024]
        self.rpc("cache",dict(token=self.lease, digest=digest, hits=hits))
        return hits


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--provider", choices=["fake","none","langsearch"],default="fake")
    cli.add_argument("--pilot", action="store_true")
    cli.add_argument("--review-file", help="New local JSONL file for a private pilot audit")
    args = cli.parse_args()
    if args.provider!="langsearch":
        print("Offline. Use unittest for fixtures. No catalogue access.")
        return
    env = os.environ
    if env.get("RESEARCH_ENABLED")!="true":
        raise SystemExit("Research disabled")
    sources = json.loads(env["RESEARCH_SOURCES"])
    if (not isinstance(sources,dict) or not sources or
            not all(isinstance(v,str) and v.strip() for v in sources.values())):
        raise SystemExit("Set permitted evidence hosts and publishers")
    aliases = {norm(k):v for k,v in json.loads(env.get("RESEARCH_ALIASES") or "{}").items()}
    ceiling = int(env.get("RESEARCH_MAX_SEARCHES") or "0")
    if ceiling<=0 or not env.get("LANGSEARCH_API_KEY") or env.get("RESEARCH_FREE_ONLY")!="true":
        raise SystemExit("No free search allowance or API key")
    provider = LangSearch(env["LANGSEARCH_API_KEY"])
    db = Supabase(env["SUPABASE_URL"],env["SUPABASE_SECRET_KEY"])
    if args.pilot:
        from collections import Counter
        counts, cache = Counter(), {}
        class Pilot:
            def search(self, query):
                if query not in cache:
                    if len(cache)>=ceiling:
                        raise RuntimeError("pilot request cap reached")
                    time.sleep(1.1)
                    cache[query] = provider.search(query)
                return cache[query]
        audit = []
        for r in db.select("select=id,title,artist,release_title,year,musicbrainz_recording_id,discogs_release_id,key_root"
                           "&kind=eq.music&bpm=is.null&order=dig_order.asc,id.asc&limit=100"):
            fields = ["bpm","key"] if r["key_root"] is None else ["bpm"]
            result = investigate(r,fields,Pilot(),sources,aliases)
            audit.append(dict(record_id=r["id"], result=result))
            for field in fields:
                counts[field+" "+result[field]["status"]] += 1
        if args.review_file:
            with open(args.review_file,"x", encoding="utf-8") as f:
                for entry in audit:
                    print(json.dumps(entry),file=f)
        print("Read-only pilot",dict(counts),"queries",len(cache))
        return

    def rpc(action, payload):
        return db._call("POST","/rpc/research_worker",{"op":action,"p":payload})
    rpc("scan",{})
    start = time.monotonic()
    while time.monotonic()-start < 2400:
        token = str(uuid.uuid4())
        job = rpc("claim",{"token":token,"ceiling":ceiling})
        if not job:
            break
        try:
            engine = Metered(rpc,provider,sources,token,ceiling)
            output = rpc("reuse",dict(token=token)) or {}
            missing = [f for f in job["fields"] if f not in output]
            if missing:
                output.update(investigate(job["record"],missing,engine,sources,aliases))
        except Paused:
            rpc("defer",dict(token=token))
            break
        except Exception as exc:
            rpc("error",dict(token=token))
            raise SystemExit("Stopped safely: "+type(exc).__name__) from None
        rpc("finish",dict(token=token,results=output))


if __name__ == "__main__":
    main()
