import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { PORT } from '../../playwright.config'
import type { fixture } from '../fixture'
import { airplane, expect, open, readyOffline, test } from './kit'

/** Ask Musafir and the pictures: what he says and shows is understood on the phone, and nothing happens or leaves without his tap. */
const WHEN = '2027-01-04T11:20'
const ask = async (page: Page, text: string) => {
  await page.locator('.ask-line input[type=text]').fill(text)
  await page.keyboard.press('Enter')
}
const say = (page: Page) => page.locator('.a-card .a-say').first()
const act = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const all = (page: Page, store: string) =>
  page.evaluate(
    (s) =>
      new Promise<Record<string, unknown>[]>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const q = r.result.transaction(s).objectStore(s).getAll()
          q.onsuccess = () => {
            r.result.close()
            ok(q.result)
          }
        }
      }),
    store,
  )
const days = async (page: Page) =>
  ((await all(page, 'kv')).find((x) => x.k === 'pack') as { v: ReturnType<typeof fixture> }).v.days.map((d) => `${d.date} ${d.title}`)
const paper = async (lines: [x: number, y: number, size: number, text: string][], w = 1000, h = 900) => ({
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  buffer: await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#fff"/>${lines
        .map(([x, y, s, t]) => `<text x="${x}" y="${y}" font-size="${s}" font-family="Arial">${t}</text>`)
        .join('')}</svg>`,
    ),
  )
    .jpeg({ quality: 90 })
    .toBuffer(),
})
const ticket = (date: string) =>
  paper([
    [300, 70, 34, 'Electronic Reservation Slip (ERS)'],
    [60, 160, 30, 'PNR: 8524163970'],
    [60, 220, 30, 'Train No./Name: 90007 / TEST EXPRESS 7'],
    [60, 280, 30, `Date of Journey: ${date}`],
    [60, 340, 30, 'Departure: 14:00   Arrival: 20:00'],
    [60, 400, 30, 'Class: SLEEPER (SL)'],
    [60, 460, 30, 'Booking Status: CNF/S4/23/LB'],
    [60, 520, 30, 'Current Status: CNF/S4/23/LB'],
    [60, 580, 30, 'Total Fare: Rs. 485.00'],
    [60, 640, 30, 'Mobile: 9812345670'],
  ])
const show = (page: Page, f: Awaited<ReturnType<typeof paper>>) => page.locator('.ask-line input[type=file]').setInputFiles(f)

test('every screen has the one box, and it answers from the phone without signal', async ({ page, context }) => {
  await open(page, WHEN)
  await readyOffline(page)
  await airplane(context)
  for (const from of ['Map', 'Record', 'Journal', 'Box', 'Help']) {
    await page.locator('.tabs a', { hasText: from }).click()
    await expect(page.locator('.tabs a', { hasText: 'Ask' })).toBeVisible()
  }
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'when does my train leave')
  await expect(say(page)).toContainText('14:00')
  await ask(page, 'is my train late today?')
  await expect(say(page)).toContainText(/cannot|do not know/i)
  await expect(act(page, 'Look it up online')).toHaveCount(0)
  await ask(page, 'someone is following me')
  await expect(page.locator('.a-card a[href="tel:112"]').first()).toBeVisible()
})

test('a wish is only carried to the map: nothing changes before he saves it there', async ({ page }) => {
  await open(page, WHEN)
  const before = await days(page)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'I am ill, stay here one more day')
  await expect(page).toHaveURL(/\/change$/)
  await expect(page.getByRole('button', { name: 'Look and save' })).toBeVisible()
  expect(await days(page)).toEqual(before)
  await page.getByRole('button', { name: 'Look and save' }).click()
  await page.getByRole('button', { name: 'Save the new plan' }).click()
  await expect(page.locator('.toast')).toContainText('Saved')
  expect(await days(page)).not.toEqual(before)
})

test('a late train, told in words, moves its hour only after his tap', async ({ page }) => {
  await open(page, WHEN)
  const ops = async () => JSON.stringify((await all(page, 'kv')).find((x) => x.k === 'ops') ?? '')
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'my train is 2 hours late')
  await expect(say(page)).toContainText('16:00')
  expect(await ops()).not.toContain('delay')
  await act(page, 'Count with 2 hours').click()
  await expect.poll(ops).toContain('"mins":120')
  await page.locator('.tabs a', { hasText: 'Now' }).click()
  await expect(page.getByText('16:00').first()).toBeVisible()
})

test('money is written down after one tap, and one tap takes it back', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'chai and samosa 60 rs')
  expect(await all(page, 'money')).toHaveLength(0)
  await act(page, /Write down/).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await all(page, 'money')).map((m) => [m.amount, m.tag])).toEqual([[60, 'Food']])
  await page.locator('.toast button').click()
  await expect.poll(async () => all(page, 'money')).toHaveLength(0)
})

test('a photo of a ticket becomes the ticket of the right ride, also without signal', async ({ page, context }) => {
  await open(page, WHEN)
  await readyOffline(page)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  const date = (await days(page)).map((d) => d.slice(0, 10).split('-').reverse().join('-'))[6] ?? ''
  // The part that reads comes by itself once Ask is open. His first picture may be the one without signal.
  await expect
    .poll(() => page.evaluate(async () => (await (await caches.open('ocr-7.0.0')).keys()).length), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(4)
  await airplane(context)
  await show(page, await ticket(date))
  await expect(page.locator('.a-kind')).toHaveText('A ticket', { timeout: 30_000 })
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('8524163970')
  await expect(page.locator('.a-fit')).toContainText('Town 7 to Town 8')
  await page.getByLabel('Coach and seat').fill('S4 24')
  await act(page, 'Keep this ticket').click()
  await expect(page).toHaveURL(/\/tickets\/T7/)
  const [row] = await all(page, 'tickets')
  expect(row).toMatchObject({ legId: 'T7', status: 'booked', pnr: '8524163970' })
  expect(JSON.stringify(row)).toContain('S4 24')
  expect(await all(page, 'files')).toHaveLength(1)
})

test('the slip of a cancelled ticket leaves the good one alone, and the price is counted once', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  const date = (await days(page)).map((d) => d.slice(0, 10).split('-').reverse().join('-'))[6] ?? ''
  await show(page, await ticket(date))
  await expect(page.getByLabel('Write ₹485 into my money')).toBeChecked({ timeout: 30_000 })
  await act(page, 'Keep this ticket').click()
  await expect(page).toHaveURL(/\/tickets\/T7/)
  expect(await all(page, 'money')).toMatchObject([{ amount: 485, tag: 'Travel' }])
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await show(
    page,
    await paper([
      [300, 70, 34, 'Ticket Cancellation Details'],
      [60, 160, 30, 'PNR: 8411122233'],
      [60, 220, 30, 'Train No./Name: 90007 / TEST EXPRESS 7'],
      [60, 280, 30, `Date of Journey: ${date}`],
      [60, 340, 30, 'Status: CANCELLED'],
      [60, 400, 30, 'Refund Amount: Rs. 365.00'],
    ]),
  )
  await expect(act(page, 'Cancelled')).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 })
  await expect(page.locator('.a-fit')).toContainText('8524163970. It stays. Only this one is cancelled.')
  await act(page, 'Keep this ticket').click()
  await expect(page).toHaveURL(/\/tickets\/T7/)
  await expect(page.locator('main')).toContainText('Cancelled: 8411122233')
  const rows = await all(page, 'tickets')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ pnr: '8524163970', status: 'booked', more: [{ pnr: '8411122233', status: 'cancelled' }] })
  expect(await all(page, 'money')).toHaveLength(1)
})

test('a ticket the plan does not know is kept all the same, and nothing else moves', async ({ page }) => {
  await open(page, WHEN)
  const before = await days(page)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await show(
    page,
    await paper([
      [300, 70, 34, 'Electronic Reservation Slip (ERS)'],
      [60, 160, 30, 'PNR: 8524163999'],
      [60, 220, 30, 'Train No./Name: 91234 / OTHER EXPRESS'],
      [60, 280, 30, 'From: NASHIK ROAD (NK)   To: BHUSAVAL JN (BSL)'],
      [60, 340, 30, 'Date of Journey: 09-01-2027'],
      [60, 400, 30, 'Current Status: CNF/S4/23/LB'],
    ]),
  )
  await act(page, 'None of these. Just keep it').click({ timeout: 30_000 })
  await expect(page).toHaveURL(/\/tickets$/)
  await expect(page.locator('section', { hasText: 'You added these yourself' })).toContainText('8524163999')
  await expect(page.locator('main')).not.toContainText('Not in your plan any more')
  expect(await days(page)).toEqual(before)
})

test('a hotel paper is kept whole for its night. One for next month is never for tonight', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  const hotel = (a: string, b: string) =>
    paper([
      [260, 80, 44, 'HOTEL SEA VIEW'],
      [60, 170, 30, 'Booking ID: HX77812'],
      [60, 230, 30, `Check-in: ${a}`],
      [60, 290, 30, `Check-out: ${b}`],
      [60, 350, 30, 'Address: 12 Beach Road, Town 6'],
      [60, 410, 30, 'Phone: 0820 2520000'],
      [60, 470, 30, 'Total: Rs. 1,450'],
    ])
  await show(page, await hotel('12 Feb 2027', '13 Feb 2027'))
  await expect(page.locator('.a-kind')).toHaveText('A hotel booking', { timeout: 30_000 })
  await expect(page.locator('.a-look .warn')).toContainText('is not a day of your plan')
  await expect(act(page, /^Sleep here/)).toHaveCount(0)
  await act(page, 'Put the picture away').click()
  await show(page, await hotel('04 Jan 2027', '05 Jan 2027'))
  await act(page, 'Sleep here on Mon 4 Jan').click({ timeout: 30_000 })
  await expect(page.locator('.toast')).toContainText('Kept for Mon 4 Jan')
  const beds = (await all(page, 'kv')).find((x) => x.k === 'beds')?.v as Record<string, { file?: string }>
  expect(Object.values(beds)).toMatchObject(
    [{ name: /sea view/i, ref: 'HX77812', price: 1450, date: '2027-01-04' }].map((x) => ({ ...x, name: expect.stringMatching(x.name) })),
  )
  expect(Object.values(beds)[0]?.file).toBeTruthy()
  expect(await all(page, 'files')).toHaveLength(1)
})

test('a ticket for another day is kept, and the map shows what it moves', async ({ page }) => {
  await open(page, WHEN)
  const before = await days(page)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await show(page, await ticket('07-01-2027'))
  await expect(page.locator('.a-fit .warn')).toContainText('The plan has this ride on', { timeout: 30_000 })
  await act(page, 'Keep the ticket, move the plan').click()
  await expect(page).toHaveURL(/\/change$/)
  await expect(page.getByRole('button', { name: 'Look and save' })).toBeVisible()
  expect(await days(page)).toEqual(before)
})

test('a bad photo says what to do, a menu is added up, a notice about my train moves its hour', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await show(page, await paper([]))
  await expect(page.locator('.a-look .lead')).toContainText('Go closer', { timeout: 30_000 })
  await act(page, 'Put the picture away').click()
  await show(
    page,
    await paper([
      [260, 90, 52, 'HOTEL ANNAPURNA'],
      [80, 200, 38, 'Veg Thali'],
      [720, 200, 38, '120'],
      [80, 270, 38, 'Masala Dosa'],
      [720, 270, 38, '80'],
      [80, 340, 38, 'Jeera Rice'],
      [720, 340, 38, '90'],
      [80, 410, 38, 'Filter Coffee'],
      [720, 410, 38, '25'],
    ]),
  )
  await page.locator('.a-menu button', { hasText: 'Masala Dosa' }).click({ timeout: 30_000 })
  await page.locator('.a-menu button', { hasText: 'Filter Coffee' }).click()
  await expect(act(page, 'Write down ₹105')).toBeVisible()
  await act(page, 'Put the picture away').click()
  await show(
    page,
    await paper([
      [330, 90, 56, 'NOTICE'],
      [60, 200, 40, 'Train No. 90005 Test Express 5'],
      [60, 260, 40, 'is running late by 3 hours.'],
    ]),
  )
  await act(page, 'My train is 3 h late').click({ timeout: 30_000 })
  await expect(page.locator('.toast')).toContainText('The plan counts with 3 h')
  const ops = (await all(page, 'kv')).find((x) => x.k === 'ops')?.v
  expect(ops).toMatchObject([{ kind: 'delay', legId: 'T5', mins: 180 }])
})

test.describe('with the online part switched on', () => {
  test.use({ baseURL: `http://localhost:${PORT + 1}` })

  test('he sees what would leave, and can say no. The answer carries its source and its time', async ({ page }) => {
    const sent: string[] = []
    page.on('request', (r) => r.url().endsWith('/api/ask') && r.method() === 'POST' && sent.push(r.postData() ?? ''))
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await ask(page, 'is my train late today?')
    const before = await say(page).innerText()
    await act(page, 'Look it up online').click()
    await expect(page.locator('dialog[open] .a-leaves')).toContainText('90005')
    await page.keyboard.press('Escape')
    expect(sent).toEqual([])
    await act(page, 'Look it up online').click()
    await page.getByRole('button', { name: /^Yes/ }).first().click()
    // What came from outside stands under the answer of the phone, and that one is still there, with its buttons.
    await expect(page.locator('.a-card .a-online .a-from')).toContainText('looked up at')
    await expect(page.locator('.a-card .a-online .a-say')).toContainText('90005')
    await expect(say(page)).toHaveText(before)
    await expect(page.locator('.a-card > .a-acts').first()).toBeVisible()
    expect(sent).toHaveLength(1)
  })

  const answered = (page: Page, body: object) =>
    page.context().route('**/api/ask', (r) => (r.request().method() === 'POST' ? r.fulfill({ json: body }) : r.continue()))
  const online = async (page: Page, q: string, yes: string | RegExp = 'Only this once') => {
    await ask(page, q)
    await act(page, 'Look it up online').click()
    await act(page, yes).click()
  }

  test('the sheet names the date and the time, and "do not ask me again" can be taken back', async ({ page }) => {
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await expect(act(page, 'Ask me first again')).toHaveCount(0)
    await ask(page, 'is my train late today?')
    await act(page, 'Look it up online').click()
    await expect(page.locator('dialog[open] .a-leaves')).toContainText('Mon 4 Jan, 11:20')
    await expect(page.locator('dialog[open]')).toContainText('What you type goes as it is, also a name or a hotel')
    await act(page, /^Yes, and do not ask/).click()
    await expect(page.locator('.a-online')).toBeVisible()
    await ask(page, 'is my train late now?')
    await act(page, 'Look it up online').click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await act(page, 'Ask me first again').click()
    await expect(act(page, 'Ask me first again')).toHaveCount(0)
    await ask(page, 'is my train late?')
    await act(page, 'Look it up online').click()
    await expect(page.locator('dialog[open] .a-leaves')).toBeVisible()
  })

  test('an http page is shown as the source, with its time', async ({ page }) => {
    await open(page, WHEN)
    await answered(page, {
      say: 'It is late.',
      known: true,
      at: Date.parse('2027-01-04T05:51:00Z'),
      sources: [{ title: 'Trains', url: 'http://example.org/t' }],
    })
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await online(page, 'is my train late today?')
    await expect(page.locator('.a-online .a-from a')).toHaveAttribute('href', 'http://example.org/t')
    await expect(page.locator('.a-online .a-from')).toHaveText('Trains, looked up at 11:21')
  })

  test('an answer without its pages, and a signal that goes, both end with a sentence', async ({ page, context }) => {
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await answered(page, { say: 'It is late.', known: true, at: 1 })
    await online(page, 'is my train late today?')
    await expect(page.locator('.a-card .a-no')).toContainText('It did not answer this time')
    await expect(page.locator('.a-card')).not.toContainText('It is late.')
    await context.unroute('**/api/ask')
    // It never answers, and then the signal goes.
    await context.route('**/api/ask', (r) => (r.request().method() === 'POST' ? undefined : r.continue()))
    await online(page, 'is my train late now?')
    await expect(page.locator('.a-busy')).toBeVisible()
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
      dispatchEvent(new Event('offline'))
    })
    await expect(page.locator('.a-busy')).toHaveCount(0)
    await expect(page.locator('.a-card .a-no')).toContainText('The signal went away before the answer came')
  })

  test('he leaves while it looks, and finds a sentence when he comes back', async ({ page, context }) => {
    await open(page, WHEN)
    await context.route('**/api/ask', (r) => (r.request().method() === 'POST' ? undefined : r.continue()))
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await online(page, 'is my train late today?')
    await expect(page.locator('.a-busy')).toBeVisible()
    await page.locator('.tabs a', { hasText: 'Map' }).click()
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await expect(page.locator('.a-card .a-no')).toContainText('You left this page before the answer came')
  })

  test('what the phone read and what he typed stays when the picture is looked at online', async ({ page }) => {
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await show(page, await ticket('06-01-2027'))
    await expect(page.locator('.a-kind')).toHaveText('A ticket', { timeout: 30_000 })
    await page.getByLabel('Coach and seat').fill('S4 24')
    await act(page, 'Look closer online').click()
    await expect(page.locator('dialog[open]')).toContainText('Mon 4 Jan, 11:20')
    await act(page, 'Send it like this').click()
    await expect(page.locator('.a-look')).toContainText('Read online at')
    await expect(page.getByLabel('PNR or booking number')).toHaveValue('8524163970')
    await expect(page.getByLabel('Coach and seat')).toHaveValue('S4 24')
    await expect(page.getByLabel('From')).toHaveValue('Pune')
    await expect(page.locator('.a-differ')).toContainText('Coach and seat: online it reads S4 23.')
  })

  test('an identity card is never offered', async ({ page }) => {
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await show(
      page,
      await paper([
        [60, 80, 36, 'भारत सरकार'],
        [360, 200, 30, 'Anil Sample'],
        [360, 270, 28, 'जन्म तिथि / DOB: 14/08/1995'],
        [360, 330, 28, 'पुरुष / MALE'],
        [360, 500, 48, '2345 6789 0123'],
      ]),
    )
    await expect(page.locator('.a-look')).toContainText('An identity card never leaves this phone', { timeout: 30_000 })
    await expect(act(page, 'Look closer online')).toHaveCount(0)
  })

  test('on a slanted and blurred ticket nothing private stays open, and the sheet does not boast', async ({ page }) => {
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    // What is private is written in red. So it can be counted, wherever the picture has been turned to.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="720"><rect width="100%" height="100%" fill="#fff"/><g font-family="Arial" font-size="30">
      <text x="60" y="80">Electronic Reservation Slip (ERS)</text><text x="60" y="150">PNR No: <tspan fill="#a00000">4512367890</tspan></text>
      <text x="520" y="150">Train No: 90417</text><text x="60" y="270">Date of Journey: 11-Feb-2027</text><text x="60" y="330">Departure: 21:10</text>
      <text x="60" y="400">Passenger Details</text><text x="60" y="450">1. <tspan fill="#a00000">Anil Sample 31</tspan> Male CNF/S4/23</text>
      <text x="60" y="520">Mobile: <tspan fill="#a00000">9000012345</tspan></text><text x="60" y="580">Total Fare: Rs. 485.00</text></g></svg>`
    const red = (sel: string) =>
      page.locator(sel).evaluate((c: HTMLCanvasElement) => {
        const d = (c.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data
        let n = 0
        for (let i = 0; i < d.length; i += 4) if ((d[i] as number) - Math.max(d[i + 1] as number, d[i + 2] as number) > 40) n++
        return n
      })
    for (const [turn, blur] of [
      [7, 0],
      [-10, 2.5],
    ] as const) {
      let b = await sharp(await sharp(Buffer.from(svg)).png().toBuffer())
        .rotate(turn, { background: '#808080' })
        .png()
        .toBuffer()
      if (blur) b = await sharp(b).blur(blur).png().toBuffer()
      await show(page, { name: `t${turn}.jpg`, mimeType: 'image/jpeg', buffer: await sharp(b).jpeg({ quality: 88 }).toBuffer() })
      await act(page, 'Look closer online').click({ timeout: 30_000 })
      await expect(page.locator('.a-blot')).toBeVisible()
      await expect.poll(() => red('.a-blot')).toBeLessThan((await red('.a-photo canvas')) * 0.05)
      if (blur) {
        await expect(page.locator('dialog[open] .lead')).toContainText('I could not read all of it')
        await expect(page.locator('dialog[open] .lead')).not.toContainText('blacked out')
        // All of it open again only if he covers it himself and says so.
        await act(page, 'Show it all, I cover it with my finger').click()
        await expect(act(page, 'Send it like this')).toBeDisabled()
        await page.locator('dialog[open] input[type=checkbox]').check()
        await expect(act(page, 'Send it like this')).toBeEnabled()
      }
      await act(page, 'No, keep it here').click()
      await act(page, 'Put the picture away').click()
    }
  })

  test('a picture is blacked out before it leaves, and only the picture he has seen is sent', async ({ page }) => {
    const sent: { photo?: { data: string }; read?: string[] }[] = []
    page.on('request', (r) => r.url().endsWith('/api/ask') && r.method() === 'POST' && sent.push(r.postDataJSON()))
    await open(page, WHEN)
    await page.locator('.tabs a', { hasText: 'Ask' }).click()
    await show(page, await ticket('06-01-2027'))
    await expect(page.locator('.a-kind')).toHaveText('A ticket', { timeout: 30_000 })
    await act(page, 'Look closer online').click()
    await expect(page.locator('.a-blot')).toBeVisible()
    await act(page, 'No, keep it here').click()
    expect(sent).toEqual([])
    await act(page, 'Look closer online').click()
    await act(page, 'Send it like this').click()
    await expect.poll(() => sent.length).toBe(1)
    const x = sent[0]
    // Nothing of what was read goes along in words, or what he rubs out would leave all the same.
    const { photo: _, ...words } = x ?? {}
    expect(x?.read ?? []).toEqual([])
    expect(JSON.stringify(words)).not.toMatch(/8524163970|9812345670|3970|5670/)
    // The dark bars lie over the numbers in the picture itself.
    const img = Buffer.from(x?.photo?.data ?? '', 'base64')
    const k = ((await sharp(img).metadata()).width ?? 0) / 1000
    /** The brightest dot in a small field. Its own picture first: sharp measures the whole file otherwise. */
    const brightest = async (left: number, top: number) => {
      const part = { left: Math.round(left * k), top: Math.round(top * k), width: Math.round(60 * k), height: Math.round(10 * k) }
      const { channels } = await sharp(await sharp(img).extract(part).toBuffer()).stats()
      return Math.max(...channels.map((c) => c.max))
    }
    expect(await brightest(190, 148)).toBeLessThan(90)
    expect(await brightest(200, 628)).toBeLessThan(90)
    // And what nobody has to hide is still there to be read.
    expect(await brightest(400, 208)).toBeGreaterThan(200)
  })
})

test('"Keep it safe" says if pictures can be read without signal, and fetches the reader on a tap', async ({ page, context }) => {
  const reader = () => page.evaluate(async () => (await (await caches.open('ocr-7.0.0')).keys()).length)
  await open(page, WHEN)
  await readyOffline(page)
  await page.goto('/keep')
  // He never was in Ask. It does not claim what is not there.
  await expect(page.getByText('not here yet')).toBeVisible()
  await page.getByRole('button', { name: 'Get it now' }).click()
  await expect(page.getByText('Tickets and signs are read without signal.')).toBeVisible({ timeout: 20_000 })
  expect(await reader()).toBeGreaterThanOrEqual(4)
  await expect(page.getByRole('button', { name: 'Get it now' })).toHaveCount(0)
  await airplane(context)
  await page.reload()
  await expect(page.getByText('Tickets and signs are read without signal.')).toBeVisible()
})

test('a ticket told in words is shown once more on its page, and kept by a tap', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'bus ticket seat 12 and pnr 8524163970 paid 450')
  await act(page, 'Open the ticket to keep it').click()
  await expect(page.getByRole('heading', { name: 'You told me' })).toBeVisible()
  expect(await all(page, 'tickets')).toHaveLength(0)
  await page.getByRole('button', { name: 'Keep it on this ticket' }).click()
  await expect(page.getByRole('heading', { name: 'You told me' })).toHaveCount(0)
  const [row] = await all(page, 'tickets')
  expect(row).toMatchObject({ pnr: '8524163970', status: 'booked', costInr: 450 })
  expect(row?.note).toContain('12')
  // Opened again it does not ask a second time.
  await page.reload()
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('8524163970')
  await expect(page.getByRole('heading', { name: 'You told me' })).toHaveCount(0)
})

test('money that is written down is not offered a second time, and Undo brings the question back', async ({ page }) => {
  await open(page, WHEN)
  await page.locator('.tabs a', { hasText: 'Ask' }).click()
  await ask(page, 'chai 15 rupaye')
  await act(page, 'Write down').click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('main')).toContainText('is kept')
  await expect(page.getByRole('button', { name: /Write down/ })).toHaveCount(0)
  expect(await all(page, 'money')).toHaveLength(1)
  await page.locator('.toast button').click()
  await expect(page.getByRole('button', { name: /Write down/ })).toBeVisible()
  expect(await all(page, 'money')).toHaveLength(0)
})
