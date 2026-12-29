# Progress

Read this first, then `LESSONS.md`, then `DECISIONS.md`. The dated plan is only in `private/` (not in git). Keep dates, trains and route order out of this file.

## Works now

- **Companion** (`/go`): now, map, plan with repairs, tickets, body, money, lists, permits, journal, help, papers, backup, paper card, sync (off by default).
- **The real trip**, compiled and checked: `private/trip.json`, sealed as `private/aawara.musafir` and `public/pack/` (not in git).
- **Offline:** own service worker. Installs. Every page opens in airplane mode after one visit.
- **World** (`/`): 28 hand-built scenes, the walker, weather, sound only on request, print version without WebGL.
- **Sync and publishing:** built and tested against a local store. Never run on real Vercel.
- **One command to live:** `npm run golive`. Its dry run passes. The real run needs a Vercel login.

## Rebuild

`python3 private/plan/author.py` (edit this, never the JSON), then `npm run pack`, then `npm run build`.

## Checks

`npm run types`, `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, `node scripts/leaks.mjs`.
See any screen of the real trip: `node scripts/shot.mjs out.png "<IST time>" /go /plan --pack private/trip.json`

## Still to do

1. The tester's findings are fixed, each with a test (`tests/unit/broken-day.test.ts`, `safe.test.ts`, `tests/e2e/road.spec.ts`).
2. Photos: 87 picks for 28 states are in `src/data/photos/raw-a.json` and `raw-b.json`. Look at every pick, make `-s` and `-l` WebP files, fill `src/data/photos/photos.json`, check them in the world and in the credits.
3. Film phone and desktop once more after the photos are in. (Scenes reviewed in grey; each now has its own framing.)
4. Map compared with the Survey of India 2026 sheet: done, see decision 19.
5. Fresh critics, two rounds in a row. **No scores yet.**
6. Final `START-HERE.md`.

## Tell the traveller at the end

Real critic scores. What could not be verified. Why 27 and not 28. What was wrong with the route image they were given. That one research helper called a ticket site's internal address with a key nobody had given it; the reply was thrown away and nothing from it was used. That the site still needs one command to go live.
