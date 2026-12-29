# Decisions

Newest last. Each one says what was chosen, and why.

1. **Concept: Maachis (the matchbox), built around the stick's line.** Five concepts were argued by a jury that was not told the author's favourite (`docs/CONCEPTS.md`). Matchbox 37, Lakeer 34, Window Seat 29, Red Thread 21, Shadow Theatre 20. 28 days = 28 matches. The world looks printed in a few flat inks. The line his stick draws is the route, the timeline of today and the rule under the journal.
2. **The tool never makes you strike a match.** The ritual is for visitors. The companion opens straight on the next thing: plain HTML, no WebGL, cached, dark at night.
3. **Solid inks first, halftone only for midtones,** dots locked to the screen, misregistration fixed per state. Otherwise it reads as a filter.
4. **Elevation data is only distant relief.** At walking height it is mush, so foregrounds are built by hand per state. Flat states (HR, PB, BR) are designed before the mountains.
5. **State names use the languages really used there.** Many states share Devanagari, and Mizoram, Meghalaya and Nagaland mostly use Latin letters. No invented "script per state".
6. **The dated plan is private.** Route order, dates and stay areas would tell a stranger where one person alone will be. They live in `private/` (ignored by git), reach the phone as an encrypted pack or a file, and are never in the public bundle. The key is 256 random bits, not a password check. Tickets, papers, health, money and drafts never leave the device unless you turn on encrypted sync.
7. **The public trail runs at least a day behind.** A state appears only after he has left it, and only when he publishes it.
8. **Stack:** Vite, React 19, TypeScript 7, hand-written three.js for the world (loaded only when wanted), Dexie over IndexedDB, own service worker (companion first, scenery after), Vercel functions for optional sync and publishing. No accounts needed for anything else.
9. **Vercel CLI is not logged in on this machine,** so the project is left one command from live, as the brief says.
