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
- `src/config/clearance.ts`: sample-clearance email templates (label/recording and publisher/composition) and the
  form fields the producer fills in. Edit wording there.
- `src/app/globals.css`: all styling; colours are CSS variables at the top.
- `src/app/credits/page.tsx`: data credits. **Must keep the GetSongBPM backlink** (their API terms require it);
  a second backlink sits in the homepage footer (`Digger.tsx`).
- `src/lib/test-filtering.ts`: quick logic checks. Run `npx tsx src/lib/test-filtering.ts`.
- `loader/`: data loading scripts (Python, run on GitHub Actions, not on Vercel).
  - `discogs_import.py`: streams the Discogs monthly releases dump, keeps releases with YouTube videos,
    one record per video, writes to Supabase. Sampled evenly across the catalogue; settings via env vars.
  - `regions.py`: Discogs country -> TabCrate region table.
- `.github/workflows/load-discogs.yml`: run by hand from GitHub -> Actions. Needs repo secrets
  `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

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
- Clearance: folded "Clearing this sample" panel: master vs publishing rights, links to find owners (Discogs credits,
  BMI, ASCAP), a short form (name, track, portion, usage, release), and pre-written emails that open in the user's
  email app (To: left blank, since we don't know owners' addresses) plus Copy buttons. Never imply a sample is cleared;
  say it's not legal advice. Name/contact/release plan are remembered in the browser.
- Unknown BPM/key shows "?" and is never invented.

## Data sources and rules
- Discogs: monthly data dumps are CC0, now hosted at https://data.discogs.com (`?prefix=data%2FYYYY%2F` lists a year,
  `?download=data%2FYYYY%2Fdiscogs_YYYYMMDD_releases.xml.gz` downloads; the old S3 bucket returns 403 since 2026).
  The API is rate-limited (~60/min unauthenticated). Use dumps for the catalogue.
- YouTube: play through the official embed; site must link YouTube's Terms (done on /credits). Default API quota is 10,000 units/day.
- Data pipeline (all free): Discogs (records, genres, styles, YouTube links) -> MusicBrainz (links Discogs releases to
  recordings) -> AcousticBrainz dump (BPM + key, CC0, frozen since 2022; key accuracy varies by style) -> Deezer public
  API (BPM-only gap filler; check terms) -> Internet Archive (dialogue, later). Always record bpm_source/key_source.
- GetSongBPM: API sign-up form was broken for us (button did nothing); optional extra if they reply. Backlinks stay.
  Spotify's audio-features endpoint is closed to new apps. Tunebat has no API; don't scrape it.
  Later: user-submitted corrections, own analysis (Essentia is AGPL / commercial license).
- Supabase free tier is 500 MB: load in batches (start ~40k records), keep rows lean.
- Secrets (Supabase keys, Discogs token, GetSongBPM key) go in Vercel environment variables and a local `.env.local`. Never commit them.

## Roadmap
1. [x] Site skeleton (this commit): prototype rebuilt as a real site, settings file, separate components.
2. [ ] Database: [x] schema applied; [x] Discogs loader written; [ ] first batch loaded; [ ] site reads from Supabase.
3. [ ] Real playback: records play in the on-page YouTube player.
4. [ ] Accounts: Supabase sign-in, favorites synced across devices.
5. [ ] BPM/key data: GetSongBPM lookups, then user submissions.
6. [ ] More sources: Internet Archive, Bandcamp, etc.
7. [ ] Design pass: background art and graffiti styling.

## Working rules for Claude
- Work on a branch and open a pull request; the owner merges it, and Vercel deploys `main`.
- Keep filter options in `src/config/site.ts`, not hard-coded in components.
- Run the logic checks before pushing.
