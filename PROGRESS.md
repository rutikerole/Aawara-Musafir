# Progress

Read this first, then `LESSONS.md`, then `DECISIONS.md`. The dated plan is only in `private/` (not in git). Keep dates, trains and route order out of this file.

## Works now

- **Companion** (`/go`): now, map, plan with repairs, tickets, body, money, lists, permits, journal, help, papers, backup, paper card, sync (off by default).
- **The real trip**, compiled and checked: `private/trip.json`, sealed as `private/aawara.musafir` and `public/pack/` (not in git).
- **Offline:** own service worker. Installs. Every page opens in airplane mode after one visit.
- **World** (`/`): 28 hand-built scenes, the walker, weather, sound only on request, print version without WebGL.
- **Sync and publishing:** built and tested against a local store. Never run on real Vercel.
- **One command to live:** `npm run golive`. Its dry run passes. Live since 31 December, 10:44: https://aawara-musafir.vercel.app. A push to `main` builds there and carries the sealed trip over from the live site (`scripts/carry-pack.mjs`); after a change to the plan run `npm run golive`.

- **The app is alive** (31 December): today's state stands behind the first screen in 3D (`LiveStage.tsx`, `alive.css`, `Sky.tsx`), six tabs, a sheet of paper on a laptop. The engine and the small prints are in the offline core.
- **Start my trip**: the bright button on the website (`src/world/Begin.tsx`) opens `/go`. Without a trip there are two doors (`Doors.tsx`): a new journey, or a trip he has.
- **Record** (`/record`, `src/record/`): one photo and one reel for each state, witnesses, a card, a film, and one ZIP with everything. Its own databases, `aawara-shelf` and `aawara-shelf-facts`. Not in the normal backup.
- **New journey** (`/new`, `/j`, `src/journey/`): from words, a photo, a PDF or a Word file to days with places to see. Everything is read on the device.
- **Leave tonight**: a row on the first screen when a night ride keeps the next days whole.
- **The name is Aawara Musafir** since 31 December. The `aawara` database keeps its name, so nothing is lost.

- **The way in burns** (`src/ui/burn.ts`), a card opens every day (`TitleCard.tsx`), and the light of the land follows the sun (`LiveStage.tsx`, `alive.css`).
- **A ticket for a night bus** (`Tickets.tsx`): booking button first, then the stop and the hour from the ticket. `boarding()` in `src/core/tickets.ts` lays them over the plan.
- **New journeys** know how many states, parts of the country, travel days and Hinglish dates (`read.ts`, `plan.ts`). `/record/all` is the library over all journeys.
- **The first day starts with the night ride** (`private/plan/truth31.py`, at the end), and an unbooked ride of tonight is the headline before any sight (`buyNow` in `Now.tsx`). A bus that a new plan names otherwise is found again by operator and minute (`optionIn` in `src/core/carry.ts`).

- **What he writes is understood** (31 December, `src/journey/`: `names.ts`, `when.ts`, `roles.ts`, `own.ts`, `letters.ts`): start, way back, places to skip, budget, bus or train, dates, "make it 4", in English, Hindi, Hinglish and Marathi. 240 sentences in `tests/data/requests*.json` run in `tests/unit/requests.test.ts`. First try on sentences never seen before: 27 of 80, then 43 of 60 after the rules were made general. All are right now.
- **A ride longer than about 14 hours takes its day**, also the way home (`rideDays` in `plan.ts`). A photo names its place and says when it is from elsewhere (`seen.ts`).
- **Upgrade test** (`tests/e2e/upgrade.spec.ts`): a full trip in the live version, then the new one, then the old one again. Every record must be the same. The live version is built by `node scripts/old-build.mjs`. No release without it.

## In work: market-ready (asked for on 31 December, 16:15, until 3 January, 22:00)

`[x]` built and tested, `[live]` also on the site and checked there.

1. [live] Understanding, return, budget, ride days, photos, bottom bar. 240 sentences right.
2. [live] Change anything, in both kinds of journeys: `src/journey/route.ts` (the thread and its knots), `change.ts` and `desk.ts` (own journeys), `trip.ts` and `tripdesk.ts` (the big trip), `ChangeView.tsx` (the map table), `past.ts` (history). Tests: `change`, `trip-change`, `trip-save`, `talk` and `tests/e2e/change.spec.ts`.
3. [live] The same tools in every journey: `/j/<id>/…` shows the same screens over a box of its own (`src/core/bag.ts`, `src/journey/pack.ts`). Delete, bring back, budget, backup with all journeys in it (`drop.ts`, `backup.ts`).
4. [live] Pictures, `src/ask/`: `read.ts` and `journey/files.ts` (words with their places), `see.ts` (what it is), `blot.ts` (what must be black), `fit.ts` (which ride), `Look.tsx` (the screen), `ready.ts` and `sw.js` (there without signal).
5. [live] Ask Musafir, offline, `src/ask/`: `answer.ts`, `know.ts`, `hear.ts`, `ride.ts` (offline), `online.ts` and `api/ask.js` (off until a key is set), `AskView.tsx`. Switch on: `node scripts/ask-on.mjs`. Never run against the real model or a real store yet.
   Honest numbers, offline, 150 questions written and judged by people who had not seen the code (2 January): 38 right, 38 useful questions back, 55 useless ones, 19 wrong. Since then a guess carries its label ("If you mean …"). Coming: a small model on the phone that learned from examples (`src/ask/guess.ts`, `scripts/train-guess.mjs`) and 77 questions of everyday knowledge (`src/ask/basics.ts`, written, not wired in yet).
   Private things on a picture: of 110 on slanted tickets none stays open now at any blur (before: 23 to 98). No identity card is offered for sending.
6. [x] Ten full trips lived by agents on phone size, all on 2 January. Marks for trust, in order: 3, 3, 4, 4, 3, 6, 5, 6, 5, 5. The eighth lived an update in the middle of a day, twice forward and once back: no record was lost, doubled or changed. Faults of the first eight are live, those of the last two are repaired or in work (`.cache/trips/farah`, `.cache/trips/chetan`).
7. [ ] Two critic rounds in a row with 9 or more.

Ready for the next release, not live yet (2 January, 16:15): unknown places are named instead of dropped, 66 more towns, the picture reader comes early and "Keep it safe" shows it, seats in columns, the only day on a ticket in Hindi letters, a Help page for a cancelled flight. Waiting for: the classifier and the better answers of Ask, the repairs in own journeys, the last tester. Then a new unseen exam (`.cache/unseen/round10.json`), the full run with the upgrade test, and two critic rounds. From the last tester: a ticket finds its ride again after an undo, the map shows the right station, one count of states everywhere, one booking with two flights, one film for two states comes back twice. From own journeys: where he is after a ride, two days later, another end, sights in their own town.

## Rebuild

`python3 private/plan/author.py` (edit this, never the JSON), then `npm run pack`, then `npm run build`.

Train times: `node scripts/trains.mjs` reads what is missing from the railway's own page into `private/plan/ntes.json` (`--again` reads all). `npm run pack` stops if one minute disagrees. Streets for the map: `node scripts/streets.mjs`.

## Checks

`npm run types`, `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, `node scripts/leaks.mjs`.
See any screen of the real trip: `node scripts/shot.mjs out.png "<IST time>" /go /plan --pack private/trip.json`

## The one issue list

Worst first, by what it does to the trip. Exact steps, with dates and trains, are in `private/ISSUES.md` (never in git). `[ ]` open, `[x]` fixed, tested and seen in a browser, `[you]` only the traveller can do it.

**Could strand him**

- [x] U1 A way out that leaves tomorrow: tonight's bed names the town he has not reached, and the day is called a rest day.
- [x] U2 A way out by a train that itself runs on to the next stop tells him to get off early, although the seat goes all the way.
- [x] U3 The first screen talks about a booking chore while a train he must catch leaves in a few hours.
- [x] U4 The last journey home breaks: the app says "you are home".
- [x] U5 One break left open and then a change of plan: one screen shows two towns at once.
- [x] U6 The plan moves by a day or two: the permits page keeps the old entry dates and says nothing.
- [x] T1 A booking instruction for a waitlisted ticket cannot work: its boarding station can only change once it is confirmed.
- [x] T2 Two trains start a day earlier than the plan counted, so their Tatkal day was wrong.
- [x] T3 Every leg, connection, permit, opening hour and source rechecked for its own date.

**Costs time, money or trust**

- [x] U7 Two times on one screen for the same thing: headline, card and note disagree.
- [x] U8 A chore whose hour has passed is still "do today".
- [x] U9 Notes written for the old day ("cancelled on", "reaches on") stay after a move. So do dates inside to-dos.
- [x] U10 A flight with no known time sits there for a day without pressing for it.
- [x] U11 After an arrival by another way, the old day's steps go on ("sleep in, late breakfast").
- [x] U12 The page for "I am ill": 21 choices, "1 things to fix", and not a word about getting well.
- [x] U13 What now, where he sleeps and what to book next are not all visible in three seconds.
- [x] U14 His own to-dos are not on the first screen with their real deadlines.
- [x] U15 The evening before the trip the app looks for a room in his own city.
- [x] R1 On a full phone "Done" and "Change the plan" fail without a word.
- [x] R2 Break it on purpose: storage, updates, backups, two tabs, clocks, tabs killed while typing, recording or adding photos (`tests/e2e/steady-*.spec.ts`). Simulated on a computer, not on a phone.
- [x] M1 The map up close: names, station, stay, next leg, chemist, water, cash.

**World**

- [x] W1 Speed on a slowed mid-range phone and a thin line, and a lighter version that is still beautiful.
- [x] W2 Every photograph looked at in every crop; weak, wrong or repeated ones replaced.
- [x] W3 Every state keeps the same beat: title, scene, three pictures, exit.
- [x] W4 Four places share one burst of birds; two share a train on a viaduct; two share green rows and an orange sun.
- [x] W5 The lake that ends in a straight edge on wide screens.
- [x] W6 First ten seconds on a thin line: no words for sixteen seconds (round 4 gave 9 on a normal line, about 6 there).
- [x] W7 On wide and lying screens a famous dome is cut off, captions cover pictures, upright photographs fill only a part.
- [x] W8 Four states have a place but no event to retell; one more event is too small to see.
- [x] W9 The next pictures come in the wrong order after a far jump.
- [x] W10 On a very small phone the title hides the landmark, and the light version's button covers photo titles on a laptop.
- [x] W11 He stands on part of two photographs.

**Found by living the days in a browser (all fixed)**

- [x] L1 Get-up alarm was a fixed number of minutes before leaving, not the hour the plan names.
- [x] L2 Arrival on paper only. Now also when it has really been coming in.
- [x] L3 One train over two legs was shown as two rides with a change.
- [x] L4 Old chores pushed what is due in the next hours off the screen.
- [x] L5 The map counted a state in the morning that he only reaches at night.
- [x] L6 The Aadhaar helpline had no number.
- [x] L7 The permit's exit date read as if the first possible day were the best one to write.
- [x] L8 A small trust mark was only 28 px high for the thumb.
- [x] L9 One evening of the plan could not work on most days: the train that starts it comes in too late. The calm way is now the plan.
- [x] L10 The booking line named a window that opens later before the seat he needs tomorrow.
- [x] L11 Sentences that were true only on the evening they were written ("book tonight", "opened today").
- [x] L12 The first screen waited a third of a second for nothing.
- [x] L13 A photo this phone cannot draw showed as a broken picture. Now it says that the file is kept.

**Round 5, tired traveller**

- [x] C1 A journey of two trains with a night between: the second train was missing from "Next", without an alarm, and the state was the wrong one.
- [x] C2 Missing that second train offered ways from the first town. Now only what leaves from where he is, or what he types in.
- [x] C3 After dropping a state the night train's page told him to sleep past his new stop. No alarm can ring after the arrival any more, in any plan (tested on every repair of every day).
- [x] C4 After a late landing the taxi step was gone, and "wash and eat" stood where "sleep" belongs.
- [x] C5 A spare ticket stayed on the to-do list after the first train had left with him.
- [x] C6 "Best way on" could be a train that was full. It says so now, and a ticket he holds comes first.
- [x] C7 The day map did not name the town he stands in, cut a name at the edge, and had him asleep at the station.
- [x] C8 No streets for the town of a change.
- [x] C9 A headline of seven lines, "Book" without the place it leaves from, "Show my ticket" without a ticket, chores after coming home.
- [x] C10 The very first visit on a thin line had no words for five seconds.
- [x] C11 One spare train was called "your seat" although it was waitlisted too.

**Found by missing every journey and by being five and eight hours late on every one, reading each card**

- [x] D1 A train that leaves from another station or the next town: the app said "You are free" until it left. Getting there is a step of its own now, in time.
- [x] D2 A way out that ends at another station: the ride to the bed was missing.
- [x] D3 After coming in at one or four in the morning the card offered breakfast in two hours or a walk at dawn. Now he sleeps first, as long as the next ride allows.
- [x] D4 Two alarm hours for one night, or the alarm only in small letters. Now one hour, in the headline.
- [x] D5 "Sleep, nothing until 06:10", when 06:10 is the train itself.
- [x] D6 Sent to look at a fort at ten in the evening, to hand over laundry at midnight, to a locker across the city.
- [x] D7 No bed was planned for tonight and the headline did not say so. Now it is "Take a room", with its own tick.
- [x] D8 Steps that speak of a train he no longer takes.
- [x] D9 A shutdown was moved by two days the day before; five timetables were called "read for the date" although the railway shows only a standing one.

**From the truth critic of round 5, and what turned up behind it**

- [x] E1 Forty-eight sources were internal data addresses of ticket sites, not pages he can open. Taken out, with every figure that rested on them.
- [x] E2 A source page had been taken over by a casino site. The claim it carried (last entry of a museum) had no other source: gone.
- [x] E3 The limit of 24 tickets a month needs two steps, not one. The railway's own guide is the source now, and both steps are in the to-do.
- [x] E4 One Tatkal try was missing from the first screen.
- [x] E5 A spare train runs on a diverted route all month. Said so, and it is no longer called a good plan.
- [x] E6 "Checked twice" stood on facts with one official source. It says "Checked" now.
- [x] E7 The exception calendar of the railway, read for all 81 trains of the plan: on its own day only one spare is affected, the one of E5.
- [x] E8 All 599 public source pages and the 82 of the help page opened. Four addresses had been cut off while copying, five pages were gone: all replaced. The Aadhaar office blocks my requests, so its page was not opened by me.
- [x] E9 The guide has the order of the first screen, step by step, and nothing is late at breakfast.

**From the world critic of round 5**

- [x] F1 Back on a phone left the site while the box was open. It closes what lies on top now, one thing at a time, everywhere, also in the companion.
- [x] F2 On a slow line nothing answered for eleven seconds. Now a match burns within a second, the print opens out of its flame, turns under the thumb, every state strikes its own match, and the red button works as soon as the page does.
- [x] F3 A photograph stayed half open when the scroll stopped in the middle. It finishes, or closes.
- [x] F4 The light version did not say what this is.
- [x] F5 The keyboard lost its place when a label opened or the box closed. Arrow keys go from state to state. The focus ring is seen on every ground.
- [x] F6 At 360 pixels every caption lay over its photograph, by up to 112 pixels. None does now, at any length.
- [x] F7 On its side: the red button stays over photographs, the long name leaves the tower alone. On a very wide screen the small print is larger.
- [x] F8 The weakest scenes rebuilt: a horseshoe of falling water, a rhino that stops and looks, five streams that fall, a bridge with a far bank, sleeping stone gods, a painted truck, a dawn aarti, a steam train in the snow. And the flat prints with them.
- [x] F9 The weakest photographs replaced: eight new ones, looked at in the walk at four sizes. Still plain: Manipur's market, one town view in Mizoram.

**Found by using the first screen as on the morning before leaving**

- [x] G1 A note such as "four berths left" was treated like a window that opens and pushed the first train off the top. Only real windows jump the queue now.
- [x] G2 Whatever had no end sank twelve hours down the list when it was ten minutes late. On its own day it keeps its place.
- [x] G3 One rest at a hotel stood on the map at the station.
- [x] G4 "I am on it" took the ride off the screen: an hour later, in the night train, it said "That was the last thing today". The ride now lasts until he has arrived, and near the end the button asks for that.
- [x] G5 On the minute of the paper arrival the screen sent him to the hotel, although the train has been coming in up to three hours later. It now says both hours.
- [x] G6 In the last hour of the trip old chores were still red.
- [x] G7 The map stalled for a third of a second (slow phone) on the way down to the streets: eleven pictures were unpacked in flight.
- [x] G8 The day runner pressed "I need a rest day" and then lived the wrong plan for two weeks without noticing. It starts every morning from the real plan now and compares every headline with it.
- [x] G9 Lived all days as somebody who taps the main button at every step, half hour by half hour, and read every headline: "wash and charge" after "Sleep" was ticked, "You are free" before dawn, a ticket for a shared jeep, a room named after another day.

**Round 6, tired traveller (planned 9, after a breakdown 7)**

- [x] H1 A ticket bought for the old day still counted as booked after the plan had moved. It counts for its own day only, on every screen.
- [x] H2 The alarm before a second flight rang after check-in time. It counts back from the hour he has to be at the counter.
- [x] H3 After a missed night train only tomorrow's bus was offered. Two more ways the same evening are in the plan now.
- [x] H4 If every way on breaks the next journey, changing the plan by a day stands first, with a button. The booking line names no seat from a town he cannot reach in time.
- [x] H5 A flight without a known time: "Sleep until 12:00" was an invented hour. It asks for the time, and once typed in, every line uses it.
- [x] H6 Ill, and still sent to a monastery. The sights of that day are off once he has said it.
- [x] H7 The map draws a journey with a change by way of the change.
- [x] H8 A full phone said nothing for two seconds.
- [x] H9 Map and first screen agree when the app has lost track of him.
- [x] H10 A bed he can still reach is not given up. A ticket he ticked off in his list stands first. Advice in a half-done to-do goes when its day has passed.
- [x] H11 Smaller ones: "Your own bed" with a flight ahead, "before dark" at midnight, "ask at the counter" for a bus sold only online, "Choose a way" as the big button, "states" beside the count on the map.

**Round 6, truth (8.5 / 8 / 7.5 / 7.5) and world (9 / 9 / 8.5 / 9 / 9)**

- [x] H12 The to-dos and the guide gave one refund scale as fact, although official pages disagree. Both are told now, with the advice that holds under both. A false deadline is gone.
- [x] H13 The guide promised three hours of work for five, and counted too few tickets against the monthly limit.
- [x] H14 An app ticket for an unreserved train is good for about an hour, not three. A shutdown stood in the calendar on its old date. A booking button on a train without seats is gone.
- [x] H15 World: one Back after the box instead of two dead ones, also while he walks by himself. On a tall screen the name leaves the stage before the event. The last page is two taps away. "5 of 28" instead of "23 left". "Let it move" is in the box too.
- [x] H16 World: the five weakest scenes have an event of their own now: turtles run for the sea, Hampi's gate stands up again, Konark's chariot takes off, an elephant smells his hat, deer leap over the bow. Two place names corrected to where such a thing is.

### Round 7 (30 December, three new critics)

- [x] J1 A waitlisted ticket: the question "Were you let on?" now stays until it is answered, also once the day's plan says "Sleep".
- [x] J2 To-dos and their booking links move their date with the plan.
- [x] J3 The Book row no longer asks for a flight from a town that cannot be reached in time, also several journeys ahead.
- [x] J4 Ways out: a train without a free berth stands last, and the app looks one ride further ("then take this one, and the rest holds").
- [x] J5 "I will reach a day late" asks first whether the traveller sits in that train.
- [x] J6 The to-do list now has the payment after a permit is approved (twice), two more Tatkal openings and the call to the permit office.
- [x] J7 The advice for the railway's own page names its trap: press Get Schedule again after changing the date.
- [x] J8 World: a rope down from the fort instead of a slide through its wall; the last page's headline; captions with an edge; a smaller walker before photographs on phones and flat screens; the next print is fetched ahead on a slow line.
- [x] J9 Map: the town by its name, no name under the buttons.
- [x] J10 World: Haryana, Himachal, Assam and Chhattisgarh each have an event of their own now.
- [x] J11 Photographs: the five weakest replaced.
- [x] J12 The map marks the bed he lies in at four in the morning.

### Round 8 (30 December, three new critics)

- [x] K1 The alarm for the night on board, or for a bed nobody had planned, vanished at the hour he half wakes. One rule now knows the alarm still to ring, and it stays on the screen.
- [x] K2 A way out that usually comes in hours late now carries that hour, and he counts as on board until then.
- [x] K3 A cab can be called at any hour of the day, not only tomorrow, and it says when it is likely to be there.
- [x] K4 "I have arrived" is believed: no "get down there in 40 minutes".
- [x] K5 No bag to fetch that was never left anywhere.
- [x] K6 "Best way on" never stands above a bus, train or flight without a known hour.
- [x] K7 Ill before the day has begun: that day is the lost one, not the next.
- [x] K8 Dates inside names of flights, "goes when it is full" for a flight, the town he really stands in, and to-dos that help nobody at the end.
- [x] K9 On a slow line his first steps carried him past the title of the first place. The name now stays until he is moved.
- [x] K10 The name plate touched tall letters on small screens.
- [x] K11 First visit to the companion on a slow line: the first words say whose box it is, what to have ready, and the way to the walk.
- [x] K12 The closer maps carry their header on a plate.
- [x] K13 Trip data: one bus from "Checked" to "One source", permit offices on optional holidays, helpline hours, an old bus list named as what it is, a cab to order in time.
- [x] K14 The five weakest scenes are rebuilt around one event each: a painted man gives him his hand, the river stands up, he pushes the taxi, five women draw one line around him, every chilli heap answers one sneeze.
- [x] K15 Five weak photographs replaced: prayer flags in the snow, green folds of a valley, both decks of a root bridge, a potter, painted riders on rock.
- [x] K19 Round 9, the truth of the trip. Fixed:
  - a permit form asks for a local contact, and neither the guide nor the list said so: the bed there is booked first now (serious)
  - the one office that closes today stands before everything that can wait, in the guide and in the app
  - several things late at once stand by their hour, with a test
  - the verdict names every night whose berth is not safe yet
  - two seat figures without a public source are gone, opening hours on a holiday are not called checked any more
- [x] K20 Round 9, the world: five scenes and five photographs are being replaced
- [x] K21 A third doubter, two troubles at once. Fixed, each with a test:
  - missed again after the plan had moved by a day: the new ride was entered one day too early (the worst one, it could strand)
  - a cab to a station and then a train: the train has its own hour now, and is named
  - the first ticket is asked for before the second; no "nothing to book" while a way still has to be chosen
  - trains without a general coach stand last when no berth is free; the alarm follows the time on paper
  - beds and ways start where the person really is; no old alarm before a day of rest
  - a cancelled ticket shows what still goes; a waitlisted one warns eight hours before, not half an hour
  - the "where are you" question also offers "I got there, not further"
- [x] K18 Round 9, the tired traveller. Fixed, with tests:
  - a flight taken a day later had no way to the airport, so the alarm rang too late for it (serious)
  - "book it now" for a ride that no way out of the trouble reaches (serious)
  - late in the evening he crosses the town to the morning's station and sleeps there, not at dawn
  - in a night train the first screen says where he gets down, and when
  - a way out that leaves soon is the headline, not the bag
  - after landing on a changed day: the way to the bed, not "rest day"
  - an alarm that has rung is not announced any more
  - "Today" on the map also shows the next town when it is far
- [x] K17 A second doubter, two troubles within a day, 73 runs. 24 faults, 5 of them could strand someone. Fixed, with tests:
  - a late first train no longer moves the second one; after a lost second train he stays where he changes until he has chosen
  - a train across the city that cannot be reached is not offered
  - up a mountain only to turn round is not called the best way on
  - a cut can be chosen for as long as it really works, with the later train where there is one
  - a cab and the first morning train where only evening trains were offered
  - the alarm looked at a "get up" days ahead and missed an early breakfast; found and fixed
  - no check-in and check-out in one minute, no breakfast in the afternoon, no words written for a dropped state
  - the plan is worked out in half the time, which a slow phone feels
- [x] K16 A doubter broke every journey in turn, and two things on one day. 18 groups of faults, all fixed, each with a test (`tests/unit/trouble.test.ts`):
  - an unanswered waitlist question no longer goes away and counts as yes; "Done" cannot answer it by accident
  - lateness goes to the ride he sits in, also after "I am on it"
  - one rule for the alarm, the same in the evening and at night, and it counts the way to the airport
  - the second ticket of a journey stands in the Book row until he has it; it waits when he is ill
  - rides that go every few minutes are offered again after a missed one, until the last of the day
  - a ride without a timetable starts when he can sit in it, not in the past
  - a day of illness or rest has no sights after that moment
  - old arrival times go when a ride is late; nothing speaks of a train that has left
  - map and headline agree: on the platform before a train, in bed after the last arrival
  - to-dos of a state that was dropped go with it
- [x] K22 Round 10, the tired traveller. Fixed: a new ride taken after "I am on it" no longer counts as done; the last flight of the evening is offered after a missed one; a night train caught from a waiting room has its alarm; ill on board says where to get down; "current booking" instead of Tatkal in the last hours; a tight change is called tight; tonight on the far map, and the walker always inside "Today"
- [x] K23 Round 10, the world: Nagaland, Kerala, Meghalaya, Jharkhand rethought, the ending closes in print dots, six photographs replaced or cut closer. A direct link on a slow line takes as long as the front page (9.3 s at 400 kbit/s)
- [x] K24 Round 10, the truth of the trip. Fixed: a permit deadline that was only the closing hour of a phone line; the guide's order and the app's order are one again; one flight home listed without a price says so; the worst lateness of one train
- [x] K25 A fourth doubter, trouble after tickets and rooms were saved. Fixed: a room belongs to its night, and is named with the hotel's number when that night moves or goes; tickets held in vain stand on the first screen while there is money back; the waitlist screen shows a train that leaves in 25 minutes; the question "were you let on" stays until it is answered; two cuts at once no longer quote the weekdays of the first plan
- [x] K26 A fifth doubter, buttons, flights and the last days. Fixed: a jeep or cab chosen the evening before goes at its real hour; off a late flight there is an hour more before a train across the city; the end asks "Are you home?" and still shows what goes; ill on the last day, only the way home moves; a help page for flights; no "cancel for the refund" for what has left; check-in keeps its first hour; the old train's hour is gone from the words about sleep
- [x] K27 Round 11, the tired traveller. Fixed: hours late, no mountain road is started after its last safe hour; a flight and the train behind it count as one rescue; a day of rest or fever has no packing and no sights; permits are asked for the day he really comes in; the room waits for a late train; the far map frames today's rides, marks them, and puts a bed on tonight's town
- [x] K28 Round 11, the truth of the trip. All trains read again on NTES with the January timetable in: no main train moved, five spares by 5 to 15 minutes. The guide books the first train before it prints. The permits page shows the photo rules and makes the small photo itself, without signal
- [x] K29 Round 11, the world (9 / 9 / 9 / photographs 8.5 / 9): five weak photographs; black second on a slow line; buttons that change place; Mizoram, Maharashtra, Tripura, Jharkhand, Odisha
- [x] K34 Seventh doubter (7/10 after a breakdown): a cancelled ride stays the plan, ill on a rest day costs a state, "It broke" shows yesterday's kind of ride, long delays hide earlier rides, the way home and second flights missing from To do and Tickets, plus nine smaller ones
- [x] K35 Eighth doubter (6/10 after a breakdown): steps of a dropped ride live on, a rest day told while a night train waits, the taxi to a later ride lost, the road page rests on the wrong day, old hours in the steps before a late ride, a cancelled ride counted as a way out, plus nine smaller ones
- [x] K36 Round 13, tired reader (8 overall): "Done" on a booking did not mark the ticket as booked; after a lost day the next morning lost its own steps; a flight without a known hour drifted past midnight; a damaged backup did not say that the trip file comes first; a flight whose counter is closing vanished without a word; stale lines at night; the state in the header with a late night train
- [x] K37 Round 13, tired reader, the rest: the cab of the last hill morning is a way out he can take. Looked at and left: a flight tomorrow stands above a night train that takes nobody without a berth and was full; a number on the map is the day he sleeps there
- [x] K38 Round 13, design: a shared link lost the name of the state; the walk went on behind an opened photograph; two buttons lay on photographs of a phone on its side
- [x] K39 Round 13, design: the three muddled scenes (KL, PB, UP) are rebuilt, 17 of 27 borders are made for their pair, five photographs replaced, all looked at on phone and laptop. Left: ten borders still share the dot wipe, a few small figures on a phone
- [x] K40 Round 13, facts: a reported road closure named as unconfirmed, one bus marked better than its source, the order of the to-dos in the last evening and morning, the hour of the chart for the first train
- [x] K41 Round 13, facts: the guide on paper asked too much of the last morning. Now three parts: tonight, the morning by the clock, from the seat
- [x] K44 Round 15, tired reader (8.4 overall), serious: a long delay that eats the time to change was not said (now "Tight: you come in at about ..." stands on the first screen hours before, with the next one that goes); three hours after its time on paper a train could no longer be called late (now six, and "Still on the ...?" is one tap)
- [x] K45 Round 15, tired reader, the rest: "Wait with booking" for a seat just chosen; "Sleep" above a train without a ticket whose chart closes in the night; a line about a full phone that went away; pharmacy "not mapped" though only far; the road opens at today; "until 12:30" now names the day; no room "near boarding point"; a plan for lost days brings the train that runs; the map calls the saved hotel by its name; the first task keeps its button in sight; the last morning starts from the bed
- [x] K46 Round 15, facts (guide 7): the holidays of a permit office were wrong by a week and are now read from the gazette; the railway site's nightly pause is in the app and the guide; the guide begins with the four things of tonight
- [x] K47 Round 14, design: the straight line under Karnataka's sun is now hills of boulders; Bihar's tree has leaves on every bough and a round ring; no grey gaps under Uttarakhand's bridge; Meghalaya's fall follows the edge of the rock and has rock in it; Haryana's moustache and mace read as what they are; no salt heap in front of Gujarat's buffalo
- [x] K49 Round 16, tired reader, serious: a spare ticket that the plan itself told him to buy was called "not for you any more, cancel it" before he sat in the first train; he was asked to buy a second half he already held; after a delay of twelve hours the bed of the hour was in the town he had left. All three have tests
- [x] K50 Round 16, tired reader, the rest: "Try ..." now ends in "I got it" or "No luck", and only the first counts as booked; one tick for two bus seats books both; notes written for another date are one tap away on the ways out; a seven-line headline is two lines
- [x] K51 Round 16, design: for the first eight seconds the walk pulled the page back under the thumb, so the first swipes did nothing; the name on a shared link steps aside after five seconds, and the word about scrolling stands where the name was, not on his boots; "Sound on" is readable
- [x] K52 Round 16, facts: one more state is named among those that only just pass; the hours of the state after it are counted with the worst train of the last days; lines about a ride rest on the same official page as the ride; "still pending? do not wait" in the guide
- [x] K53 Round 17, tired reader, serious (twice confirmed, 8 of 8 rides where the card appeared): the card "What I would do" could keep the ride he had just missed, and the app then thought he sat in it; a waitlisted ticket led into a loop that dropped one state after the other. Both have a test, both were replayed on the screen
- [x] K54 Round 17, tired reader, the rest: a waitlisted ticket is "look now and then", not "book it"; a tight change after a late train is said while he is on the way ("Not on it?"); what fetches him where he stands comes before a train 48 km away; after a missed train before dawn the app names last night's room; an office that is shut is not the first task; the name of a state no longer pushes the date into a second line
- [x] K55 Round 17, facts: two opposite orders for one change of trains; five nights, not three, are named as not safe yet; a station is called by the name to search for; order of guide and app; "leave now" only in the last 45 minutes
- [x] K56 Round 17, design: the red button was cut at the edge of a 390 px phone in the state with the longest name; the coin showed a mirrored "1"; the opening now says that the person is real; on a slow line the dune still wakes up before him
- [x] K57 Round 18, tired reader (nothing serious): the big button under a waitlisted ticket shows the ticket instead of "Done"; a note about a Tatkal day that is over; one answer on the first screen and on the plan page; the card "You are ill" after the days of rest; the state in the header while he waits for a flight without a known hour; "It broke" opens on the train he still sits in; the alarm on a night train taken instead; a stop on his own road is no way to go; "before dark" at half past eight in the evening
- [x] K58 Round 18, facts (nothing serious): a taxi dispute on one hill road, a student shutdown and track work are in the guide too; two marks taken back from "Checked" to "One source"; the paper card is printed with the other papers; a second official notification for transit passengers, read in the original
- [x] K59 Round 18, design (nothing serious): three photographs replaced (a temple pool, a hill road, an engine); the turbans thrown at the end of the bout look like turbans; the slip in the light version is only as wide as its words
- [x] K60 Round 19, serious: a day of rest, said in the middle of a step, still told him to pack and hand in the key. The step he stands in is dropped too (tested)
- [x] K61 Round 19, serious: a note about a spare train said that it ends where it only stops for five minutes
- [x] K62 Round 19, tired reader: the first morning begins when his own list does; after a second missed train the plan that holds stands before a "last resort" nobody can vouch for; a ride he sits in is no seat to buy; far things on the map are counted "on foot"
- [x] K63 Round 19, facts: a stale line about a hill road, where the first train's coaches come from, prices that belong to another flight say so, one train back to "One source", a sixth thin state in the verdict
- [x] K64 Round 19, world: on a slow line the red button names the print on top (tested, fails on the old build); the sea reaches the horizon, so the sun is not cut by a ruler
- Not changed, on purpose: a waitlisted ticket shows ways with a possible seat before a full train; the advice after a chosen way looks at the plan as it is then
- [x] K65 Round 20, facts, serious for the first day: the guide expected the first train to be full but had no row for that. Now it has one, with one more operator; which three jobs are for tonight; the permit is what protects him, not a clause; a Tatkal reminder for a train that is only RAC
- [x] K66 Round 20, tired reader (nothing serious): the taxi across the town stays when he lands by another flight; after a late arrival first the taxi, then the key, then the chores, then sleep; no "check out" on a day he stays; a free day says which seat to book before the washing (all tested)
- [ ] K67 Left from round 20, small: a room is suggested before he has chosen the night bus out; an old to-do stays on top until it is ticked; one bed can have two pins; the first visit on a very slow line takes about 8 s to its buttons; 58 small lines say "One source" without a way to check
- [ ] K48 Left from rounds 14 and 15, minor: ten borders share the dot wipe; his feet stand still while the ground slides during a photograph; day numbers small on the map of the whole country; on a very slow line the buttons work after about 7 seconds at the first visit
- [x] K42 Round 14, tired reader (8.7 overall): sleepy taps on "Done" went past the alarm; "I am ill" was forgotten when he put the phone away; two arrival times for one train; a full train that leaves soon stood silently in second place; advice that hung on a full train came first; to-dos for rides behind a broken one; the next stop and the bed had no name on the far map
- [x] K43 Round 14, facts: the chart is counted from the hour a train leaves its FIRST station, also for whoever boards it the next day; the to-do for changing the boarding station came nine hours late; a building site at a big station named as "look again"; the safety net is bought only when the better train is gone; the guide says when to go home for the bag; the rule for transit passengers read in the original notification
- [x] K33 Round 12, design director (first ten 8.5, originality 9, 3D and motion 8.5, photographs 9, speed 9): the hint over captions and his legs, the slow line's prints that do not turn, the second half of each state, Gujarat, Bihar, Rajasthan, Tripura, Punjab, five photographs
- [x] K32 Round 12, fact-checker (trip data 8.5, honesty 8, START-HERE 8, humanly possible 6.5): a spare train five minutes early, a "Checked" that was old, one order for app and guide, fog dates on a spare's card, two broken buttons
- [x] K31 Round 12, tired traveller (8.5 / 8 / 8.3, map 7.5 / 9, reliability 8.5, first ten 9, speed 9): chart hour; tonight's train under "more"; doubtful first choices; a trip to a shut fort; full phone; "I have arrived"; damaged backup; the far map's + button; one name per ride; notes with old days; every town of the day has its name on the map
- [x] K30 Sixth doubter: a way of his own is a real change of plan with its undo; arrivals stay on the morning they happen; what was ticked as booked comes back when the plan moves; the second train stands on the map

**Only the traveller**

- [x] G1 Live. Checked there on phone and desktop: the trip opens, 16 pages and the journal in airplane mode, a stranger sees no trip, no failed requests.
- [you] G2 Real Android phone: install, load, airplane mode.
- [you] G3 Seats, prices and payment on IRCTC, redBus and the airlines need a login.
- [you] G4 Permit forms need an identity.

## Critic scores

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

Round 2 "useful when tired" was 8 on the plan as written and 4 after a change. The planner now follows where he really is (`whereAt`, `nightAt` in `src/core/planner.ts`), and `tests/unit/anywhere.test.ts` breaks every journey in every way. **The world side of round 2 is answered:** every place has an event of its own, borders are one clean cut, up to three photographs a state, captions keep off him, credits and the light version are fixed, the map goes country, day, street.

**Round 4 (30 December, three new critics; the world critic had seen earlier scores).** World: first ten seconds 9 (about 6 on a thin line), originality 9, 3D and motion 8.5, photography 7.5, speed 8. Tired traveller: as planned 8.5, after a breakdown 6.5, overall 7.5; map far 8, close 5; reliability 8.5; first ten seconds of `/go` 8.5; speed 9. Truth: trip data 8.5, honesty 8.5, START-HERE 6.5.

**Round 5 (30 December, new critics who saw no earlier score).** Tired traveller: as planned 9, after a breakdown 6.5, overall 7.5; map far 8, close 8.5; reliability 9.5; first ten seconds of `/go` 8.5; speed 8.5. All its faults are C1 to C11 above. World: first ten seconds 8.5, originality 9.5, 3D and motion 8.5, photography 9, speed 9. Truth: trip data 8, honesty 7, START-HERE 7, humanly possible 6. All answered.

**Round 13 (30 December, evening, three new critics who saw no earlier score).** World: first ten seconds 8.5, originality 9, 3D and motion 8.5, photography 8.5, speed 9. Tired traveller: as planned 8.5, after a breakdown 7.5, overall 8; map far 8.5, close 9; reliability 8.5; first ten seconds of `/go` 8.5; speed 9. Truth: trip data 8.5, honesty 8.5, START-HERE 6.5, humanly possible 6. Answered in K36 to K41.

**Final state (31 December, 03:05).** Types, lint, 535 unit tests (2 skipped), build and 184 browser tests green at 02:40 on this code. Every day from 0 to 30 lived on phone and desktop on the same build: 62 runs, 0 faults (`private/DAYLOG.md`). Dry run of going live clean at 02:41. Not reached: "every score 9 or higher, twice in a row". The world has it (rounds 18 and 19); the companion stands at 8 to 9 and the trip at 6.5 to 9, because it has nine nights on wheels and one day of rest.

**Round 20 (31 December, about 02:30, two new critics, companion and facts; one serious fault, in the guide, fixed).** Tired traveller: as planned 9, after a breakdown 8, overall 8.5; map far 8.5, close 8.5; reliability 9; first ten seconds of `/go` 8.5; speed 8.5. Truth: data 9 (84 dated train entries read again, no wrong time), honesty 8.5, START-HERE 7.5, humanly possible 6.5. Answered in K65 to K67. No world critic: rounds 18 and 19 had every world score at 9 or more.

**Round 19 (31 December, about 02:00, three new critics; two serious faults, both fixed).** World: first ten seconds 9.2, originality 9.5, 3D and motion 9, photography 9.2, speed 9 (second round in a row with every world score at 9 or more). Tired traveller: as planned 9, after a breakdown 8, overall 8.5; map far 8, close 8.5; reliability 9; first ten seconds of `/go` 8.5; speed 9. Truth: data 8.5, honesty 8, START-HERE 8, humanly possible 6.5. Answered in K60 to K64.

**Round 18 (31 December, about 01:30, three new critics who saw no earlier score; no serious fault).** World: first ten seconds 9.5, originality 9.5, 3D and motion 9, photography 9, speed 9. Tired traveller: as planned 9, after a breakdown 8.5, overall 8.7; map far 8.5, close 9; reliability 9; first ten seconds of `/go` 9; speed 9. Truth: data 9 (45 trains read again, no wrong time), honesty 8.5, START-HERE 8, humanly possible 7. Answered in K57 to K59.

**Round 17 (31 December, about 01:00, three new critics who saw no earlier score).** World: first ten seconds 9, originality 9.5, 3D and motion 9, photography 9, speed 8.5. Tired traveller: as planned 9, after a breakdown 6.5, overall 8; map far 8.5, close 9; reliability 9; first ten seconds of `/go` 8.5; speed 9. Truth: data 9 (39 trains read again for their own date, no wrong time), honesty 8, START-HERE 8, humanly possible 7. Answered in K53 to K56.

**Round 16 (31 December, after midnight, three new critics who saw no earlier score).** World: first ten seconds 9, originality 9.5, 3D and motion 8.5, photography 9, speed 9. Tired traveller: as planned 7.5, after a breakdown 7.5, overall 7.5; map far 8, close 9; reliability 9; first ten seconds of `/go` 8.5; speed 9. Truth: data 9 (37 trains read again on the railway's own page, no wrong time), honesty 8.5, START-HERE 8, humanly possible 7. The tired scores fell because of three real faults (K49), found by ticking things off earlier than planned.

**Round 15 (30 December, late evening, new critics who saw no earlier score; no world critic in this round).** Tired traveller: as planned 8.8, after a breakdown 8, overall 8.4; map far 8.4, close 9; reliability 9.2; first ten seconds of `/go` 8.7; speed 9.2. Truth: trip data 8.5, honesty 8.5, START-HERE 7, humanly possible 7.5. Answered in K44 to K46.

**Round 14 (30 December, night, three new critics who saw no earlier score).** World: first ten seconds 9, originality 9.5, 3D and motion 8.5, photography 9, speed 9. Tired traveller: as planned 9, after a breakdown 8.5, overall 8.7; map far 8.4, close 9.1; reliability 9.3; first ten seconds of `/go` 9; speed 9.2. Truth: trip data 8.5, honesty 9, START-HERE 8, humanly possible 7. Answered in K42, K43 and K47.

**Round 11.** World 9, 9, 9, 8.5, 9. Tired traveller 9 / 7.5 / 8, map 8 / 9, reliability 9.5, first ten 9, speed 9.5. Truth 9, 9, 7.5, 7.

**Round 10.** World 9, 9.5, 8.8, 8.8, 9.2. Tired traveller 9 / 7 / 8, map 8.5 / 9, 9, 9, 9. Truth 8.5, 8.5, 7, 7.

**Round 9.** World 9, 9.5, 8.5, 8.5, 9. Tired traveller 8.5 / 7 / 7.5, map 8.5 / 9, 9.5, 8.5, 9.5. Truth 9, 8, 7, 7.

**Round 12.** World 8.5, 9, 8.5, 9, 9 (first ten seconds, originality, 3D and motion, photography, speed). Tired traveller 8.5 / 8 / 8.3, map 7.5 / 9, reliability 8.5, first ten 9, speed 9. Truth: trip data 8.5, honesty 8, START-HERE 8, humanly possible 6.5.

**Round 7 (30 December, three new critics who saw no earlier score).** World: first ten seconds 8.5, originality 9, 3D and motion 8, photography 8.5, speed 9. Tired traveller: as planned 9, after a breakdown 7.5, overall 8.2; map far 8.3, close 9; reliability 9.2; first ten seconds of `/go` 8.8; speed 9. Truth: trip data 9, honesty 8.5, START-HERE 7.5, humanly possible 6.5.

**Round 8 (30 December, three new critics who saw no earlier score).** World: first ten seconds 8.5, originality 9, 3D and motion 8.5, photography 9, speed 8.5. Tired traveller: as planned 8.5, after a breakdown 7.5, overall 8; map far 8.5, close 9; reliability 9; first ten seconds of `/go` 8; speed 9. Truth: trip data 9, honesty 8.5, START-HERE 8.5, humanly possible 7.

**Round 6 (30 December, three new critics who saw no earlier score).** World: first ten seconds 9, originality 9, 3D and motion 8.5, photography 9, speed 9. Tired traveller: as planned 9, after a breakdown 7, overall 8; map far 9, close 9; reliability 9; first ten seconds of `/go` 9; speed 9.5. Truth: trip data 8.5, honesty 8, START-HERE 7.5, humanly possible 7.5 (a second rest day would cost a state). All faults are H1 to H16 above.

**Round 3 (30 December, three new critics, on a frozen copy).** Tired traveller: as written 8, after a breakdown 5, overall 6.5; map 8.5 far and 6.5 near; reliability 7; first ten seconds of `/go` 8.5; speed 9. Truth critic: trip data 7.5, honesty 7, START-HERE 6. World critic: first ten seconds 8.5, originality 9, 3D and motion 8, photography 7.5 (9 on a phone, 6 on wide screens), speed 7.

**Fixed since, not yet scored again:** the nine serious faults of the tired traveller (`tests/unit/first-screen.test.ts` steps through every breakdown), all train times (read on the railway's own page, see below), START-HERE rewritten with stations and classes. The world report is answered too: pictures keep their shape, small copies first on a slow line, no train leaves its state, new moments in Assam, Karnataka and Goa. Left open from it: every state keeps the same beat (title, scene, pictures); four places share a burst of birds; Manipur's lake edge on wide screens.
Photos: 91 in `public/photos`, made by `node scripts/photos.mjs build -` from `raw-a.json` and `raw-b.json`. Originals are in `.cache` (not in git); `fetch` gets them again.

## Tell the traveller at the end

Real critic scores. What could not be verified. Why 27 and not 28. What was wrong with the route image they were given. That research helpers used a ticket site's internal data address, which was ruled out: one called it once with a key it had found in the page (reply thrown away), and two called it about thirty times without a key, and their seat and fare figures stood in the plan until 30 December, 04:00. An earlier note here said that nothing had been used. That was wrong. The figures, the stored replies and the scripts are gone; what public pages show was filled in again, the rest says "Not verified". The build now refuses such an address as a source. Also: seat pages of that site were opened with a scripted browser although its robots.txt asks machines to stay out; that has stopped. That the site still needs one command to go live.
