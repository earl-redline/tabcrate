# TabCrate: technical notes

Read this before changing the code (`CLAUDE.md` points here). Keep it up to date in the same pull request as each
code change. The working rules in `CLAUDE.md` always win over anything in this file.

## Stack
- Next.js (App Router) + TypeScript, deployed on Vercel from the `main` branch of GitHub `earl-redline/tabcrate`.
  Live site: https://www.tabcrate.site (domain bought Dec 18, 2026; `tabcrate.site` and `tabcrate.vercel.app` both
  308-redirect to it, keeping the path; see "Domain move" below).
  Vercel team `tabcrate`, project `tabcrate`.
- Supabase for the database and sign-in. Project ref `pwhpznwckqorezcsftuu` (us-west-2). Schema applied; mirror in
  `supabase/schema.sql` (keep it in sync). The site reads it server-side (Vercel env vars `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`, set on the Vercel project) through Supabase's REST API, no client library.
  Migrations so far: create_catalogue_and_favorites, grant_table_privileges, tighten_public_role_privileges,
  add_rights_holders, filter_options_function, add_enrichment_tracking, add_title_tracking, add_internet_archive_audio, add_cover_flag, add_measured_at, add_sample_links, add_profiles_and_marketing_opt_in, add_bpm_key_suggestions, add_play_history. New tables need explicit GRANTs (this project doesn't auto-grant) plus RLS policies.
- No other dependencies. Avoid adding libraries unless they do real work.

## Where things live
- `src/config/site.ts`: **settings**. Section names and order, dialogue types, Wildcard themes, sort options,
  queue/fetch sizes, style limit, banner text. Most change requests start here.
  Genres, styles, eras, regions and sources are NOT hard-coded: they come from the database via the
  `filter_options()` SQL function (with counts), so they always match Discogs' exact names.
- `src/lib/query.ts`: turns filters into a Supabase REST query (pure, tested). Groups stack (AND); options within
  a group widen (OR). Shuffle = random `dig_order` column from a random seed, wrapping around.
- `src/lib/db.ts`: server-only database access (records page, records by id, filter options, contact lookup).
  Bulk/list fetches strip rights-holder emails (`withoutHolderEmails`, tested by `src/lib/test-clearance-emails.ts`);
  only the single-record fetch (`fetchRecordById`) keeps them.
- `src/app/api/dig/route.ts` (next page of matches), `src/app/api/records/route.ts` (favorites by id),
  `src/app/api/records/[id]/clearance/route.ts` (one record's holder contacts, fetched by the home panel when
  expanded) and `src/app/api/history/route.ts` (History: list, add a play, clear).
- **Accounts** (Supabase Auth over its REST API, no client library):
  - `src/middleware.ts`: only personal paths need sign-in (`needsAccount` in `src/lib/session.ts`): /account, /admin,
    /api/favorites, /api/history, /api/account, /api/suggestions. Everything else (the crate, /r/[id], login pages)
    is public. Refreshes the session when the access token expires; protected API calls get 401.
  - Session = two httpOnly cookies, `tc_at` (access, ~1 h) and `tc_rt` (refresh, 30 days).
  - `src/lib/auth.ts`: Auth calls (`authCall`), cookies, `currentUser()`, and `userRest()` (database calls as the
    user, so row rules apply). The middleware only checks the token's expiry; real identity is checked by Supabase
    on every user database call.
  - `src/app/api/auth/[action]/route.ts`: signup / login / logout / resend / forgot / session / password.
  - Email links land on /auth/confirmed and /auth/reset (`LinkLanding.tsx` reads the tokens after "#").
  - `/api/favorites` (favorites saved to the account; browser favorites from before accounts are moved over once)
    and `/api/account` (email + updates-and-offers choice).
  - Pages: `src/app/{login,signup,forgot,account,privacy}`, forms in `src/components/auth/`.
  - `public.profiles`: one row per account, made by a trigger on sign-up. `marketing_opt_in` (+ `marketing_opt_in_at`)
    = the unticked-by-default "Email me TabCrate updates and offers" box; users can change it on /account.
    `is_admin` is set only in the database by the owner.
  - Sign-up emails need custom SMTP in Supabase (Brevo, sender tabcrate@gmail.com): Supabase's built-in sender only
    emails project team members. Supabase URL config (Auth → URL Configuration): Site URL https://www.tabcrate.site;
    redirect URLs `https://www.tabcrate.site/**`, `https://tabcrate.vercel.app/**` (kept during the move) and
    `https://*-tabcrate.vercel.app/**` (test builds). Email links use the address the visitor is on
    (`redirect_to` = request origin in `src/app/api/auth/[action]/route.ts`), so every host used must be allowed.
- `src/lib/music.ts`: key names, Camelot wheel, key colours, compatible keys.
- `src/lib/urlState.ts`: the dig state (section, order, shuffle seed, filters) as plain-named URL parameters, for
  shareable links. Pure; tested by `src/lib/test-url.ts` (`npx tsx src/lib/test-url.ts`).
- `src/lib/sources.ts`: plain names for where BPM/key values came from (shared by the digger and the record page).
- `src/lib/types.ts`: data shapes (`DigRecord`, `FilterState`...).
- `src/components/`: one piece of the page per file: `Digger` (state + wiring), `Header`, `FilterRail`,
  `NowPlaying`, `Turntable`, `Player`, `ClearancePanel`, `QueueList`, `LoginPrompt` (the closable first-visit
  log-in offer).
- `src/app/r/[id]/page.tsx`: public page for one record (what shared links open).
- Traffic counters (Dec 12): `src/lib/analytics.ts` (event rules, label cleaning, summary; pure and tested by
  `src/lib/test-analytics.ts`), `src/lib/track.ts` (the browser queue), `src/components/PageView.tsx` (one page view
  per page) and `src/app/api/track/route.ts` (the public counting endpoint). The numbers show on the admin Traffic tab.
- **Vercel data cache (Dec 21):** the Hobby plan allows 200,000 Runtime Cache Writes a month, and
  `fetch(..., { next: { revalidate } })` writes one entry per distinct URL. On Dec 21 the team hit 75%: per-record
  (`record_indexable`, added Dec 18), per-artist/label and per-page (/public-domain) calls were each cached, and
  crawlers on the new domain visit thousands of those pages. Rule: only calls with one shared URL may use `revalidate`
  (today just `filter_options`, hourly); everything per record/name/page uses `cache: "no-store"`. Enforced by
  `src/lib/test-cache-rule.ts` (runs in CI with the other src/lib tests).
- **Search** (`src/lib/seo.ts`, `src/app/robots.ts`, `src/app/sitemap.ts`): only the live production site
  (`VERCEL_ENV === "production"`) is indexed; preview builds and local dev are closed (`noindex` plus a
  disallow-all robots.txt). `robots.ts` allows the site and points to `/sitemap.xml`, and blocks account, admin,
  API and login paths. `sitemap.ts` lists the main pages, crates, artist/label pages and every record page that passes
  the index rule below, rebuilt hourly from `fetchIndexableRecordIds()` in `db.ts`. The public address is `SITE.url`
  in `site.ts`.
  - **Record index rule (Dec 18, Dig notes 9c):** a record page is indexed (and in the sitemap) only if it is music,
    plays on the page, has a known BPM or key, and gives a real lead: a Samples / Sampled by link, a clearance contact
    with an email or website, or a public-domain/CC licence (every Internet Archive record). One rule in the database,
    `record_is_indexable()` (`supabase/migrations/20261218_record_indexable.sql`, applied Dec 18), used by
    `indexable_record_ids()` for the sitemap and `record_indexable(id)` for the page's robots tag; tested by
    `tests/indexable.mjs`. Dec 18: 10,691 of 35,283 records qualify (8,622 Internet Archive music, 2,069 YouTube).
    Spoken word and "?" BPM/key pages stay readable (`noindex, follow`) and join by themselves when the nightly dig
    fills the gaps. A database error counts as "don't index".
  - Record pages (`/r/[id]`): title, description (year, genre, BPM, key), a canonical link, and `MusicRecording`
    structured data. Pages that fail the index rule are `noindex, follow`, so thin pages don't rank.
  - Home page: indexed only without filters. A dig with filters (`?genre=...`) is `noindex` with the canonical set
    to `/`, so shuffled and filtered URLs don't pile up as duplicates.
  - The sitemap is split with `generateSitemaps` in `sitemap.ts`: `/sitemap/0.xml`, `/sitemap/1.xml`... of 40,000
    records each (Google's limit is 50,000 per file). The first file also holds `/`, `/credits`, `/privacy` and `/terms`.
    `/sitemap.xml` (`src/app/sitemap.xml/route.ts`) is the index that lists them; it's the URL submitted to Google
    and Bing, so keep it. The count is rebuilt hourly from the database.
- `src/app/globals.css`: all styling; colours are CSS variables at the top.
- `src/app/credits/page.tsx`: data credits. List every data source we use. Keep GetSongBPM attribution public.
- `src/components/SiteFooter.tsx`: the footer on EVERY page, added once in `src/app/layout.tsx` ("N records and
  growing" · Data credits · Privacy · Terms · Report a problem). Pages don't add their own footer.
- `src/app/terms/page.tsx`: Terms in plain English. Rights holders ask for removal at TabCrateSupport@gmail.com
  (owner's decision Dec 12: a takedown HIDES a record; the hide switch itself isn't built yet). DRAFT for the owner to review (Dec 12), not legal advice; it
  covers clearing samples being the user's job, BPM/key as estimates ("?" when unknown), licence labels coming from
  the source (and differing by country), accounts, suggestions/reports, changes, and contact.
- Vercel Web Analytics: `<Analytics />` from `@vercel/analytics` in the root layout (anonymous page views, no
  cookies; switched on in the Vercel dashboard). No custom events.
- Site address: `SITE.url` in `src/config/site.ts` (https://www.tabcrate.site since Dec 18) feeds `metadataBase`,
  canonical links, og:url/og:image, JSON-LD, the sitemaps, robots.txt's Sitemap line and the link-card footer.
  Never hard-code the domain elsewhere. Exceptions on purpose: share links, auth email links and the YouTube player's
  `origin` use the visitor's own address; loader User-Agents name the site in `loader/*.py`.
- **Domain move (Dec 18):** done in this order: (1) `SITE.url` change deployed (#69), (2) Supabase Auth URLs above
  + a password-reset email test on www.tabcrate.site, (3) `tabcrate.vercel.app` 308-redirects to
  https://www.tabcrate.site in Vercel → Settings → Domains. Still to do: a sign-up email test, Search Console / Bing
  site move. Preview builds (`*-tabcrate.vercel.app`) are not redirected. Keep the old vercel.app entry in Supabase's
  redirect list until old emails have expired.
- Home page: one `<h1>` (`SITE.headline`, in the header where the tagline sits; hidden on screen but kept for
  screen readers on phones) and the tab title "TabCrate Dig: dig for samples by …" (`generateMetadata` in
  `src/app/page.tsx`).
- **Artist and label pages** (`/artists/[slug]`, `/labels/[slug]`, body in `src/components/NamePage.tsx`): every record by
  that artist (or speaker) / on that label, oldest first (first 120), years, top styles, linked labels/artists, and
  "Dig all" (chips.artist / chips.label with every spelling of the name). Slugs and placeholders in `src/lib/names.ts`
  (`nameSlug` keeps non-Latin letters; "P/N" -> `p-n`); a slug is looked up with a loose `ilike` pattern, then matched
  exactly (`namesForSlug` in `db.ts`). Indexed only with 5+ records (artists) / 3+ (labels) and not a placeholder
  ("Various", "Unknown artist", "Not On Label…"); those are in the sitemap (`fetchNameCounts`). Record pages and the dig
  page's deck (`NowPlaying`, opens in a new tab so the dig keeps playing) link the artist name and label pill. Tests: `src/lib/test-names.ts`.
- **Crate pages** (PR #61): `/crates` + `/crates/[slug]`, defined in `src/config/crates.ts`: 24 keys (Camelot order,
  exact key; "with keys that mix" link), BPM bands 60–180 (10 wide, exact range; "with half and double time" link) and
  27 CURATED style + decade crates (edit `STYLE_CRATES`). Each page = intro by kind, count, a stable taste of 30 records
  (`fetchDig` with a fixed seed per slug), "Dig this crate" (`digStateToQuery` with the crate's filters), related
  crates, clearance note. Indexed only with `MIN_INDEXED` (12)+ records. Record pages list "In these crates"
  (`cratesForRecord`). `/guides/clear-a-sample` and `/faq` (owner to review; not legal advice). Footer: Crates ·
  Clearing guide · FAQ. All in the sitemap. Tests: `src/lib/test-crates.ts`.
- **`/public-domain`** (`src/app/public-domain/page.tsx`, marketing PR 3): records whose source licence is Public
  Domain Mark or CC0 (`fetchPublicDomain` in `db.ts`), newest added first, 50 a page, server-rendered with link filters
  (Music/Dialogue/Both, licence, decade, "dated 1926 or earlier"); rows show the licence label as the source states it.
  Intro: Jan 1, 2027 = US recordings from 1926 enter the US public domain (MMA 100-year term, 1923–1946), composition
  vs recording, per country, uploader labels/years can be wrong (check DAHR), not legal advice. In the sitemap.
  Licence names: `src/lib/licenses.ts` (shared with the clearance panel). `og:site_name` = "TabCrate Dig".
- **Link preview cards** (og:image, 1200×630): `src/app/r/[id]/opengraph-image.tsx` (record card: vinyl label in the
  key's colour, title, artist, year, BPM, key, "?" when unknown; dialogue shows "Dialogue") and
  `src/app/opengraph-image.tsx` (default card with the logo, for every other page). Designs in `src/og/card.tsx`, our own
  design and the record's text only: NEVER cover art or YouTube thumbnails. Fonts and logo are bundled in `src/og/`
  (Permanent Marker Apache 2.0, Archivo SIL OFL, licences alongside; `next.config.mjs` ships them with the server).
  Record cards are cached by the CDN for a week (`Cache-Control` on the response), so they can lag BPM/key edits.
  `twitter:card = summary_large_image` in the root layout. The card footer shows the host from `SITE.url`.
- Icons: `src/app/icon.png` (512, tight crop of the TabCrate crate logo), `apple-icon.png` (180) and `favicon.ico`
  (16/32/48), all from the project's `tabcrate-avatar-1024.png`.
- `src/lib/test-query.ts`: query-builder checks. Run `npx tsx src/lib/test-query.ts`.
- **Automatic checks** (`.github/workflows/checks.yml`, Dec 12): on every pull request and on `main`, GitHub runs the
  type check, every `src/lib/test-*.ts` (query, shareable links, traffic counters...), the SQL checks in `tests/*.mjs` (PGlite)
  and the loader's Python tests (`loader/test_*.py`). No secrets needed. New `src/lib/test-*.ts`, `tests/*.mjs` and `loader/test_*.py` files
  run automatically (`npm test` runs the TypeScript ones locally). A red ✗ on a PR = don't merge.
- `loader/`: data loading (Python, standard library only, runs on GitHub Actions, not on Vercel).
  - `daily.py`: **the daily dig**. Runs every source in `SOURCES` with its own time budget. New source = new file
    with `run(db, budget_minutes, dry_run) -> int` + one line in `SOURCES`.
  - `discogs_api.py`: Discogs source via the official API (token, 60 req/min, paced at ~55). Random style+year
    searches of **masters** (one per album, original year), skips masters already stored, reads the master
    (videos, genres, styles, year) then its main release (label, country, credits). 2 requests per album.
    One record per YouTube video. Style lists (exact Discogs names, e.g. "Bossanova") live at the top of the file.
  - `musicbrainz.py`: links records to MusicBrainz recordings: Discogs release URL lookup -> Discogs master URL
    lookup (release group; linked far more often) -> artist+title search (score >= 80 plus our own title/artist
    check). **Newest records first** (`order=id.desc`), backlog after. ~1 req/s, identifying User-Agent, 20 s timeout.
    Server trouble (dropped connections, 429/5xx) is retried with backoff; a record whose lookup failed that way is
    NOT marked checked (postponed to the next run), and after 5 troubled records in a row it pauses a minute.
    Marks `mb_checked_at`. Healthy speed: ~7 records/min (~1,200 per 165-min run; Dec 1: 1,109 checked, 60% matched).
    Nov 30 MusicBrainz outage: only 118 checked (502s, resets, 60 s hangs); that's what the retry rules fix.
  - `acousticbrainz.py`: BPM + key from AcousticBrainz's compact feature dumps (rhythm ~1 GB, tonal ~0.8 GB,
    20220623, CC0). Builds `loader/.cache/acousticbrainz.sqlite` once (median BPM, most common key per recording),
    kept between runs by the actions/cache step (built Nov 27: 7,564,214 recordings, 11 min; cache key
    `acousticbrainz-index-20220623-v1`). The step's time budget starts after any build. Marks `ab_checked_at`;
    sets bpm/key with `*_source='acousticbrainz'`.
  - `getsongbpm.py`: optional missing BPM pilot, disabled for scheduled runs.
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
    then each item's file list (1 request/item, ~1 req/s, identifying User-Agent, backs off on 429). Balance (Dec 3):
    LibriVox 1 chapter per book, max 25 books/run; other collections up to 4 tracks/item; max 600 records/run.
    **Audiobooks (owner, Dec 12; PR #56):** any LibriVox item from ANY collection (most came via opensource_audio,
    ~340/night) or anything classified Audiobook is paused until 2026-12-26 (UTC), then capped at 170 a night, 1 chapter
    each (`AUDIOBOOKS_PAUSED_UNTIL`, `AUDIOBOOKS_PER_RUN`). Nothing already in the crate is removed. Keeps ONLY public
    domain (PD Mark, CC0) or plain CC BY: no NC/ND/SA. License re-checked per item. Up to 4 MP3s per item, one record
    per file (`archive_id` = item/file). Genres mapped from subjects to Discogs names (`GENRE_WORDS`); styles only if a
    subject exactly matches a Discogs style already in the crate. Wildcard searches with "/" break archive.org's
    search, so licenses are listed in full. **Keeps everything** (rule: producers may use uncleared samples for fun;
    the clearance panel tells them what needs clearing). Covers (track title "(… cover)" / "cover version", album
    "covers", subject "covers") are marked `is_cover` and shown with a **Cover** label. Generic reading titles get the
    book name: "Chapter 3: The Four Just Men". Not sent to MusicBrainz (almost never there; measure later).
  - `measure.py`: **our own BPM/key measuring**, Internet Archive music only (never YouTube). ffmpeg decodes up to
    60 s at 0:30 (from the beginning for short tracks). If a field is still missing after a full excerpt,
    try 1:30. Use beat autocorrelation and Krumhansl-Kessler profiles. Keep uncertain fields unknown.
    Only fill gaps, with conditional writes to protect corrections and source tags set to `tabcrate`.
    `measured_at` records attempts including decode failures. Interleave up to 30 incomplete records last
    attempted over a week ago (oldest first) with new music per run. Dry runs preview up to 30 of each.
    Run `python -m unittest discover -s loader` for offline checks.
    The workflow installs numpy for this step (the
    only non-standard-library dependency in the loader). Synthetic tests: tempo within 0.5 BPM, keys correct.
  - `samples.py`: "Samples / Sampled by" for MusicBrainz-matched records: one recording lookup each
    (`inc=recording-rels+artist-credits`, ~1 req/s), keeps "samples material" recording links (forward = this samples
    that; backward = sampled by). Stores `samples` / `sampled_by` jsonb lists ([{mbid,title,artist}], max 25 each, null
    when none), marks `samples_checked_at`. Network failures are retried another night.
  - `regions.py`: Discogs country -> TabCrate region table.
  - `discogs_import.py`: alternative bulk loader for a locally downloaded Discogs dump file (manual use only).
- `.github/workflows/daily-dig.yml`: runs daily at 11:17 UTC and on demand. Secrets: `SUPABASE_URL`,
  `SUPABASE_SECRET_KEY`, `DISCOGS_TOKEN`.

## Decisions so far
- Look: very dark navy page, panels and dark wells (`--navy: #0d1117`, owner's pick Dec 11; the header keeps its grey `--deep`), retro vinyl, streetwear/graffiti/skate-shop feel. Fonts: Permanent Marker + Archivo.
  **Mobile (Dec 12):** under 900 px the filter rail is a full-screen drawer (its own scroll, sticky top bar with the section switch and Done, Esc closes it) opened by the Filters button, and the header stays sticky so that button is always in reach. Under 560 px the header drops the tagline and banner, chips and buttons are thumb-sized (44 px minimum), the deck's record shrinks and its buttons go two per row, and the queue toolbar splits into tabs + Share/Order rows. `.wrap` uses `100dvh`. Desktop (over 900 px) is unchanged.
  Design pass (Dec 3): faint grain on the page, a gold sticker on "Nothing spinning yet" (empty deck only; the
  "Now spinning" label stays plain), screen-printed buttons (flat colour + hard offset shadow). The block is at the
  end of globals.css ("Design pass"). Its painted-wall header (concrete texture, orange overspray, paint drips,
  bigger rotated logo) was removed on Dec 11: the header uses the plain `.site-header` / `.logo` / `.tag` /
  `.banner` styles at the top of globals.css.
  Keep the spinning record: it reacts to the record (glow = key colour on the Camelot
  wheel, pulse and spin = BPM; voice records glow white and breathe slowly).
- Filter rail sections, in order: **Music | Wildcard | Dialogue**.
  - Music: genre, style (narrows to chosen genres), major/minor, key (+ compatible keys), BPM (+ half/double time), hide unknown.
  - Wildcard: themes that cut across music and dialogue (Political, Protest, Religious, Space, Holiday, Field Recording), plus a Music/Dialogue toggle.
  - Dialogue: Discogs "Non-Music" styles (Spoken Word, Comedy, Dialogue, Speech, Interview, Radioplay, Poetry, Monolog, Education, Audiobook).
  - Shared: era, region, "pulled from" source.
  - **Exclude (Splice-style)**: each genre/style/dialogue type/theme/era/region/source bubble has a "−" on its
    right. Click the bubble to include it (turns **blue**); click the "−" to leave it out (bubble turns **red**, struck
    through; colours are `--include` / `--exclude` in globals.css; click
    either again to bring it back). No separate Include/Exclude switch. Exclusions always win over includes. Unknown year/region records are
    kept. Stored in `FilterState.exclude`; the query uses `not.ov` / `not.in`.
- No search box: one was added and then removed on Nov 27. Digging is by filters only.
- **Samples (WhoSampled-style)**: each music record links to a WhoSampled search ("look it up on WhoSampled").
  WhoSampled has no public API and is owned by Spotify (since Nov 2025): link only, never copy its data.
  Under it, "Samples" / "Sampled by" lists (from `samples.py`, MusicBrainz CC0 data): each song links to a
  WhoSampled search for it (link only), with a small "MB" link to its MusicBrainz page, and a note that the lists
  may be incomplete. Shown only when there's something to list.
  No timestamps (MusicBrainz doesn't record them).
- Every record shows where it was pulled from (long term: many sources beyond YouTube).
- Internet Archive records play in a plain audio player (no video), have "Open on Internet Archive" instead of
  "Listen on YouTube", and their "Clearing this sample" panel shows the license (PD/CC0: free to sample; CC BY:
  credit the artist), the license link and item page, plus: the license only covers what the uploader owns
  (covers/old recordings still need clearing), labels can be wrong, not legal advice. Covers say the song still
  needs clearing (never "free to sample"); non-LibriVox records dated 1926–1972 warn that the public-domain label
  may be wrong (most US recordings from then are still protected).
- Never delete records for being hard to clear or missing data: keep them, label them, and leave unknown values unknown.
- "Up next" shows only the next 32 matches (QUEUE_SIZE), fetched 48 at a time and topped up as you dig.
  Order options: Shuffle, BPM, Newest, Oldest, Artist.
- **Back** button: returns to the previous record, one step only (disabled until the next dig).
- YouTube player has three sizes: **half** (default; half the deck width, never under 200 px tall, the minimum
  YouTube allows), **full** (full width) and **closed** (silent). No tiny/corner player.
  `PLAYER_DEFAULT_MODE` in site.ts; choice remembered per browser. YouTube's rules don't allow audio with a hidden
  player or extracting audio, so never do that. Audio-only sources
  (Internet Archive files, Bandcamp's audio player)
  should play without any video.
- **Keyboard shortcuts** (Dec 12, `Digger.tsx`): Space digs, B back, F favorite, S jumps to (and opens) the filters,
  ? toggles a small list, Esc closes it. Ignored while typing in a box or with Ctrl/Cmd/Alt held; Space on a focused
  button presses that button. Listed on the empty deck.
- **Instant play** (owner's request, Dec 12): Dig starts the sound by itself on desktop and mobile. `Player.tsx`
  keeps ONE YouTube player (official IFrame Player API, youtube-nocookie host, `playsinline`) and ONE audio element
  for the whole visit, and `startPlayback(record)` is called INSIDE the Dig / Back / queue / History click or space-bar
  press (`playNext`, `back`, `playFromHistory` in `Digger.tsx`), before state updates. Browsers only allow sound from
  a user action, on a player that already exists. Known limit: iPhone/iPad need one tap on the first YouTube video of
  a visit; after that each dig plays by itself. Internet Archive audio starts straight away everywhere. The YouTube
  player is stopped (never left playing hidden) when an audio-only record plays or the player is closed.
- "⚑ Report a problem" link under each record (email with the record's id, YouTube and Discogs links filled in)
  and in the footer; address = `SITE.reportEmail` (tabcrate@gmail.com), helper in `src/lib/report.ts`.
- **The site is public** (owner's decision, Dec 12; it replaces "an account is required" from Dec 3). Anyone can
  dig without an account; a log-in popup shows on the first visit and can be closed (remembered in the browser).
  Favorites, History, BPM/key suggestions, Account and Admin still need an account (`needsAccount` in
  `src/lib/session.ts`). Email must be confirmed before logging in. Sign-up has an unticked "Email me TabCrate
  updates and offers" box; consent is stored for future update emails (not sent yet; every such email must include
  an unsubscribe link). /privacy explains what's kept.
- **Shareable digs** (Dec 12): section, order, shuffle seed and filters live in the address bar as plain-named
  parameters (`?genre=House&not-era=1990&bpm-from=90&half-double=1`). Defaults are left out and junk values are
  dropped. "Share this dig" copies the link; opening it restores the same dig and order.
- **Record pages** (Dec 12): `/r/[id]` is a public page per record (player, BPM/key and sources, clearance,
  samples, "more like this" links into the digger). No account needed; "Copy link" on the deck copies it.
- **Search engines** (Dec 12, live from the search PR): the live site is indexed; preview builds are not. See
  "Where things live" → Search. Setup steps for Google Search Console and Bing Webmaster Tools (submit
  `/sitemap.xml`) are in the owner's private notes.
- Favorites button sits top right, next to Account (or Log in when signed out). Favorites are saved to the account.
- Clearance: folded "Clearing this sample" panel that lists **who to contact**, with **✉ Email** buttons that open
  an email already addressed to that company (plus "Email all" per side), subject "Sample clearance: <title> – <artist>
  (<year>)" and the record's details at the bottom; the producer writes the message (no form, no
  pre-written request letter). Helper: `clearanceLink` in `src/lib/report.ts`. Recording side = label + ℗ owner/licensees; song side =
  publishers + songwriters, all from Discogs release credits. Contact = emails/websites/parent company from the
  company's Discogs page, keeping only the company's own site (a name word in the web address), its social pages,
  or an official registry (`is_contact_site` in loader/common.py); reference/history pages are dropped. Songwriters
  come from the matching track's credits when available. Anything not found shows "Not available". Never guess an address. Never imply a sample
  is cleared; say it's not legal advice. Holder **emails are not in bulk payloads** (`/api/dig`, `/api/records`, list
  pages; anti-bulk-scrape, not secrecy): the home panel (`ClearancePanel` with `lazyEmails`, in `NowPlaying`) fetches
  one record's contacts from `/api/records/[id]/clearance` only when first expanded, while `/r/[id]` keeps its
  server-rendered mailto links from `fetchRecordById`.
- Unknown BPM/key shows "?" and is never invented.
- **Suggest a BPM/key correction** (`SuggestFix.tsx`, under the BPM/key boxes, music only): signed-in users send a BPM
  and/or key (+ optional note) to `public.bpm_key_suggestions` (status pending; one pending per user per record).
  Nothing changes until the owner approves on **/admin** (`AdminReview.tsx`, only for `profiles.is_admin`, linked from
  /account). Approving runs a database trigger that copies the values onto the record with source `user`, shown as
  "suggested by TabCrate users, checked by us". `public.is_admin()` backs the row rules. API: `/api/suggestions`.
- **History** (`/api/history`, `public.play_history`): saved when a record starts playing (`Player.tsx` onStart:
  the audio "play" event, or the "playing" state from YouTube's official IFrame Player API, loaded from
  youtube.com/iframe_api and attached to our visible embed with `enablejsapi=1`; nothing about the audio is read). Database triggers merge a repeat play into one entry and keep the newest 500 per user. History tab in
  `QueueList`; clicking an entry replays it without touching filters or queue; "Clear history" asks first. Users can
  only send `record_id` (column grants + row rules). Mentioned on /privacy.
- **More like this** (`presetFor` in `src/lib/query.ts`, menu in `NowPlaying.tsx`): More from this artist / label,
  More like this (same styles or genre, year ±5, Camelot-compatible keys, BPM ±6% with half/double time); dialogue
  records get speaker / label only. Presets REPLACE the filters using `chips.artist`, `chips.label` and
  `yearMin`/`yearMax`, all shown in the rail so they can be tweaked or cleared, then dig the first match (Back returns
  to the previous record). Unknown values are skipped, never guessed. If nothing else matches, it offers the previous
  filters back.

## Data sources and rules
- Discogs: we use the official API with the project's token (60 req/min authenticated) on a daily schedule.
  Monthly dumps (CC0) are at https://data.discogs.com, but that site refuses downloads from GitHub's servers (403);
  do NOT disguise requests to get around that. For a big one-off batch, someone can download the dump in a browser
  and run `loader/discogs_import.py` locally with DUMP_URL pointing at the file.
- YouTube: play through the official embed; site must link YouTube's Terms (done on /credits). Default API quota is 10,000 units/day.
- Data pipeline (all free): Discogs (records, genres, styles, YouTube links) -> MusicBrainz (links Discogs releases to
  recordings) -> AcousticBrainz dump (BPM + key, CC0, frozen since 2022; key accuracy varies by style; better coverage
  for well-known recordings) -> GetSongBPM (if key) -> Internet Archive (dialogue, later). Always record
  bpm_source/key_source; the site shows the source and says measurements are automatic.
- **Deezer: do NOT use.** Its API terms forbid building a separate database from its content (metadata included) and
  commercial use without a written agreement. Same for analysing its 30s previews.
- Remaining BPM/key gaps: user corrections (planned), our own measuring (`measure.py`, Internet Archive files only),
  or a paid API later. Never analyse YouTube audio.
- GetSongBPM pilot: deploy /credits before requesting a key at https://getsongbpm.com/api.
  Use https://www.tabcrate.site/credits as the backlink. Store GETSONGBPM_KEY in GitHub Actions secrets.
  In Daily dig, select only `getsongbpm` and enable Dry run. The pilot checks up to 500 missing-BPM music
  records in stable random order with a 30 minute budget. Review aggregate candidate counts by source
  and errors in the job log. No records, check timestamps or dashboard summaries are saved during the pilot.
  Verify live response formats, version accuracy and usage permissions before enabling production.
  The scheduled workflow deliberately leaves GETSONGBPM_ENABLE_WRITES unset. Only an explicit value of 1
  in the loader environment permits non-dry writes. Saved results use the existing admin provider reports.
  Spotify's audio-features endpoint is closed to new apps. Tunebat has no API; don't scrape it.
  Later: user-submitted corrections, own analysis (Essentia is AGPL / commercial license).
- Supabase free tier is 500 MB: keep rows lean; watch size as the daily dig grows the catalogue.
- GitHub Actions: the repo is public, so Actions minutes are free. Daily dig budgets: discogs 15 (~400 new records,
  so MusicBrainz keeps up), internet_archive 10, retitle 10, musicbrainz 165, acousticbrainz 5, measure 40, samples 20, getsongbpm 5 (skipped instantly without a key) (min/day). The first AcousticBrainz run downloads ~2 GB and builds the lookup file
  (one-off, longer).
- YouTube Data API (future source): 10,000 quota units/day; a search costs 100 units.
- Keep loader secrets in GitHub Actions and site settings in Vercel. Never commit secrets.

## Roadmap
Kept in the owner's private project notes (see `CLAUDE.md`), not in this public repo.

## Admin music coverage

Apply `supabase/migrations/20261212_music_coverage.sql` once in the Supabase SQL editor before deploying.
It requires the existing `public.is_admin()` function. It adds a reporting table, read policy and aggregate
function without editing any records. No new credentials are needed. Admins can open Dashboard beside Favorites in the header or use Account → BPM/key coverage &
suggestions. The header checks /api/account on load and when the tab becomes visible again. Other accounts should redirect away from /admin and cannot call the function.

- `src/app/admin/page.tsx` loads `music_coverage()` using the signed-in account. Refresh takes a new snapshot.
  The review queue remains available if reporting fails. The browser receives aggregates only.
- The catalogue overview adds the music count from the report to an exact dialogue count requested in parallel.
  If the dialogue count fails, both dialogue and total show a dash. The site footer may lag by 10 minutes.
- BPM/key coverage counts exclude dialogue. Incomplete means missing at least one field. Neither means missing both.
  A track can appear in several genres or have different providers for BPM and key.
- `loader/reporting.py` posts a single summary per completed, enabled enrichment step outside dry runs.
  A failed summary is logged and skipped. No per-track history is stored. Existing values count immediately.
  Activity starts with the first reported run. The dashboard shows the last 14 UTC dates including today,
  grouped by completion date. Unreported or interrupted jobs leave gaps. No historical estimates.
- MusicBrainz matches are recording links. For other providers a match means at least one value was added.
  No result means an attempt produced neither a match nor a reported error. Errors include postponed MusicBrainz
  lookups, unreadable Archive audio and GetSongBPM request or parsing failures. Retries are repeat Archive
  measurements, not HTTP retries. Skipped conflicting Archive writes do not count.

## Admin tabs and traffic counters (Dec 12)

`/admin` has four tabs, each a web address, so only the open tab loads data: **Catalogue** (`?tab=catalogue`, the
coverage overview above), **Traffic** (`?tab=traffic`; `&env=preview` or `&env=development` shows test builds),
**Reviews** (`?tab=reviews`, visitor BPM/key suggestions) and **Research** (`?tab=research`: the candidates to approve,
with the engine settings in a collapsed section at the bottom). The page checks `profiles.is_admin` first.

Traffic counters are anonymous daily totals in `public.analytics_daily`. Apply `supabase/migrations/20261212_analytics.sql`
once in the Supabase SQL editor. Until then the Traffic tab asks for it, and nothing is counted (visitors notice nothing).

- Events, the same list in `EVENT_RULES` (`src/lib/analytics.ts`) and `analytics_allowed()` (the migration); keep them in step:
  `page_view` (page home/record, source site or "(direct)", utm_source, campaign), `play_started` (page home/record +
  source youtube/archive; page added Dec 17 by `supabase/migrations/20261217_play_page.sql`, apply after the first one),
  `dig_pressed`, `share_dig_copied`, `record_link_copied`, `favorite_toggled` (added/removed), `preset_used`
  (artist/label/like), `login_prompt_shown`, `login_prompt_dismissed`, `login_prompt_clicked` (login/signup).
- Stored: a day, the build (`env`), the event name, at most one label, and a count. No cookies, IP addresses, visitor
  ids, filter choices or search text. A source is a site name only ("google.com"); links from this site are not a source.
  Labels are lower-cased, spaces become "-", only a-z 0-9 . _ ( ) - are kept, 80 characters at most.
- Browser: events queue for up to 2 seconds and are sent together (at once when the page is hidden or closing).
  A browser sending Do Not Track sends nothing. Sending never affects the page.
- **Plays (Dec 17):** a play counts only when sound really starts: YouTube's IFrame API state PLAYING, or the audio
  element's `playing` event (not `play`, which fires even when loading then fails). Once per record per page view
  (`createPlayLog()` in analytics.ts; `PageView` calls `newPageView()` to start fresh). Page load, blocked autoplay and
  errors never count. Home: `Player.tsx` `onStart` -> `Digger.logPlay` -> `trackPlay("home", …)` (History uses the
  same signal). Record pages: `src/components/RecordPlayer.tsx` (same markup; the YouTube embed now has
  `enablejsapi=1` and the IFrame API attached to it; audio `onPlaying`) -> `trackPlay("record", …)`.
  Plays counted before Dec 17 have no page label (home only, old `play` rule): the Traffic tab shows them as
  "older plays" and the baseline should leave them out.
- **Don't count this browser (Dec 17):** owner/tester opt-out, a `tabcrate-nocount` flag in localStorage only
  (`NO_COUNT_KEY`). Switch on the admin Traffic tab, or open a home/record page with `?nocount=1` (`?nocount=0` undoes
  it). `track()` sends nothing while it's on. Nothing personal is stored. Set it on every browser/phone you test with.
- Server: `/api/track` always answers 204. It ignores requests from another site (Origin check) and bodies over 8 KB,
  checks each event and label again, and calls `record_events()` with the publishable key. `VERCEL_ENV` picks the build:
  "production" on the live site, "preview" on test builds, "development" locally, so test traffic never mixes with visitors.
- Database: `record_events()` is public, but it can only add to counts, and each event and label type holds at most 200
  different labels a day. `analytics_report(days, env)` is admin-only (it checks `is_admin()`) and reads up to 90 days; the
  Traffic tab shows 30. The table has RLS on and no grants.
- Traffic tab "Home page vs record pages" (Dec 17): page views, plays and plays per view for each page type, from the
  `page` label on `page_view` and `play_started` (`summarizeTraffic().byPage`).
- Two analytics systems now: Vercel Web Analytics (PR #54: page views in Vercel's dashboard, including country and region)
  and these counters (product events, on the Traffic tab). `/privacy` describes both.
- Charts (Dec 12): `src/app/admin/Chart.tsx` draws a plain SVG line chart (no library). The Catalogue tab's growth graph
  uses `catalogue_growth()` (`supabase/migrations/20261212_catalogue_growth.sql`, run once in the SQL editor): running
  record totals by the day each record was added (`records.created_at`, with `records_created_idx`), starting at 0 the day
  before the first record — full history, no snapshots needed. The Traffic tab charts page views and plays from
  `summarizeTraffic().chart` (the report's 30 days). Both degrade to a setup message until their migration is applied.
  Growth checks: `node tests/growth.mjs`.
- Tests: `npx tsx src/lib/test-analytics.ts` (rules, cleaning, summary) and `node tests/analytics.mjs` (the migration run
  on PGlite, a real PostgreSQL engine: anonymous limits, the label cap, environments, admin-only report). Install PGlite
  first as a temporary tool: `npm install --no-save @electric-sql/pglite@0.6.3`.
- Not counted yet: plays on record pages (their YouTube player isn't hooked up, and their audio isn't counted either).
  The owner's own visits are counted too.

## Music research (independent of Daily dig)

The worker in `loader/research.py` defaults to offline and uses only Python's standard library.
The new workflow is disabled until configured. No provider subscription or model is bundled.
The SQL starts paused. The trigger queues new missing music fields even while paused, without
making external calls. The first worker scan picks up existing gaps. The UI can be deployed
before migration and displays an installation message in that case.

### GetSongBPM via Tavily

Select GetSongBPM only in Music research on main for an approved read-only pilot.
This takes priority over both other options. It uses the discovery sample rules and free
budget, with one artist/title BPM query per eligible unique track. No direct site access,
GetSongBPM API key, key extraction, writes or automatic approvals. The matching rule
requires a song URL and full title (artist) label. One publisher produces uncertain
candidates only. Review the CC BY 4.0 tempo database attribution at https://getsongbpm.com/about
and /credits before any publication. The queue remains separately gated.

### Optional source discovery before approving publishers

Actions → Music research → Run workflow on main → select Only count result hosts. This manual
option overrides Pilot and runs independently of the paused queue and research switches.
Use only with approval to share artist and title, a free account with billing disabled and
the three repository secrets listed below. Each fresh dispatch can use up to 100 Basic
credits. Never repeat a partial run without reviewing the attempted count and budget.
The script checks Tavily usage first, reads up to 100 missing-BPM music rows in dig order,
skips ambiguous and duplicate queries, and counts each host once per completed search
across five results (www folded). Only host counts and totals appear in public logs.
No page visits, evidence extraction, cache writes or source approvals. Frequency measures
search visibility only. Check publisher terms and recording matches separately.

### Owner checklist

1. Review this branch. Merge the PR into main yourself when ready. Keep all activation switches off.
2. To install the queue, first try `supabase/migrations/20261213_research.sql` on a disposable database
   with the existing records table, auth roles, auth.uid() and public.is_admin(). Then, only when ready,
   run the entire file in Supabase SQL Editor as owner. Do not run schema.sql. Check /admin → Research.
   The schema change adds an enqueue trigger. It does not backfill BPM or key.
3. The workflow uses Tavily Basic. LangSearch remains disconnected from Actions pending permission
   for automated extraction. Before testing, approve sending public song metadata to Tavily and check
   https://help.tavily.com/articles/1612400809-storing-caching-retaining-output and publisher terms.
   Use a free Researcher account with payment and overages disabled, ideally dedicated to this worker.
4. In GitHub → Settings → Secrets and variables → Actions add TAVILY_API_KEY as a repository
   secret. Reuse existing SUPABASE_URL and SUPABASE_SECRET_KEY secrets. In Variables set
   RESEARCH_SOURCES to JSON mapping each permitted exact hostname to its independent publisher,
   e.g. {"catalog.example":"Publisher A","www.catalog.example":"Publisher A"} (placeholder only).
   Allow only hosts whose terms permit snippets, short-term cache and persistent evidence and display.
   Group mirrors under one publisher. Update /credits with required attribution before use.
   RESEARCH_ALIASES optionally maps canonical artist names to verified alternate spellings.
5. After verifying no paid overage, set RESEARCH_FREE_ONLY=true and TAVILY_PILOT=true.
   Leave TAVILY_QUEUE, RESEARCH_ENABLED and RESEARCH_SCHEDULE unset. The worker reads Tavily
   /usage at startup and stops at 900 reported monthly account credits or a lower plan/key cap,
   subtracting each Basic request locally before sending. Usage reporting delays and concurrent
   clients can affect this estimate. Keep paid billing off at Tavily and avoid overlapping local runs.
6. Actions → Music research → Run workflow on main with Pilot checked. Reads up to 100 missing-BPM
   music rows in dig order, checks missing keys too, and makes at most one Basic search per eligible
   track (100 per run). Repeated runs can sample the same tracks. No database writes. Logs show only
   totals. Disable TAVILY_PILOT after testing. For a private local audit use the same settings plus
   RESEARCH_ENABLED=true and RESEARCH_MAX_SEARCHES=100 and run
   `python loader/research.py --provider tavily --pilot --review-file ../audit.jsonl` once instead.
   Keep the file private. Review versions, tempo and key by ear. Compare BPM candidates (high plus
   uncertain divided by completed tracks) to ReccoBeats' 9.2% yield separately from verified accuracy.
7. Only after review and approval, set Tracks/day to 25 in /admin, resume and enable TAVILY_QUEUE
   and RESEARCH_ENABLED. Run manually with Pilot unchecked. The queue caps searches at 30 per UTC
   day, so alternate queries may reduce the number of tracks processed. Review entries require manual
   approval. RESEARCH_SCHEDULE=true adds daily runs at 05:37 UTC. To stop, disable TAVILY_PILOT and
   TAVILY_QUEUE and cancel running jobs. Dashboard pause stops queue claims and reservations only.

### Operation

- Each music row has at most one active task per missing field. One claim combines due fields.
  Ten-minute leases, one claim per record per UTC day, 100 tracks by default. Each ten claims target
  three new, six backlog, one retry, falling back to oldest due work. Expired leases recover automatically
  on the next eligible day. Failures stop the job. Default retry waits are 7, 14 and 28 days.
  After exhaustion, manual retry queues another attempt. Reject conflicts before retrying.
- Search uses up to four query variants and five results each. Only provider-returned excerpts on
  allowed hosts are processed. No direct page crawler, no robots bypass, no audio, no paid AI.
  The service-only query cache expires after 24 hours and is pruned on worker scans. A matching
  MusicBrainz recording with identical artist and title can reuse previously approved evidence.
- Strict artist/title segments and version checks deliberately miss some results. Explicit BPM,
  major/minor and Camelot notation only. High requires two publisher groups with matching values
  and different excerpts. Conflicting values are never directly approvable. Confidence is heuristic.
- Admin-only RPCs atomically recheck identity and empty fields. Undo requires unchanged provenance
  and value. Newer edits supersede approvals. Administrative decisions remain in research_candidates.
  Source counts measure candidate evidence, not independently verified quality.
- Offline checks: `python -m unittest discover -s loader`. To run the disposable SQL suite install
  @electric-sql/pglite@0.6.3 as a temporary dev tool and run `node tests/research.mjs` with Node 22+.
