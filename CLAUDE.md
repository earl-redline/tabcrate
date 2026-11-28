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
  `supabase/schema.sql` (keep it in sync). The site does not read from it yet.
  Migrations so far: create_catalogue_and_favorites, grant_table_privileges, tighten_public_role_privileges,
  add_rights_holders. New tables need explicit GRANTs (this project doesn't auto-grant) plus RLS policies.
- No other dependencies. Avoid adding libraries unless they do real work.

## Where things live
- `src/config/site.ts`: **settings**. Section names and order, genres/styles, dialogue types, Wildcard themes,
  sources, sort options, queue size, banner text. Most change requests start here.
- `src/lib/filtering.ts`: filter matching, ordering, the Up next queue. Different filter groups stack (AND);
  options within a group widen (OR).
- `src/lib/music.ts`: key names, Camelot wheel, key colours, compatible keys.
- `src/lib/types.ts`: data shapes (`DigRecord`, `FilterState`...).
- `src/data/demo-records.ts`: demo records. BPM/key are placeholders. To be replaced by Supabase.
- `src/components/`: one piece of the page per file: `Digger` (state + wiring), `Header`, `FilterRail`,
  `NowPlaying`, `Turntable`, `Player`, `ClearancePanel`, `QueueList`.
- `src/app/globals.css`: all styling; colours are CSS variables at the top.
- `src/app/credits/page.tsx`: data credits. **Must keep the GetSongBPM backlink** (their API terms require it);
  a second backlink sits in the homepage footer (`Digger.tsx`).
- `src/lib/test-filtering.ts`: quick logic checks. Run `npx tsx src/lib/test-filtering.ts`.
- `loader/`: data loading (Python, standard library only, runs on GitHub Actions, not on Vercel).
  - `daily.py`: **the daily dig**. Runs every source in `SOURCES` with its own time budget. New source = new file
    with `run(db, budget_minutes, dry_run) -> int` + one line in `SOURCES`.
  - `discogs_api.py`: Discogs source via the official API (token, 60 req/min, paced at ~55). Random style+year
    searches, skips releases already stored, one record per YouTube video. Style lists live at the top of the file.
  - `common.py`: shared helpers (YouTube ids, name cleaning, kind/themes, rights holders from release credits,
    contact details from label pages, minimal Supabase REST client).
  - Discogs contact lookups: up to CONTACT_LOOKUPS (default 400) label/company pages per run, cached in
    `rights_contacts` so each company is fetched once.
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
- Every record shows where it was pulled from (long term: many sources beyond YouTube).
- "Up next" shows only the next 32 matches (QUEUE_SIZE). Order options: Shuffle, BPM, Newest, Oldest, Artist.
- Favorites button sits top right. Favorites are in the browser (localStorage) until sign-in exists.
- Clearance: folded "Clearing this sample" panel that only lists **who to contact** (owner's decision: no
  pre-written emails or forms; producers write their own). Recording side = label + ℗ owner/licensees; song side =
  publishers + songwriters, all from Discogs release credits. Contact = emails/websites/parent company from the
  company's Discogs page; anything not found shows "Not available". Never guess an address. Never imply a sample
  is cleared; say it's not legal advice.
- Unknown BPM/key shows "?" and is never invented.

## Data sources and rules
- Discogs: we use the official API with the owner's token (60 req/min authenticated) on a daily schedule.
  Monthly dumps (CC0) are at https://data.discogs.com, but that site refuses downloads from GitHub's servers (403);
  do NOT disguise requests to get around that. For a big one-off batch, the owner can download the dump in a browser
  and run `loader/discogs_import.py` locally with DUMP_URL pointing at the file.
- YouTube: play through the official embed; site must link YouTube's Terms (done on /credits). Default API quota is 10,000 units/day.
- Data pipeline (all free): Discogs (records, genres, styles, YouTube links) -> MusicBrainz (links Discogs releases to
  recordings) -> AcousticBrainz dump (BPM + key, CC0, frozen since 2022; key accuracy varies by style) -> Deezer public
  API (BPM-only gap filler; check terms) -> Internet Archive (dialogue, later). Always record bpm_source/key_source.
- GetSongBPM: API sign-up form was broken for us (button did nothing); optional extra if they reply. Backlinks stay.
  Spotify's audio-features endpoint is closed to new apps. Tunebat has no API; don't scrape it.
  Later: user-submitted corrections, own analysis (Essentia is AGPL / commercial license).
- Supabase free tier is 500 MB: keep rows lean; watch size as the daily dig grows the catalogue.
- GitHub Actions free minutes on a private repo: 2,000/month. Daily dig budget ~40 min/day fits; adding sources
  means sharing that budget (or making the repo public, which makes Actions minutes free).
- YouTube Data API (future source): 10,000 quota units/day; a search costs 100 units.
- Secrets (Supabase keys, Discogs token, GetSongBPM key) go in Vercel environment variables and a local `.env.local`. Never commit them.

## Roadmap
1. [x] Site skeleton (this commit): prototype rebuilt as a real site, settings file, separate components.
2. [ ] Database: [x] schema applied; [x] daily dig (Discogs API) written; [ ] first records loaded; [ ] site reads from Supabase.
3. [ ] Real playback: records play in the on-page YouTube player.
4. [ ] Accounts: Supabase sign-in, favorites synced across devices.
5. [ ] BPM/key data: GetSongBPM lookups, then user submissions.
6. [ ] More sources: Internet Archive, Bandcamp, etc.
7. [ ] Design pass: background art and graffiti styling.

## Working rules for Claude
- Work on a branch and open a pull request; the owner merges it, and Vercel deploys `main`.
- Keep filter options in `src/config/site.ts`, not hard-coded in components.
- Run the logic checks before pushing.
