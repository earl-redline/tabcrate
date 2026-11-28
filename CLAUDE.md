# TabCrate: project notes

Read this first. It is the memory of the project between sessions.

## What this is
TabCrate is a sample-digging website for music producers, a better-organized alternative to Samplette.
Users filter records by genre, style, key, major/minor, BPM, era, region and source, then "dig" a random
match that plays on the page. A browser-extension sampler is a separate, later product.

The owner is new to coding and makes changes by asking Claude. Explain changes in plain words,
keep things simple, and keep this file up to date when decisions change.

## Stack
- Next.js (App Router) + TypeScript, deployed on Vercel from the `main` branch of GitHub `tabcrate-sample/tabcrate`.
  Live site: https://tabcrate.vercel.app (Vercel team `tabcrate`, project `tabcrate`).
- Supabase for the database and sign-in. Project ref `pwhpznwckqorezcsftuu` (us-west-2). Schema applied; mirror in
  `supabase/schema.sql` (keep it in sync). The site reads it server-side (Vercel env vars `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`, set on the Vercel project) through Supabase's REST API, no client library.
  Migrations so far: create_catalogue_and_favorites, grant_table_privileges, tighten_public_role_privileges,
  add_rights_holders, filter_options_function, add_enrichment_tracking, add_title_tracking, add_internet_archive_audio. New tables need explicit GRANTs (this project doesn't auto-grant) plus RLS policies.
- No other dependencies. Avoid adding libraries unless they do real work.

## Where things live
- `src/config/site.ts`: **settings**. Section names and order, dialogue types, Wildcard themes, sort options,
  queue/fetch sizes, style limit, banner text. Most change requests start here.
  Genres, styles, eras, regions and sources are NOT hard-coded: they come from the database via the
  `filter_options()` SQL function (with counts), so they always match Discogs' exact names.
- `src/lib/query.ts`: turns filters into a Supabase REST query (pure, tested). Groups stack (AND); options within
  a group widen (OR). Shuffle = random `dig_order` column from a random seed, wrapping around.
- `src/lib/db.ts`: server-only database access (records page, records by id, filter options, contact lookup).
- `src/app/api/dig/route.ts` (next page of matches) and `src/app/api/records/route.ts` (favorites by id).
- `src/lib/music.ts`: key names, Camelot wheel, key colours, compatible keys.
- `src/lib/types.ts`: data shapes (`DigRecord`, `FilterState`...).
- `src/components/`: one piece of the page per file: `Digger` (state + wiring), `Header`, `FilterRail`,
  `NowPlaying`, `Turntable`, `Player`, `ClearancePanel`, `QueueList`.
- `src/app/globals.css`: all styling; colours are CSS variables at the top.
- `src/app/credits/page.tsx`: data credits. List every data source we use. (GetSongBPM links removed Nov 27 since
  we have no key; if a key ever arrives, their terms require a backlink here and in the homepage footer.)
- `src/lib/test-query.ts`: query-builder checks. Run `npx tsx src/lib/test-query.ts`.
- `loader/`: data loading (Python, standard library only, runs on GitHub Actions, not on Vercel).
  - `daily.py`: **the daily dig**. Runs every source in `SOURCES` with its own time budget. New source = new file
    with `run(db, budget_minutes, dry_run) -> int` + one line in `SOURCES`.
  - `discogs_api.py`: Discogs source via the official API (token, 60 req/min, paced at ~55). Random style+year
    searches of **masters** (one per album, original year), skips masters already stored, reads the master
    (videos, genres, styles, year) then its main release (label, country, credits). 2 requests per album.
    One record per YouTube video. Style lists (exact Discogs names, e.g. "Bossanova") live at the top of the file.
  - `musicbrainz.py`: links records to MusicBrainz recordings: Discogs release URL lookup -> Discogs master URL
    lookup (release group; linked far more often) -> artist+title search (score >= 80 plus our own title/artist
    check). Records with cleaned titles go first. ~1 req/s, identifying User-Agent. Marks `mb_checked_at`.
    First live run: 12 of 85 matched (14%) before these improvements.
  - `acousticbrainz.py`: BPM + key from AcousticBrainz's compact feature dumps (rhythm ~1 GB, tonal ~0.8 GB,
    20220623, CC0). Builds `loader/.cache/acousticbrainz.sqlite` once (median BPM, most common key per recording),
    kept between runs by the actions/cache step (built Nov 27: 7,564,214 recordings, 11 min; cache key
    `acousticbrainz-index-20220623-v1`). The step's time budget starts after any build. Marks `ab_checked_at`;
    sets bpm/key with `*_source='acousticbrainz'`.
  - `getsongbpm.py`: optional BPM/key gap filler; skipped unless the `GETSONGBPM_KEY` secret exists. Untested live.
  - `retitle.py`: fixes titles on records loaded before track-list matching (reads each release once, 1 request;
    re-queues MusicBrainz if the title changed and no match was found). Marks `title_checked_at`.
  - `matching.py`: title normalising/similarity, key-name parsing, and `title_from_tracklist`: record titles are the
    release's **track title** matched from the YouTube video title (raw video title kept in `video_title`);
    unmatched titles are cleaned (years, [tags], *uploader notes*, "Official Audio", artist name); "Full Album"
    videos are titled "<album> (full album)".
  - `common.py`: shared helpers (YouTube ids, name cleaning, kind/themes, rights holders from release credits,
    contact details from label pages, minimal Supabase REST client).
  - Discogs contact lookups: up to CONTACT_LOOKUPS (default 400) label/company pages per run, cached in
    `rights_contacts` so each company is fetched once.
  - `internet_archive.py`: **Internet Archive source** (audio only, no video). Random pages of the collections in
    `COLLECTIONS` (LibriVox = dialogue, netlabels = music, opensource_audio = either), searched by exact license URL,
    then each item's file list (1 request/item, ~1 req/s, identifying User-Agent, backs off on 429). Keeps ONLY public
    domain (PD Mark, CC0) or plain CC BY: no NC/ND/SA. License re-checked per item. Up to 4 MP3s per item, one record
    per file (`archive_id` = item/file). Genres mapped from subjects to Discogs names (`GENRE_WORDS`); styles only if a
    subject exactly matches a Discogs style already in the crate. Wildcard searches with "/" break archive.org's
    search, so licenses are listed in full.
  - `regions.py`: Discogs country -> TabCrate region table.
  - `discogs_import.py`: alternative bulk loader for a locally downloaded Discogs dump file (manual use only).
- `.github/workflows/daily-dig.yml`: runs daily at 11:17 UTC and on demand. Secrets: `SUPABASE_URL`,
  `SUPABASE_SECRET_KEY`, `DISCOGS_TOKEN`.

## Decisions so far
- Look: dark Google-grey, retro vinyl, streetwear/graffiti/skate-shop feel. Fonts: Permanent Marker + Archivo.
  The owner likes the spinning record: keep it; it reacts to the record (glow = key colour on the Camelot
  wheel, pulse and spin = BPM; voice records glow white and breathe slowly).
- Filter rail sections, in order: **Music | Wildcard | Dialogue**.
  - Music: genre, style (narrows to chosen genres), major/minor, key (+ compatible keys), BPM (+ half/double time), hide unknown.
  - Wildcard: themes that cut across music and dialogue (Political, Protest, Religious, Space, Holiday, Field Recording), plus a Music/Dialogue toggle.
  - Dialogue: Discogs "Non-Music" styles (Spoken Word, Comedy, Dialogue, Speech, Interview, Radioplay, Poetry, Monolog, Education, Audiobook).
  - Shared: era, region, "pulled from" source.
  - **Exclude (Splice-style)**: each genre/style/dialogue type/theme/era/region/source bubble has a "−" on its
    right. Click the bubble to include it (turns **blue**); click the "−" to leave it out (bubble turns **red**, struck
    through; colours are `--include` / `--exclude` in globals.css; click
    either again to bring it back). Owner's choice over a separate Include/Exclude switch. Exclusions always win over includes. Unknown year/region records are
    kept. Stored in `FilterState.exclude`; the query uses `not.ov` / `not.in`.
- **Search box** at the top of the filter rail: every typed word (2+ letters) must appear in the artist, title or
  album (case-insensitive, `ilike`). It stacks with the other filters and searches within the current section.
  `FilterState.search`, built in `filterParams`. If the catalogue gets big and search slows, add a pg_trgm index.
- **Samples (WhoSampled-style)**: each music record links to a WhoSampled search ("look it up on WhoSampled").
  WhoSampled has no public API and is owned by Spotify (since Nov 2025): link only, never copy its data.
  Planned: "Samples / Sampled by" lists from MusicBrainz's CC0 recording-to-recording "samples material"
  relationships (both directions; no timestamps, coverage limited to MusicBrainz-matched records).
- Every record shows where it was pulled from (long term: many sources beyond YouTube).
- Internet Archive records play in a plain audio player (no video), have "Open on Internet Archive" instead of
  "Listen on YouTube", and their "Clearing this sample" panel shows the license (PD/CC0: free to sample; CC BY:
  credit the artist), the license link and item page, plus "labels can be wrong, not legal advice".
- "Up next" shows only the next 32 matches (QUEUE_SIZE), fetched 48 at a time and topped up as you dig.
  Order options: Shuffle, BPM, Newest, Oldest, Artist.
- **Back** button: returns to the previous record, one step only (disabled until the next dig).
- YouTube player has three sizes: **half** (default; half the deck width, never under 200 px tall, the minimum
  YouTube allows), **full** (full width) and **closed** (silent). Owner does NOT want a tiny/corner player.
  `PLAYER_DEFAULT_MODE` in site.ts; choice remembered per browser. YouTube's rules don't allow audio with a hidden
  player or extracting audio, so never do that. Owner originally liked no player at all: future audio-only sources
  (Internet Archive files, Bandcamp's audio player)
  should play without any video.
- "⚑ Report a problem" link under each record (email with the record's id, YouTube and Discogs links filled in)
  and in the footer; address = `SITE.reportEmail` (tabcrate@gmail.com), helper in `src/lib/report.ts`.
- Favorites button sits top right. Favorites are in the browser (localStorage) until sign-in exists.
- Clearance: folded "Clearing this sample" panel that lists **who to contact**, with **✉ Email** buttons that open
  an email already addressed to that company (plus "Email all" per side), subject "Sample clearance: <title> – <artist>
  (<year>)" and the record's details at the bottom; the producer writes the message (owner's decision: no form, no
  pre-written request letter). Helper: `clearanceLink` in `src/lib/report.ts`. Recording side = label + ℗ owner/licensees; song side =
  publishers + songwriters, all from Discogs release credits. Contact = emails/websites/parent company from the
  company's Discogs page, keeping only the company's own site (a name word in the web address), its social pages,
  or an official registry (`is_contact_site` in loader/common.py); reference/history pages are dropped. Songwriters
  come from the matching track's credits when available. Anything not found shows "Not available". Never guess an address. Never imply a sample
  is cleared; say it's not legal advice.
- Unknown BPM/key shows "?" and is never invented.

## Data sources and rules
- Discogs: we use the official API with the owner's token (60 req/min authenticated) on a daily schedule.
  Monthly dumps (CC0) are at https://data.discogs.com, but that site refuses downloads from GitHub's servers (403);
  do NOT disguise requests to get around that. For a big one-off batch, the owner can download the dump in a browser
  and run `loader/discogs_import.py` locally with DUMP_URL pointing at the file.
- YouTube: play through the official embed; site must link YouTube's Terms (done on /credits). Default API quota is 10,000 units/day.
- Data pipeline (all free): Discogs (records, genres, styles, YouTube links) -> MusicBrainz (links Discogs releases to
  recordings) -> AcousticBrainz dump (BPM + key, CC0, frozen since 2022; key accuracy varies by style; better coverage
  for well-known recordings) -> GetSongBPM (if key) -> Internet Archive (dialogue, later). Always record
  bpm_source/key_source; the site shows the source and says measurements are automatic.
- **Deezer: do NOT use.** Its API terms forbid building a separate database from its content (metadata included) and
  commercial use without a written agreement. Same for analysing its 30s previews.
- Remaining BPM/key gaps: user corrections (planned), analysing audio we're allowed to use (e.g. public-domain
  Internet Archive files), or a paid API later. Never analyse YouTube audio.
- GetSongBPM: API sign-up form was broken for us (button did nothing, retried Nov 27). Not needed; dropped from credits.
  Loader step stays dormant unless a `GETSONGBPM_KEY` secret is added (then restore the backlinks).
  Spotify's audio-features endpoint is closed to new apps. Tunebat has no API; don't scrape it.
  Later: user-submitted corrections, own analysis (Essentia is AGPL / commercial license).
- Supabase free tier is 500 MB: keep rows lean; watch size as the daily dig grows the catalogue.
- GitHub Actions free minutes on a private repo: 2,000/month. Daily dig budgets: discogs 24, internet_archive 6,
  retitle 5, musicbrainz 14, acousticbrainz 3, getsongbpm 5 (skipped instantly without a key) (min/day). The first AcousticBrainz run downloads ~2 GB and builds the lookup file
  (one-off, longer). Making the repo public would make Actions minutes free.
- YouTube Data API (future source): 10,000 quota units/day; a search costs 100 units.
- Secrets (Supabase keys, Discogs token, GetSongBPM key) go in Vercel environment variables and a local `.env.local`. Never commit them.

## Roadmap
1. [x] Site skeleton (this commit): prototype rebuilt as a real site, settings file, separate components.
2. [x] Database: schema applied; daily dig (Discogs API) running; site reads from Supabase.
3. [x] Real playback: records play in the on-page YouTube player (youtube-nocookie embed).
4. [ ] Accounts (pinned by owner, Nov 27): sign-up must require an email address (verified). Supabase sign-in,
   favorites synced across devices.
5. [~] BPM/key data: MusicBrainz + AcousticBrainz running; GetSongBPM ready if a key arrives; user corrections next.
6. [~] More sources: Internet Archive added (Nov 27). Next: our own BPM/key measuring for its audio (allowed, unlike
   YouTube), then Bandcamp etc.
7. [ ] Design pass: background art and graffiti styling.

## Working rules for Claude
- Work on a branch and open a pull request; the owner merges it, and Vercel deploys `main`.
- Keep curated options (sections, dialogue types, themes, sorts) in `src/config/site.ts`; data-driven options
  come from `filter_options()`. Never hard-code Discogs genre/style names in components.
- Run `npx tsx src/lib/test-query.ts` before pushing site changes.
