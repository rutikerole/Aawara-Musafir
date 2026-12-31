# Aawara-Musafir

**Aawara Traveller**: one walker, 28 states, 28 matches.

- `/` is a walk through India in 3D, printed like a matchbox label. Every state has its own land, light and script. A lighter version runs without WebGL.
- `/go` is a trip companion that works offline: what now, where to sleep, what to book, tickets, checklists, money, journal, emergency help.

The trip itself is not in this repository. The companion opens a sealed trip file that only its owner has.

## Run it

```
npm ci
npm run dev        # development
npm run build      # finished site in dist/
npm run check      # types, lint, unit tests, build, browser tests
```

Node 22 or newer. Vite, React, TypeScript, three.js, Dexie.

## Photographs and data

Each photograph has its own maker and licence, listed on the site under `/credits` and in `src/data/photos/`. They are not covered by any licence for the code.
