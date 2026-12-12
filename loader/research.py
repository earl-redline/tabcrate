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
    if u.hostname in ("getsongbpm.com", "www.getsongbpm.com"):
        # Match the complete recording label including versions. Never parse numbers
        # from the title or the similar-tempo recommendations as measurements.
        if not re.fullmatch(r"/song/[^/]+/[a-zA-Z0-9]+/?", u.path):
            return []
        label = clean(hit.get("name"))
        m = re.fullmatch(r"BPM for (.+) [-–—] GetSongBPM", label, re.I)
        if not m or not norm(t) or not norm(a) or norm(a) in UNKNOWN:
            return []
        expected = [a, aliases.get(norm(a))]
        if not any(artist and m[1].casefold() == f"{t} ({artist})".casefold() for artist in expected):
            return []
        snippet = (hit.get("snippet") or "")[:600]
        snippet = re.split(r"(?i)similar tempo|similar songs|related songs|other songs|tracklist|top songs", snippet)[0]
        if set(re.findall(VERSION, norm(snippet))) - set(re.findall(VERSION, norm(a+" "+t))):
            return []
        # Only the BPM database is licensed here. Retain a fact and its source URL.
        facts = []
        for match in re.finditer(r"(?i)(?<![.\d])\b(\d{2,3}(?:\.\d)?)\s*(?:bpm|beats per minute)\b", snippet):
            tempo = float(match[1])
            if 20 <= tempo <= 300:
                facts.append(dict(field="bpm", value=str(tempo), url=url, publisher=publisher,
                                  excerpt=f"{tempo:g} BPM", checked=datetime.now(timezone.utc).isoformat()))
        return facts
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


class Tavily:
    """One Basic credit per uncached search. Never enable automatic upgrades."""

    def __init__(self, key, sources):
        self.key = key
        self.hosts = sorted(sources)
        self.remaining = 0
        self.cache_prefix = "tavily-basic-v1:" + json.dumps(self.hosts) + ":"

    def request(self, endpoint, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request("https://api.tavily.com/" + endpoint, data,
                                     {"Content-Type": "application/json"})
        req.add_unredirected_header("Authorization", "Bearer " + self.key)
        with urllib.request.urlopen(req, timeout=20) as response:
            return json.loads(response.read(1_000_000))

    def check_budget(self):
        self.remaining = 0
        usage = self.request("usage")
        account, key = usage["account"], usage["key"]
        used, limit = account["plan_usage"], account["plan_limit"]
        key_used, key_limit = key["usage"], key.get("limit")
        if (str(account["current_plan"]).casefold() not in {"researcher", "free"}
                or any(type(n) is not int or n < 0 for n in (used, limit, key_used))
                or not 0 < limit <= 1000
                or account["paygo_usage"] != 0 or account["paygo_limit"] not in (0, None)
                or (key_limit is not None and (type(key_limit) is not int or key_limit < 0))):
            raise SystemExit("Cannot verify free Tavily allowance. Check plan and billing settings.")
        # Count other keys too. Keep a buffer below the free plan's 1,000 credits.
        available = min(900, limit) - max(used, key_used)
        if key_limit is not None:
            available = min(available, key_limit - key_used)
        self.remaining = max(0, available)

    def basic_results(self, query, **filters):
        if self.remaining <= 0:
            raise Paused
        self.remaining -= 1
        data = self.request("search", dict(
            query=query, search_depth="basic", auto_parameters=False, max_results=5,
            include_answer=False, include_raw_content=False, **filters))
        hits = data["results"]
        if not isinstance(hits, list):
            raise ValueError("Invalid Tavily results")
        return hits[:5]

    def search(self, query):
        if not self.hosts:
            raise ValueError("Missing evidence hosts")
        hits = self.basic_results(query, include_domains=self.hosts, include_domains_mode="restrict")
        return [dict(name=h["title"], url=h["url"], snippet=h["content"][:600])
                for h in hits[:5] if isinstance(h, dict)
                and all(isinstance(h.get(k), str) for k in ("title", "url", "content"))
                and urlsplit(h["url"]).hostname in self.hosts]


class LangSearch:
    cache_prefix = "langsearch-v1:"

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


def investigate(row, fields, provider: SearchProvider, sources, aliases, max_queries=4):
    items = []
    for q in queries(row, aliases)[:max_queries]:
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
        digest = hashlib.sha256((getattr(self.provider, "cache_prefix", "fake:") + query).encode()).hexdigest()
        if isinstance(self.provider, Tavily) and not self.provider.remaining:
            raise Paused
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
    cli.add_argument("--provider", choices=["fake","none","langsearch","tavily"],default="fake")
    cli.add_argument("--pilot", action="store_true")
    cli.add_argument("--review-file", help="New local JSONL file for a private pilot audit")
    args = cli.parse_args()
    if args.provider in ("fake", "none"):
        print("Offline. Use unittest for fixtures. No catalogue access.")
        return
    env = os.environ
    if env.get("RESEARCH_ENABLED")!="true":
        raise SystemExit("Research disabled")
    sources = json.loads(env.get("RESEARCH_SOURCES") or "{}")
    if (not isinstance(sources,dict) or not sources or
            not all(isinstance(v,str) and v.strip() for v in sources.values())):
        raise SystemExit("Set permitted evidence hosts and publishers")
    aliases = {norm(k):v for k,v in json.loads(env.get("RESEARCH_ALIASES") or "{}").items()}
    ceiling = int(env.get("RESEARCH_MAX_SEARCHES") or "0")
    key = env.get(args.provider.upper() + "_API_KEY")
    if ceiling<=0 or not key or env.get("RESEARCH_FREE_ONLY")!="true":
        raise SystemExit("No free search allowance or API key")
    if args.provider == "tavily":
        provider = Tavily(key, sources)
        try:
            provider.check_budget()
        except Exception as exc:
            raise SystemExit("Tavily usage check failed: " + type(exc).__name__) from None
        if not provider.remaining:
            print("Tavily monthly budget exhausted. No searches.")
            return
        ceiling = min(ceiling, 100 if args.pilot else 30)
    else:
        provider = LangSearch(key)
    db = Supabase(env["SUPABASE_URL"],env["SUPABASE_SECRET_KEY"])
    if args.pilot:
        from collections import Counter
        counts, cache = Counter(), {}
        class Pilot:
            def search(self, query):
                if query not in cache:
                    if len(cache)>=ceiling:
                        raise Paused
                    time.sleep(1.1)
                    try:
                        cache[query] = provider.search(query)
                    except Paused:
                        raise
                    except Exception as exc:
                        raise SystemExit("Pilot search failed: " + type(exc).__name__) from None
                return cache[query]
        audit = []
        for r in db.select("select=id,title,artist,release_title,year,musicbrainz_recording_id,discogs_release_id,key_root"
                           "&kind=eq.music&bpm=is.null&order=dig_order.asc,id.asc&limit=100"):
            fields = ["bpm","key"] if r["key_root"] is None else ["bpm"]
            try:
                result = investigate(r, fields, Pilot(), sources, aliases,
                                     max_queries=1 if args.provider == "tavily" else 4)
            except Paused:
                print("Pilot stopped at search limit. Reporting completed tracks only.")
                break
            audit.append(dict(record_id=r["id"], result=result))
            for field in fields:
                counts[field+" "+result[field]["status"]] += 1
        if args.review_file:
            with open(args.review_file,"x", encoding="utf-8") as f:
                for entry in audit:
                    print(json.dumps(entry),file=f)
        print("Read-only pilot tracks",len(audit),dict(counts),"queries",len(cache))
        return

    def rpc(action, payload):
        return db._call("POST","/rpc/research_worker",{"op":action,"p":payload})
    rpc("scan",{})
    start = time.monotonic()
    while time.monotonic()-start < 2400:
        if isinstance(provider, Tavily) and not provider.remaining:
            break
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
