// Reads the times of every train in the plan from the railway's own public page (NTES, "Train Schedule"),
// each on the date it starts, and keeps them in private/plan/ntes.json. The pack is not built if a train disagrees.
// One slow, polite reader. Usage: node scripts/trains.mjs            only what is missing
//                                 node scripts/trains.mjs --again    read all of them again
import fs from 'node:fs'
import { chromium } from '@playwright/test'

const FILE = 'private/plan/ntes.json'
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const trip = JSON.parse(fs.readFileSync('private/trip.json', 'utf8'))
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}
const again = process.argv.includes('--again')
const keys = new Set(
  trip.legs.flatMap((l) =>
    [l.primary, ...l.planB].filter((o) => o.mode === 'train' && o.number).map((o) => `${o.number} ${o.book?.originDate ?? l.date}`),
  ),
)
function parse(text) {
  const stops = {}
  for (const m of text.matchAll(/\n([A-Z]{1,5})(?:\s[^\t\n]*)?\t(\d)\t(SRC|\d\d:\d\d)\n(DSTN|\d\d:\d\d)/g))
    stops[m[1]] ??= [Number(m[2]), m[3], m[4]]
  return { runs: text.match(/Days of Run:\s*([^\t\n]+)/)?.[1]?.trim() ?? null, stops }
}
const todo = [...keys].filter((k) => again || !old[k])
if (todo.length) {
  const b = await chromium.launch()
  const p = await b.newPage()
  p.on('dialog', (d) => d.accept())
  const home = () =>
    p.goto('https://enquiry.indianrail.gov.in/mntes/', { waitUntil: 'domcontentloaded', timeout: 30_000 }).then(() => p.waitForTimeout(700))
  await home()
  for (const k of todo) {
    const [n, iso] = k.split(' ')
    const [y, m, d] = iso.split('-')
    const day = `${d}-${MONTHS[m - 1]}-${y}`
    try {
      await p.evaluate("onMainMenu('trainSchedule','')")
      await p.waitForSelector('#trainNo', { timeout: 12_000 })
      await p.waitForTimeout(250)
      await p.fill('#trainNo', n)
      await p.evaluate("showTrainSchedule('B')")
      await p.waitForSelector('#mdatepick', { timeout: 9000 })
      await p.waitForTimeout(250)
      await p.evaluate((v) => {
        document.querySelector('#mdatepick').value = v
      }, day)
      await p.evaluate("showTrainSchedule('B')")
      await p.waitForTimeout(1500)
      // The page falls back to another date when it has none for this one. Then it is not an answer.
      const shown = await p.$eval('#mdatepick', (e) => e.value)
      const got = parse(await p.innerText('body'))
      if (!Object.keys(got.stops).length) throw new Error(`no stops for ${day}`)
      // Some trains have only a standing timetable, valid from the day it shows. It counts if it is in force by then.
      const [sd, sm, sy] = shown.split('-')
      const from = `${sy}-${String(MONTHS.indexOf(sm) + 1).padStart(2, '0')}-${sd}`
      if (shown !== day && !(from <= iso)) throw new Error(`the page answers for ${shown}, not ${day}`)
      old[k] = { readOn: new Date().toISOString().slice(0, 10), ...(shown === day ? {} : { standing: from }), ...got }
      console.log('read', k)
    } catch (e) {
      console.log('NOT READ', k, String(e.message).split('\n')[0].slice(0, 90))
      await home().catch(() => {})
    }
    fs.writeFileSync(FILE, JSON.stringify(old))
  }
  await b.close()
}
console.log(`${[...keys].filter((k) => old[k]).length} of ${keys.size} trains have a time from the railway`)
