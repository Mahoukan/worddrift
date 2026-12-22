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

The production build generates the dictionary and puzzle graph from a pinned WordNet package, compiles Svelte with Vite, and builds a versioned service worker. No backend is required. The initial dictionary download is approximately 5.5 MB uncompressed.

## Preview features

- Five versioned daily puzzles, archive and local streaks.
- Endless play with fixed, mixed and progressive difficulty.
- Time trials with local, settings-specific leaderboards.
- Local pass & play: multi-round score match, speed race and alternating duel.
- Word definitions, hints, undo, shortest-route review, scoring and basic statistics.
- Editorial, typography-led responsive layout with selectable lowercase letters, light/dark/system themes, IndexedDB progress with local storage fallback, manual JSON backup and offline cache.

## Dictionary and scoring

WordNet 3.1 (Princeton University) is the starting dictionary. Its license is copied into the generated build at `data/WORDNET-LICENSE.txt`. The preview uses lower-case single-token lemmas of lengths 3–8 and a tiny original supplement. The build excludes explicit offensive, abbreviation and proper-instance entries where detected, but it does not guarantee that all undesirable categories or misspellings are removed. It does not include complete inflections, reliably classified slang, trademarks, geographical names, and word types. WordNet sense tag counts are a provisional familiarity proxy, not a calibrated frequency scale. The puzzle catalog is generated deterministically; daily assignments cover 2026–2030.

Edges represent exactly one letter changed; wildcard buckets create adjacency lists. BFS computes actual shortest routes and reference routes restricted by a rough familiarity threshold. The move goal is the reference route plus two. The internal relative score is accepted moves plus hints minus goal. Daily puzzles display only the word rating. Endless, Time Trial and Score Match award 7/6/5/4/3/2/1 points for Pathbreaker/Flawless/Sharp/On Target/Detour/Long Way/Scenic Route; unsolved or skipped puzzles earn zero. Time Trials rank by solved count then points, while Speed Race uses completion count and elapsed time and Duel uses round wins.

## Next milestones

- Broader licensed word list with morphology, robust category classification and configurable slang/rude-word/geographical filters.
- Calibrated, curated daily puzzles and difficulty/familiarity levels.
- Google Drive backup via Google Identity Services (requires an OAuth client configuration).
- Device/browser QA, accessibility review, improved local records and storage migration between releases.

This is an early playable release, not a complete production implementation of the development brief.
