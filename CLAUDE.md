# TabCrate: instructions for Claude

TabCrate is a sample-digging website for music producers. **Read `docs/NOTES.md` first**: it has the technical
notes (stack, where things live, decisions, data sources). Keep it up to date in the same pull request as each
code change. Product notes and the roadmap are kept privately (the owner's Claude project "TabCrate", doc
"TabCrate Dig — Private project notes"); keep personal or business details out of this public repo.

Explain changes in plain words and keep things simple.

## Working rules for Claude (only the owner changes these)
- Work on a branch and open a pull request; the owner merges it, and Vercel deploys `main`.
- Only one open PR should change a given file, and never stack PRs on each other.
- This repo is public: never commit secrets (keys, tokens, passwords); keep personal/business notes in the private doc.
- Check each content source's terms before adding it, and credit data providers on /credits.
- Clearing samples is the producer's responsibility: never imply a sample is cleared; say "not legal advice".
- Never delete records for being hard to clear or missing data: label them and leave unknowns as "?".
- Play YouTube only through the official visible embed: never extract, hide or analyse YouTube audio.
- Keep curated options in `src/config/site.ts`; data-driven options come from `filter_options()`. Never hard-code
  Discogs genre/style names in components.
- Run `npx tsx src/lib/test-query.ts` before pushing site changes.
- If `docs/NOTES.md` ever disagrees with these rules, these rules win.
