// Lives the trip in a real browser, day by day, against a finished build: every step of every day, every page, every button,
// and at night a journal page written with no signal, the tab killed and opened again.
// node scripts/live-trip.mjs --port 5300 [--pack private/trip.json] [--days 0-30] [--device phone|desk] [--press 1] [--out file.json]
// Day 0 is the day before leaving, the last one is the day after coming home.
import fs from 'node:fs'
import { chromium } from '@playwright/test'

const val = (n, d) => {
  const i = process.argv.indexOf(`--${n}`)
  return i < 0 ? d : process.argv[i + 1]
}
const packFile = val('pack', 'private/trip.json')
const pack = JSON.parse(fs.readFileSync(packFile, 'utf8'))
const base = `http://localhost:${val('port', '5300')}`
const phone = val('device', 'phone') === 'phone'
const press = val('press', '0') === '1'
const [from, to = from] = val('days', '0-30').split('-').map(Number)
const PAGES = [
  'map',
  'plan',
  'truth',
  'fix',
  'tickets',
  'journal',
  'body',
  'money',
  'lists',
  'permits',
  'more',
  'keep',
  'paper',
  'help',
  'papers',
  'rules',
]

const plus = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const at = (date, time) => new Date(`${date}T${time}:00+05:30`)
const after = (hhmm, m) => {
  const t = Math.min(1439, +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) + m)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 860 },
  isMobile: phone,
  hasTouch: phone,
  timezoneId: 'Asia/Kolkata',
  permissions: ['geolocation'],
  geolocation: { latitude: 18.52, longitude: 73.87 },
})
await context.addInitScript(() => {
  Object.assign(navigator, { getBattery: async () => ({ level: 1, charging: true }) })
  window.print = () => {}
})
await context.route(/^https?:\/\/(?!localhost)/, (r) => r.abort())
let errors = []
let where = ''
const watch = (p) => {
  p.on('pageerror', (e) => errors.push(`${where}: uncaught ${e.message.slice(0, 200)}`))
  p.on(
    'console',
    (m) => m.type() === 'error' && !/ERR_FAILED|ERR_INTERNET/.test(m.text()) && errors.push(`${where}: ${m.text().slice(0, 200)}`),
  )
  p.on('dialog', (d) => d.accept().catch(() => {}))
}
context.on('page', watch)
let page = await context.newPage()

/** A button may load the page anew. It has two seconds to be back. Empty after that is a fault. */
const look = async () => {
  await page
    .waitForFunction(() => (document.querySelector('main')?.innerText ?? '').trim().length >= 30, null, { timeout: 2000 })
    .catch(() => {})
  return read()
}
/** Everything a careful reader would stumble over, on whatever page is open. */
const read = () =>
  page.evaluate((small) => {
    const bad = []
    const main = document.querySelector('main') ?? document.body
    const text = main.innerText
    if (text.trim().length < 30) bad.push('the page is empty')
    const junk = text.match(/.{0,30}(undefined|NaN|Invalid Date|\[object|Infinity|\bnull\b|\{d\d+\}).{0,20}/)
    if (junk) bad.push(`broken text: "${junk[0]}"`)
    if (document.documentElement.scrollWidth > innerWidth + 1)
      bad.push(`wider than the screen by ${document.documentElement.scrollWidth - innerWidth}px`)
    if (/(^|\D)1 (things|days|hours|ways|pages|photos|states|entries|nights)\b/.test(text))
      bad.push(`"${text.match(/(^|\D)1 (things|days|hours|ways|pages|photos|states|entries|nights)\b/)[0]}"`)
    for (const e of main.querySelectorAll('button, a.btn, summary, input:not([type=file]), select, textarea')) {
      const r = e.getBoundingClientRect()
      if (!r.width || !e.checkVisibility?.()) continue
      if (small && r.height < 30 && e.type !== 'checkbox' && !e.closest('p'))
        bad.push(`too small for a thumb (${Math.round(r.height)}px): ${(e.innerText || e.ariaLabel || e.name || e.className).slice(0, 40)}`)
      if (!(e.innerText || e.value || e.ariaLabel || e.title || e.placeholder || e.labels?.[0]?.innerText || '').trim())
        bad.push(`has no name: ${e.outerHTML.slice(0, 80)}`)
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === 'hidden' && !/INPUT|TEXTAREA|SELECT/.test(e.tagName))
        bad.push(`cut off: ${e.innerText.slice(0, 40)}`)
    }
    return { bad, h: main.querySelector('h1, h2')?.innerText.replace(/\s+/g, ' ') ?? '', text }
  }, phone)
const go = async (path) => {
  where = `${where.split(' @')[0]} @${path}`
  await page.goto(base + path, { waitUntil: 'commit' })
  await page.waitForSelector('main, h1', { timeout: 8000 })
  await page.waitForTimeout(60)
  return look()
}
/** As if he had tapped a link: the app stays open, only the page changes. */
const turn = async (path) => {
  where = `${where.split(' @')[0]} @${path}`
  await page.evaluate((p) => {
    history.pushState(null, '', p)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(90)
  return look()
}
const plain = (x) =>
  x
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const sameThing = (step, says) =>
  plain(step).startsWith(plain(says).slice(0, 24)) ||
  plain(says).startsWith(plain(step).slice(0, 24)) ||
  /^(On the way to|Change in|On to|Sleep|In .* until|Nearly home|Alarm)/.test(says)
/** Everything decided, ticked and booked is taken back. What he wrote stays. */
const freshPlan = () =>
  page.evaluate(
    () =>
      new Promise((ok, no) => {
        const open = indexedDB.open('aawara')
        open.onerror = () => no(open.error)
        open.onsuccess = () => {
          const t = open.result.transaction(['kv', 'checks', 'tickets', 'body'], 'readwrite')
          for (const k of ['ops', 'opsAt', 'opsPast', 'beds', 'unticked']) t.objectStore('kv').delete(k)
          t.objectStore('checks').clear()
          t.objectStore('tickets').clear()
          // "I am ill" was pressed too, and it holds until he says that he is well again.
          t.objectStore('body').clear()
          t.oncomplete = () => {
            open.result.close()
            ok()
          }
          t.onerror = () => no(t.error)
        }
      }),
  )
page.setDefaultTimeout(8000)
const start = pack.startDate
await page.clock.setSystemTime(at(plus(start, from - 1), '06:50'))
await page.goto(`${base}/go`)
await page.setInputFiles('input[type=file] >> nth=0', {
  name: 'trip.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(pack)),
})
await page.waitForSelector('.tabs')
await page.evaluate(async () => {
  await navigator.serviceWorker.ready
  for (let i = 0; i < 150; i++) {
    const k = (await caches.keys()).find((x) => x.startsWith('core-'))
    if (navigator.serviceWorker.controller && k && (await (await caches.open(k)).keys()).length > 10) return
    await new Promise((r) => setTimeout(r, 100))
  }
})

const days = []
for (let n = from; n <= to; n++) {
  const date = plus(start, n - 1)
  const d = pack.days.find((x) => x.date === date)
  const out = { day: n, date, title: d?.title ?? (n < 1 ? 'The day before' : 'The day after'), steps: [], pages: 0, pressed: 0, faults: [] }
  errors = []
  const fault = (list, w) => out.faults.push(...list.map((x) => `${w}: ${x}`))

  // Yesterday every button was pressed, also "Skip this state". Today starts from the plan again. The journal stays.
  if (press) await freshPlan()

  // 1. Every step of the day, a minute after it begins.
  for (const t of d?.timeline ?? [{ at: '07:30' }, { at: '13:00' }, { at: '18:30' }]) {
    const time = after(t.at, 1)
    where = `day ${n} ${time}`
    await page.clock.setSystemTime(at(date, time))
    const seen = await go('/go')
    fault(seen.bad, `${time} /go`)
    const rows = seen.text.match(/\nNext\n([^\n]+)\n[^\n]*\n*Sleep\n(?:tonight\n)?([^\n]+)\n[^\n]*\n*Book\n([^\n]+)/)
    out.steps.push({ time, plan: t.text, says: seen.h, next: rows?.[1], sleep: rows?.[2], book: rows?.[3] })
    // The headline is the step itself, or what follows from it on the way. "Rest day" on a day of travel means this is no longer the plan.
    if (d && !sameThing(t.text, seen.h))
      fault([`the plan says "${t.text.slice(0, 60)}", the screen says "${seen.h.slice(0, 60)}"`], `${time} /go`)
    if (d && !rows) fault(['the first screen does not show next, sleep and book'], `${time} /go`)
  }

  // 2. Every page, once, in the middle of the day.
  await page.clock.setSystemTime(at(date, '15:30'))
  for (const p of [...PAGES, ...(d ? [`plan/${n}`] : [])]) {
    where = `day ${n} 15:30`
    fault((await (out.pages ? turn : go)(`/${p}`)).bad, `/${p}`)
    out.pages++
  }

  // 3. Every button and link on every page. Each one starts from a fresh page, so that one press cannot hide another.
  if (press)
    for (const p of ['go', ...PAGES, `plan/${Math.max(1, Math.min(n, 29))}`]) {
      where = `day ${n} press`
      await go(`/${p}`)
      const count = await page.locator('main :is(button, summary, a[href], input[type=checkbox])').count()
      for (let i = 0; i < Math.min(count, 45); i++) {
        const one = page.locator('main :is(button, summary, a[href], input[type=checkbox])').nth(i)
        if (!(await one.isVisible().catch(() => false)) || (await one.isDisabled().catch(() => true))) continue
        const name = ((await one.innerText().catch(() => '')) || (await one.getAttribute('aria-label')) || '')
          .replace(/\s+/g, ' ')
          .slice(0, 50)
        const href = await one.getAttribute('href')
        where = `day ${n} /${p} "${name}"`
        if (href && !href.startsWith('/')) {
          if (!/^(https:\/\/|tel:[+\d]+$|sms:|mailto:|geo:|whatsapp:|#)/.test(href))
            fault([`odd address ${href.slice(0, 60)}`], `/${p} "${name}"`)
          out.pressed++
          continue
        }
        // These two empty the phone. They have their own tests.
        if (/erase|delete everything|empty this phone/i.test(name)) continue
        const hit = () => one.click({ timeout: 3000, noWaitAfter: true })
        await hit().catch(async () => {
          // The page may still have been moving after the last press. He would tap again, so this does too, on a fresh page.
          await go(`/${p}`)
          await hit().catch((e) => {
            const why = e.message.match(/[^\n]*intercepts pointer events/)?.[0].trim() ?? e.message.split('\n')[0]
            fault([`cannot be pressed: ${why.slice(0, 140)}`], `/${p} "${name}"`)
          })
        })
        await page.waitForTimeout(50)
        // Some doors lead out of the app, into the world, or start it anew. Give those a moment.
        await page.waitForFunction(() => document.body.innerText.trim().length > 30, null, { timeout: 6000 }).catch(() => {})
        fault((await look().catch(() => ({ bad: [] }))).bad, `/${p} after "${name}"`)
        if (!(await page.locator('.tabs').count())) await go(`/${p}`)
        out.pressed++
        // Away and back: the page starts anew, without waiting for the whole app.
        await turn(p === 'more' ? '/go' : '/more')
        await turn(`/${p}`)
      }
    }

  // 4. Water, food and sleep in two taps, and the evening's page with no signal. Then the tab dies.
  const words = `Day ${n}. Tea at the platform, ${date}.`
  await page.clock.setSystemTime(at(date, '21:40'))
  where = `day ${n} 21:40`
  await go('/go')
  await context.setOffline(true)
  await go(`/journal/${date}`)
  await page
    .locator('textarea')
    .first()
    .fill(words, { timeout: 3000 })
    .catch((e) => fault([e.message.split('\n')[0]], '/journal'))
  await page.waitForTimeout(500)
  await page.close({ runBeforeUnload: false })
  page = await context.newPage()
  await page.clock.setSystemTime(at(date, '21:55'))
  await go(`/journal/${date}`)
  await page.waitForTimeout(250)
  const kept =
    (await page
      .locator('textarea')
      .first()
      .inputValue({ timeout: 3000 })
      .catch(() => '')) === words
  if (!kept) fault(['the words written with no signal are gone after the tab was killed'], '/journal')
  out.journal = kept
  await context.setOffline(false)
  out.faults.push(...new Set(errors))
  out.faults = [...new Set(out.faults)]
  days.push(out)
  console.log(
    `day ${n} ${date}: ${out.steps.length} steps, ${out.pages} pages, ${out.pressed} presses, journal ${kept ? 'kept' : 'LOST'}, ${out.faults.length} faults`,
  )
  for (const f of out.faults) console.log('  ', f.slice(0, 220))
}
await browser.close()
if (val('out')) fs.writeFileSync(val('out'), JSON.stringify(days, null, 1))
// A run that lived nothing has proved nothing.
if (days.length !== to - from + 1 || days.some((d) => !d.steps.length || !d.journal || (val('press') && !d.pressed))) {
  console.log(`NOT LIVED: ${days.length} of ${to - from + 1} days, or a day without steps, journal or presses`)
  process.exit(1)
}
const all = days.flatMap((d) => d.faults.map((f) => `day ${d.day} ${f}`))
console.log(`FAULTS ${all.length}`)
process.exit(all.length ? 1 : 0)
