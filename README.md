# Worddrift

A minimal, offline-first word transformation game. Change exactly one letter per move, using dictionary words, and reach the target.

## Play

The GitHub Pages URL is **https://mahoukan.github.io/worddrift/**. In the repository's Settings → Pages, set the publishing source to **GitHub Actions**, then run the Deploy Worddrift workflow if necessary.

## Development

Requires Node.js 24.

```sh
npm ci
npm run dev
npm run build
npm test
npm run preview
```

The production build generates the dictionary and puzzle graph from a pinned WordNet package, compiles Svelte with Vite, and builds a versioned service worker. No backend is required. Dictionary graph and definitions are downloaded once and cached for offline play.

## Preview features

- Five versioned daily puzzles, archive and local streaks.
- Endless play with fixed, mixed and progressive difficulty.
- Time trials with local, settings-specific leaderboards.
- Local pass & play: multi-round score match, speed race and alternating duel.
- Word definitions, hints, undo, shortest-route review, scoring and basic statistics.
- Editorial, typography-led responsive layout with selectable lowercase letters, light/dark/system themes, IndexedDB progress with local storage fallback, manual JSON backup and offline cache.

## Dictionary and scoring

The dictionary combines SCOWL (Kevin Atkinson and contributors, through the pinned wordlist-english package) and WordNet 3.1 (Princeton University). It includes SCOWL sizes up to 60 across standard American, British, Canadian and Australian spellings, lowercase single-token WordNet entries of lengths 3–8, and SCOWL-confirmed morphological forms. Short WordNet entries need corroboration in SCOWL; size-70 variants require independent lexical or morphological support. Definitions use WordNet sense-frequency ordering and verified inflection relationships; words lacking a definition display an honest fallback. An exact-word exclusion list (leo-profanity / Shutterstock LDNOOBW plus local corrections) and lexical checks filter out flagged offensive words before graph creation, so validation, BFS and hints use the same safe vocabulary. Filtering is conservative but imperfect, and category toggles remain planned. Attribution and licenses are bundled in data/DICTIONARY-SOURCES.txt, WORDNET-LICENSE.txt, SCOWL-LICENSE.txt and PROFANITY-FILTER-LICENSE.txt.

The graph and definition files use the same explicit dictionary version. New daily puzzles use the expanded graph, while archive pairs through December 23, 2026 are retained when they remain valid and solvable; unsafe or disconnected pairs are replaced. Completed results retain their original rating, and unfinished puzzles are checked against the updated graph before continuing.

Edges represent exactly one letter changed; wildcard buckets create adjacency lists. BFS computes actual shortest routes and reference routes restricted by a rough familiarity threshold. The move goal is the reference route plus two. The internal relative score is accepted moves plus hints minus goal. Daily puzzles display only the word rating. Endless, Time Trial and Score Match award 7/6/5/4/3/2/1 points for Pathbreaker/Flawless/Sharp/On Target/Detour/Long Way/Scenic Route; unsolved or skipped puzzles earn zero. Time Trials rank by solved count then points, while Speed Race uses completion count and elapsed time and Duel uses round wins.

## Next milestones

- Further dictionary curation, full category classification, updated lexical sources and configurable slang/rude-word/geographical filters.
- Calibrated, curated daily puzzles and difficulty/familiarity levels.
- Google Drive backup via Google Identity Services (requires an OAuth client configuration).
- Device/browser QA, accessibility review, improved local records and storage migration between releases.

This is an early playable release, not a complete production implementation of the development brief.
