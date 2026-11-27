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
- Supabase for the database and sign-in (not connected yet; draft schema in `supabase/schema.sql`).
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
- Clearance: folded "Clearing this sample" panel explaining master vs publishing rights. Never imply a sample is cleared.
- Unknown BPM/key shows "?" and is never invented.

## Data sources and rules
- Discogs: monthly data dumps are CC0; the API is rate-limited (~60/min unauthenticated). Use dumps for the catalogue.
- YouTube: play through the official embed; site must link YouTube's Terms (done on /credits). Default API quota is 10,000 units/day.
- BPM/key: GetSongBPM API (free; requires a backlink, see /credits). Spotify's audio-features endpoint is closed to new apps.
  Tunebat has no API; don't scrape it. Later options: user-submitted values, own analysis (Essentia is AGPL / commercial license).
- Secrets (Supabase keys, Discogs token, GetSongBPM key) go in Vercel environment variables and a local `.env.local`. Never commit them.

## Roadmap
1. [x] Site skeleton (this commit): prototype rebuilt as a real site, settings file, separate components.
2. [ ] Database: apply `supabase/schema.sql`, load a first batch of Discogs records that have YouTube videos.
3. [ ] Real playback: records play in the on-page YouTube player.
4. [ ] Accounts: Supabase sign-in, favorites synced across devices.
5. [ ] BPM/key data: GetSongBPM lookups, then user submissions.
6. [ ] More sources: Internet Archive, Bandcamp, etc.
7. [ ] Design pass: background art and graffiti styling.

## Working rules for Claude
- Work on a branch and open a pull request; the owner merges it, and Vercel deploys `main`.
- Keep filter options in `src/config/site.ts`, not hard-coded in components.
- Run the logic checks before pushing.
