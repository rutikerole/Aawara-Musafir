# Lessons

Read this before every round of work.

- **A passing build says nothing about what a tired person sees.** Reading the real trip on a phone-sized screen found a pilgrim note for the wrong end of the country, grey text on red, and "Not confirmed" printed beside "sleep". No test had complained.
- **Test the address bar.** The scan link worked perfectly and left the key to the whole plan in the browser history. The router ignored the part after `#`.
- **A test can pass without testing.** The "all 28 days" test once checked the screen before the clock had moved. It now waits for the right day number and counts how many different screens it saw.
- **If a test and the code disagree, first ask which one is right.** Twice it was the test (wrong button name, wrong expectation). Twice it was the code. Never loosen a test just to get past it.
- **Words like "not Tue" are data.** A small text parser chose which trains to offer, and it was wrong in three ways. Anything that can strand him gets its own tests.
- **When one day changes, look at the days beside it.** Dropping a state or a train leaves meals, sunrises and check-outs behind.
- **Researchers write for researchers.** "ixigo prints 09:30" is not an instruction. Everything he reads is rewritten for 4 am.
- **Look for private words by machine, every time.** `node scripts/leaks.mjs` searches the build, the tracked files and the whole history. Run it before every commit.
- **One Playwright run at a time.** Two at once fight over port 4173, unless the servers are already up.
- **Look at the scenes in grey, side by side.** In colour the 28 states looked different. In grey it was one camera, 28 times. Each place now has its own framing in `src/world/shots.ts`.
- **Check the camera before the scene.** The quick photo tool shot before the last ink had printed, so it showed a gold roof that no visitor would ever see. Wait for the finished print.
- **A paper card is a screen too.** It listed backup trains that leave before the one just missed, and dropped the warning beside an uncertain number.
- **Break the day, not just the code.** A tester who missed trains, changed trains and filled the disk found in two hours what 95 passing tests had not: the rescue button offered tomorrow's train. Now a test breaks every leg of the real trip in turn.
- **Check that a test can fail.** The old "phone is full" test used a browser switch that did nothing. It had always passed, and it had never tested anything.
- **Two screens, one truth.** Whenever the same fact is stored twice (the booked train and the planned train), some day they will disagree. Store it once.
- **"Saved" must be true of the thing on the screen.** A box drawn before the rescued number arrived stayed empty, and typing there would have wiped it. Boxes now follow the saved value until they are touched.
- **Run the hard tests on a busy machine, several times.** That empty box only showed up when everything ran at once.
- **An error screen must sit outside the part that can break.** The first one was inside it.
- **Look at the corner of the screen too.** Every headline was right while the small label beside it named the wrong state, and the local ambulance number hung on that label.
- **Check all crops on one sheet.** Drawing 91 photos in both shapes with their caption boxes took seconds and showed eight hidden subjects that single screens had not.
- **Measure before fixing.** A reported slow page turned out to be the way it was measured. The fix was thrown away.
- **Ask where he lands, not only when.** Every backup had a time. Some ended in another city, and the plan went on as if they did not. A test now takes every way out of the real trip and checks that no later step stands in a town he is not in. It found eleven cases on its first run that a careful critic had missed.
- **Names carry facts.** Four options called "next morning" were filed on the wrong day. A test now compares the words with the date.
- **Do not take the hero away.** Full-screen photographs hid the walker for half of his own walk. Now the real place opens behind him and he walks on in front of it. The words moved from the picture to his road.
- **Follow the money.** A ticket for a dropped day vanished with the day. What costs money stays on screen until he says it is settled.
- **Ask one question everywhere: where is he really?** The headline, the bed, the map and the paper each worked it out alone, and after one missed train they disagreed. Now one function answers, and every screen asks it.
- **Try every combination, not the ones you think of.** A simulator misses each journey, takes each way out, adds illness and skips, and checks every step against where he stands. It found dozens of wrong steps after two careful critics had finished.
- **Say "I do not know yet".** A guessed time looks exactly like a real one at 4 am. If a time is not known, the app asks for it and shows nothing that depends on it.
- **When an edit script fails, nothing was applied.** Read its output before believing the test run below it.
- **Measure the figure, not everything tied to him.** The check for words over the walker measured his invisible line and his hidden boat as well, and failed where nothing was wrong. The fix was in the measuring, and the measure still had to pass on every screen size.
- **The same name can hold another picture.** The offline worker kept pictures by name only, so a redrawn one would never have reached a phone. Kept files now carry a mark made from their content.
- **Judge a moving scene from many moments.** One still per state hid steps that looked like organ pipes and trees that looked like elephants.
