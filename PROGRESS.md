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

1. Fresh critics, two rounds in a row at 9 or more.

   | 29 December       | Round 1                                 | Round 2                             |
   | ----------------- | --------------------------------------- | ----------------------------------- |
   | First ten seconds | 7.5 (world), 7 (companion)              | 8.5 (world), 8 (companion)          |
   | Originality       | 8                                       | 9                                   |
   | 3D and motion     | 7                                       | 7.5                                 |
   | Photography       | 7                                       | 8.5                                 |
   | Map               | 6.5 (world critic), 6 (tired traveller) | 8 (world critic), 7 (up close)      |
   | Useful when tired | 6 (tired traveller), 7 (beginner)       | 5 (tired traveller), 6.5 (beginner) |
   | Truth of the trip | 8                                       | 8.5                                 |
   | Reliability       | 5                                       | 9                                   |
   | Speed             | 9                                       | 9                                   |

   Round 2 "useful when tired" was 8 on the plan as written and 4 after a change. The planner now follows where he really is (`whereAt`, `nightAt` in `src/core/planner.ts`), and `tests/unit/anywhere.test.ts` breaks every journey in every way. **The world side of round 2 is answered:** every place has an event of its own, borders are one clean cut, up to three photographs a state, captions keep off him, credits and the light version are fixed, the map goes country, day, street. **Round 3 runs on a frozen copy with three new critics;** their scores go here.
2. Fix the weakest thing after each round, write the lesson down.
3. Final `START-HERE.md`.

Photos: 91 in `public/photos`, made by `node scripts/photos.mjs build -` from `raw-a.json` and `raw-b.json`. Originals are in `.cache` (not in git); `fetch` gets them again.

## Tell the traveller at the end

Real critic scores. What could not be verified. Why 27 and not 28. What was wrong with the route image they were given. That one research helper called a ticket site's internal address with a key nobody had given it; the reply was thrown away and nothing from it was used. That the site still needs one command to go live.
