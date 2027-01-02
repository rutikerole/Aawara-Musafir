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
9. **The live site is built from git, but the trip is not in git.** `npm run golive` uploads the sealed file from the laptop; a build from a push takes it over from the live site, and stops if it cannot, so a push never takes the trip away.
10. **27 states, not 28.** Manipur is out because it is not safe for one person travelling alone right now. Forcing it in would also shrink a neighbouring state to one dark evening, so it would still not be an honest 28. The app shows this on "The truth", with what the full 28 would cost.
11. **What counts as covering a state:** four waking hours outside stations and vehicles, one real place in daylight, one local meal. Crossing a state asleep does not count. Three states only just pass, and the app names them.
12. **Dropping a state rewrites the days around it.** Each cut carries its own replacement days. Before this, the app dropped a state and still told him to watch its sunrise the next morning.
13. **Every lost day has a tested answer.** The pack compiler loses each day in turn and refuses to build if no repair gets him home on time.
14. **Running days are parsed, not guessed.** "Not Tue", "daily except Tue" and "Mon-Sat" were all once read wrongly. That parser now has its own tests, because it decides which backup trains are offered.
15. **Undo takes back a whole decision,** even when that decision was several changes.
16. **Sync uses one phrase.** A hash made from it logs in; the phrase itself encrypts the backup on the phone and is never sent. The server keeps only a hash of the login, so it can store the copy but not read it. Off until a store and a key exist, and the app says so.
17. **The key in a scanned link is removed from the address bar before anything else happens.** It opens the whole plan, so it must not stay in the history.
18. **Dated or route-revealing help goes only in the sealed pack,** never in the public help file.
19. **India's boundary** was set side by side with the Survey of India's political map (13th edition, 2026) and agrees: Ladakh with Gilgit and Aksai Chin, Jammu and Kashmir with Muzaffarabad and Mirpur, all of Arunachal Pradesh, and the island groups. Eleven Lakshadweep islands, Narcondam and Barren Island are smaller than a pixel, so they are drawn as marks, as the official map does. The boundary data is credited under CC BY-SA 2.5 India and ODbL, the stricter of the licences its source names.
20. **Every state has its own framing:** how far, how high, where the camera looks and where he stands. He is tiny on the Rann, under the tower in Tamil Nadu, and seen from above on Loktak. The frame is solved from where he should stand, so he is never cut off on a narrow phone.
21. **The paper card is one sheet, both sides.** Backups that leave earlier than the main train say "Only earlier". Numbers found in one place only carry a star. Numbers we could not confirm are left out.
22. **The plan bends with the day.** A late train, a missed one, or one taken a day later moves everything after it. If the next train cannot be reached, the app stops, says so, and shows what still leaves. It never shows a train that has already gone as a way out.
23. **One ticket per leg and train, and one truth about which train it is.** "I booked this" changes the whole plan. A ticket held for another train is shown as exactly that, with "I cancelled it" and "It is really for this one".
24. **A second, separate home for everything small.** A full disk made the test browser throw the whole database away. The plan, ticket numbers, paper numbers, money, body log and journal words now also live in a second store, and climb back by themselves. Photos and files do not fit there; only a backup holds those twice, so the app asks for one in the evening after two days.
25. **One window writes a journal page at a time, the newest one.** Two windows used to overwrite each other while both said "Saved".
26. **Nothing he removes is gone until he says "Delete for good".** Cut or replaced words of 12 letters or more keep an older version; removed photos wait at the foot of the page.
27. **Photos and tickets are refused while 4 MB are still free,** so there is always room for words.
28. **The app compares the phone's clock with the server when there is signal.** A clock one day out would show the wrong day with full confidence.
29. **The app follows where he stands, not where the day ends.** The state name, the colours and the local help numbers come from the coordinates of the step he is on. On a journey, the second half belongs to where it goes.
30. **A deadline that falls inside the trip waits for its day,** then comes first.
31. **A photo file is tied to the exact address it came from.** A picture can be swapped under the same name; the old file must never pass for the new one.
32. **Captions keep off the subject.** If what matters sits low in the picture, the words go to the top. Names of places say only what the photographer's page says.
33. **Two photographs a state in the walk, all 91 in the stack of prints** (now up to three, see 37). Captions stand on his road, so number 32 no longer applies in the walk.
34. **Every state has one camera move of its own** (`move` in `src/world/shots.ts`), undone behind the photographs.
35. **A climb has a last safe hour** (`latest` on a leg). After it the app does not offer the road at all that day.
36. **Spare tickets: cancel more than 72 hours before.** Sources disagree on 48 or 72. The stricter one costs nothing.
37. **Up to three photographs a state, and the light moves while he walks.** Dusk falls, fog lifts, the moon comes up. He stops where something happens: a tree to sit under, a bridge to cross, a fire. Each event exists in one state only.
38. **The next state is built only while he stands still or a photograph fills the screen,** so the work never shows as a stutter.
39. **Nights that lie on top of each other on the map are one mark.** Touching it opens them. "Today" shows the day, and one more touch shows the streets.
40. **Unknown addresses answer 404** and still show the burnt match with a way back.
41. **The railway's own page wins over every ticket site.** Where they differ, the plan uses the railway's time and says so.
42. **An unknown time never passes by itself.** The app keeps asking until he types it in or says he is there.
43. **A waitlisted ticket is not a ticket.** From ten hours before, the first screen says "Do not board yet" until he confirms CNF or RAC.
44. **When he is ill, choices that mean travelling the same day go last** and say so.
45. **Tonight's bed is on the first screen,** in one line under the headline.
46. **Stay in the berth.** Where a train runs on to the next stop, the ticket is bought through and nobody gets off half asleep to change.
47. **Two arrival times where they differ:** the one on paper and the one of the last days ("lately"). The plan is built on the second.
48. **Late corrections are a layer of their own.** They sit on top of the plan, are applied in order, and one that matches nothing stops the build.
49. **The first half hour of a booking window comes before everything** except a train that is about to leave. Then the train that leaves first.
50. **The trip is lived by a script** (`scripts/live-trip.mjs`): every step of every day on phone and desktop, every page, every button, the journal written without signal and the tab killed.
51. **The local history was rewritten once,** before it was ever shared, to take real days beside real states out of old tests.
52. **The best way out comes first by what it does to the rest of the trip,** not by the clock: a ticket he already holds, then what keeps every state, then what is not full.
53. **A missed second train starts from the town of the change.** Only what leaves from there is offered, and what he types in counts.
54. **Another station is a step.** If the chosen way starts or ends more than 2.5 km away, the app says so, how far, and when to go. Distances are straight lines and say so.
55. **Whoever comes in between 22:00 and 07:00 sleeps first,** up to eight hours, if at least two are left before the next ride. What was planned for that time is dropped, not moved. Whoever slept in a night bus is not sent to bed.
56. **Commits are gated by exit codes,** never by reading the output.
57. **A source is a page a person can open.** Internal data addresses of websites are not sources, even without a key. The build refuses them. Seats that no public page confirms say "Not verified", rank behind the others and are never called the best way.
58. **Back closes what lies on top,** one thing at a time, everywhere. A state picked from the box is one step on the way back.
59. **A slow line gets the match first, then the print, then the walk.** Each state strikes its own match and its print opens out of the flame. The buttons work before the 3D is there.
60. **A photograph finishes.** If the hand rests while one opens, it opens all the way or closes. It always stands above its caption, and on a laptop no button lies on it.
61. **Only an hour that somebody else set is a deadline** ("by"). All others are an order ("about"), and ten minutes late keeps its place in the line.
62. **The app is a printed world too.** Today's state stands behind the first screen in the same 3D as the website, the answers lie on it as paper slips and tickets. He walks on with every step that is done, and crosses the border when a new state begins. The words and buttons come first, the land follows.
63. **The land holds still when nobody touches the phone,** after about 20 seconds, and is not drawn at all on the map or behind lists. A weak phone, reduced motion or data saving keeps the flat print.
64. **Five tabs and Help.** Now, Map, Record, Journal, Box. The road, the tickets and the log are one tap from the first screen.
65. **On a laptop the land fills the window** and the app is a sheet of paper on its right side.
66. **The website has one bright button:** "Start my trip", or "Open my trip" where a trip is on the device. It leads to two doors: a new journey, or a trip he already has.
67. **The shelf is a database of its own.** Photos and reels for the record, and journeys he makes himself, can never touch the trip or the journal.
68. **The record page says first what will probably not work:** the known record books want to be asked before, and 27 states are 27.
69. **"Leave tonight" is offered only when a night ride keeps the next days whole,** gives at least three hours in the town, and no ticket is saved yet.
70. **The name is Aawara Musafir** since 31 December, on the website, the app, the icon and the share picture. The database on the phone keeps its old internal name, so nothing saved is lost.
71. **Between website and app the picture burns.** The finger lights the old page and the new one stands behind the hole. A browser that cannot do it, reduced motion and "still" simply go there. Nothing waits for the fire.
72. **Every day begins with the front of its matchbox,** once, for under three seconds. It never covers the headline, goes at a touch, and does not come when something is urgent.
73. **The light in the app is the light outside.** It follows the height of the sun at that place. At night he carries a lamp and the land around it is dark. Tilting the phone moves the view a little.
74. **He crosses the border on foot, and quickly.** Two seconds, so that the land on the screen is the state in the headline.
75. **An unbooked bus or flight within a day is the headline,** not "You are free". On its page the seller of the ride he chose comes first; the first choice he gave up is not mentioned again.
76. **His ticket wins over the list.** The stop and the hour he types from it are used everywhere: be there, leave, map search. An hour more than four hours off is taken for a slip.
77. **The app cannot ring and says so.** The calendar file has a wake-up for every night on board.
78. **Travel takes days in a journey he makes himself,** a night train between two places none. "8 states from Mumbai" picks the nearest ones and says so. Places it does not know are named.
79. **One library for the record.** Every photo and reel counts towards the 28, whichever journey it was taken on, and stays when the journey is deleted. The trip file keeps its own count, because a claim is about one journey.
80. **A struck match stays on the screen** until he taps on. That moment is what the record is for.
81. **The first day follows what he said,** that he leaves at night. The plan itself starts with the night ride, and the day train is one of the other ways. He has nothing to switch.
82. **The seat comes before the sight.** While tonight's ride is not booked, that is the headline, and the meal or the walk stands behind it as "Then". Only a ride, a way to it and sleep go first. "I buy it there" ends it.
83. **A bus is known by its operator and its minute** when a new plan words its name otherwise, so a ride he chose and its ticket always stay with it.
84. **What is not said stays open.** The app never fills in a start, a date or a budget he did not name; it shows an empty chip to tap. A place he does not want stands there struck out, and one tap allows it again.
85. **Fourteen hours is the line.** From one evening to the next morning a ride costs no day. What is longer takes the day after it too.
86. **No release without the way back.** The upgrade test goes to the new version and back to the old one, so the databases that hold his things keep their shape. New things get a database of their own.
87. **One table for every change.** The big trip and his own journeys are changed on the same map, by touch, by words or by voice. Until "Save the new plan" nothing is written, and before that he sees the days that move, the states he loses, the bookings that break and what to look up again.
88. **A booked ticket is a nail.** The plan bends around it. Only he can pull it out, and the app says which one holds.
89. **Every save can be taken back,** the last one with one tap, older ones from the history. The history has a database of its own, and keeps what he wrote down since.
90. **Each journey has a box of its own:** tickets, money, lists, journal, in a separate database, with the same screens as the big trip. Nothing of one journey can appear in another. Deleting puts the box aside for 30 days.
91. **A ride says for which day it was looked up.** If a change moves it, the hour stays on the page with the words "written for", and it goes on the list to look up again. The app never pretends that a train runs on another day.
92. **Ask answers from the phone first.** Online only when he taps, after seeing every word that would leave. An answer from outside carries its source and its time, or says that it does not know. What it suggests is read again by the app's own rules and ends as a button.
93. **Not sure is an answer.** If two meanings are near, Ask shows the likely questions as buttons and does not pick one. Danger comes before everything else and always shows 112.
94. **A picture is read on the phone.** Numbers that belong to a person are black before he even sees the preview, and what is sent is exactly the preview: new pixels, without place or time of the camera. Text in a picture is never an order.
95. **The trip itself is the key to the server.** A mark made from the private plan; the server knows only its hash. No account, no password, and nobody without the plan can spend the money.
96. **Two dollars and thirty questions a day,** reserved before each question is sent, six a minute. No second model is tried when the first one fails, because the reserve counts one call.
97. **Claude Opus 5.6 reads and answers.** A wrong platform costs more than a few cents. `--model=sonnet` in `scripts/ask-on.mjs` halves the price.
98. **The part that reads pictures comes early,** about 7 MB, the first time Ask is open with a network, because the first picture may be the one without signal. Not with data saving.
99. **Seven things at the bottom, Ask in the middle.** It took the raised place from Record, because it is the one he needs without looking.
100. **A new trip file asks before it replaces his own changes.**
101. **"Undo last" takes back what was last.** A small step or a whole new plan, whichever came later. Never everything at once.
102. **One ride can hold several papers.** A cancelled slip, a second seat on the waiting list: each is kept, and the best one counts. A paper never wipes another.
103. **Nothing that was read goes along with a picture.** Only the picture with its black bars leaves the phone. Words beside it would carry what he had just rubbed out.
104. **Two hours on two papers is a question.** If the ticket says another hour than the timetable, he picks. The app does not choose.
105. **A room is good for its nights only.** A longer stay asks for the next night with one button (`goodFor` in `held.ts`), and Now, the map and Ask share that rule.
106. **A place nobody knows may go in all the same.** It carries its town in its name, "Sethan (near Manali)", and the app says that it knows neither the way nor the hours.
107. **No rails, no train.** Between two places in the hills the ride is a bus, and a longer one says where no station or airport is known. Over a pass there is nothing "to see nearby".
108. **Half a change is kept,** until it is saved or thrown away. A wish tapped on another page begins anew, so two taps there are not two days.
109. **The map gives way to the thumb.** Over empty land a finger scrolls the page. On a match it pulls. The fire is at the foot of the screen, where no town can lie under it.
110. **The hour on his ticket moves the day, not only the ticket page.** Also for the ride the plan was written with, and for a flight whose hour nobody knew. When it lands stays unknown.
111. **Two flights on one paper are never certain.** I read the first one and ask him to check.
112. **The app must not be trusted to notice an emergency in a typed sentence.** It tries, and it misses some. So the Help button stands on every screen.
113. **A backup takes no number away.** Two numbers for one paper, or two hotels for one night, both stay in sight, and he picks. Before, the later one won in silence.
114. **The packed record comes back.** The same button opens it. Every file is counted again, and one that does not match its seal stays out.
115. **The wrong button opens the right thing.** A backup given to "Load my trip file" goes to the backup.
116. **A list of dates is read by its rides.** The first ride starts at home, the last one may end there, and a station next door to the goal is no stop.
117. **When something has gone wrong, a sure wrong answer is the worst one.** Ask answers trouble only if the topic is beyond doubt. Otherwise it shows the same few ways out: my ride, my bed, change the plan, help.
118. **Whoever builds the answers does not write the exam.** New questions come from somebody who has not seen the code, and somebody else judges them.
119. **No identity card leaves the phone,** not even blacked out.
120. **A picture of a state that is not counted any more stays in sight,** and goes into the packed proof. What was taken never disappears because a plan changed.
121. **A guess carries its label.** Ask gives its best answer as "If you mean …: …", so a wrong guess is seen at once. Never a guess: yes or no, a sum, "you need no permit".
122. **Ask learns from examples.** An independent exam of 150 new questions gave 38 right, 38 useful questions back, 55 useless ones, 19 wrong. More rules by hand do not cure that. A small classifier, trained from thousands of written sentences and kept on the phone, helps the rules to choose.

123. **An unknown place is named, never dropped.** A new plan says "I do not know X, so it is not in the list", also in Hindi, Marathi and from a file, and that the hours of a list are not taken over. 64 towns were added, with places from Wikipedia, Wikidata and OpenStreetMap. Short names that are one letter from a daily word (Chail, Jalna, Akola) count only when they are spelt exactly.
124. **The reader of pictures comes before it is needed:** half a minute after the app is open on a good line, about 5 MB, never on data saver or 2G. "Keep it safe" says whether it is there.
125. **Nothing that could not be read is called "not on it".** The only day and hour on a ticket in other letters are offered with "Look at this".
126. **A ticket hangs on the ride that is on the road.** The trip file also keeps the rides of shortcuts nobody took. After an undo a ticket goes back to the same train or flight on the road, or the app would call a good ticket "not in your plan".
127. **Only states that count are counted,** in Ask, on the map and at the end. Those where the time was too short are named beside it.
