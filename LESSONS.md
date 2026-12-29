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
