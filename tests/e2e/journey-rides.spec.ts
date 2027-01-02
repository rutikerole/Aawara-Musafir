import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { expect, ist, test } from './kit'

/** The longest rides of a journey of his own, and the bed at the end of them: what he has saved is there when he needs it. */
async function make(page: Page, text: string, when: string) {
  await page.clock.setSystemTime(ist(when))
  await page.goto('/new')
  await page.locator('.j-ask textarea').fill(text)
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.getByRole('button', { name: 'Start this journey' }).click()
  await expect(page).toHaveURL(/\/j\/[\w-]+$/)
  await expect(page.locator('.when')).toBeVisible()
  return new URL(page.url()).pathname.split('/')[2] as string
}
const at = async (page: Page, when: string, path: string) => {
  await page.clock.setSystemTime(ist(when))
  await page.goto(path)
}
const days = (page: Page, id: string) =>
  page.evaluate(
    (key) =>
      new Promise<{ date: string; stops: { town: string; home?: true; on?: string }[] }[]>((ok, no) => {
        const r = indexedDB.open('aawara-shelf')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const q = r.result.transaction('journeys').objectStore('journeys').get(key)
          q.onsuccess = () => {
            r.result.close()
            ok(q.result.days)
          }
        }
      }),
    id,
  )
const show = async (page: Page, lines: string[]) =>
  page.locator('.ask-line input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="900"><rect width="100%" height="100%" fill="#fff"/>${lines
          .map((t, i) => `<text x="60" y="${80 + i * 70}" font-size="${i ? 30 : 42}" font-family="Arial">${t}</text>`)
          .join('')}</svg>`,
      ),
    )
      .jpeg({ quality: 90 })
      .toBuffer(),
  })
const ask = async (page: Page, id: string, text: string) => {
  await page.goto(`/j/${id}/ask`)
  await page.locator('.ask-line input[type=text]').fill(text)
  await page.keyboard.press('Enter')
  return page.locator('.a-card').first()
}
const dmy = (d: string) => d.split('-').reverse().join('-')
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

test('a ticket for the way home he had not planned is kept as that, and is the ride of its day', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Jaipur 3 days', '2027-03-05T07:30')
  const last = (await days(page, id)).at(-1)?.date as string
  await at(page, `${last}T09:00`, `/j/${id}/ask`)
  await show(page, [
    'RED STAR TRAVELS',
    'Bus Ticket',
    'Ticket No: RST5561203',
    'From: Jaipur   To: Pune',
    `Date of Journey: ${dmy(last)}`,
    'Departure: 15:00',
    'Seat No: 12',
    'Status: Confirmed',
  ])
  const fit = page.locator('.a-fit')
  await expect(fit).toContainText('Jaipur to Pune', { timeout: 30_000 })
  await expect(fit).toContainText('your way home')
  await page.getByRole('button', { name: 'Keep this ticket' }).click()
  await expect(page).toHaveURL(/\/tickets\/own-/)
  await expect(page.locator('main')).toContainText('Jaipur to Pune')
  await at(page, `${last}T14:00`, `/j/${id}`)
  await expect(page.locator('.j-ride').first()).toContainText('Today: bus to Pune')
  await expect(page.locator('.j-ride').first()).toContainText('RST5561203, leaves at 15:00')
  await expect(page.locator('main')).not.toContainText(/not in your plan|Then home to/)
  const card = await ask(page, id, 'which bus do I take today')
  await expect(card).toContainText('15:00')
  await expect(card).not.toContainText('No ride')
  await expect(await ask(page, id, 'show my ticket')).toContainText('RST5561203')
})

test('on a bus of more than a day the ticket stays on top until the hour it names', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Jaipur 3 days, and back home', '2027-03-05T07:30')
  const start = '2027-03-05'
  await page.goto(`/j/${id}/ask`)
  await show(page, [
    'RED STAR TRAVELS',
    'Bus Ticket',
    'Ticket No: RST7714402',
    'From: Pune   To: Jaipur',
    `Date of Journey: ${dmy(start)}`,
    'Departure: 16:00',
    `Arrival: ${dmy(plus(start, 1))} 22:00`,
    'Status: Confirmed',
  ])
  await expect(page.getByLabel('Arrives on')).toHaveValue(plus(start, 1), { timeout: 30_000 })
  await page.getByRole('button', { name: 'Keep this ticket' }).click()
  await expect(page).toHaveURL(/\/tickets\/r_pune_jaipur/)
  await expect(page.locator('main')).toContainText('By your ticket you arrive at 22:00')
  await at(page, `${start}T16:30`, `/j/${id}`)
  await page.getByRole('button', { name: 'I have left' }).click()
  await at(page, `${plus(start, 1)}T08:00`, `/j/${id}`)
  await expect(page.locator('h1')).toHaveText('On the way to Jaipur')
  const ride = page.locator('.j-next').first()
  await expect(ride).toContainText('RST7714402')
  await expect(ride).toContainText('It arrives at 22:00')
  await expect(await ask(page, id, 'when do I arrive in Jaipur')).toContainText('At about 22:00 today')
  await at(page, `${plus(start, 1)}T22:30`, `/j/${id}`)
  await expect(page.locator('h1')).toHaveText('Jaipur')
})

test('on the night bus home he is not at home yet, and says himself when he is', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Hampi 2 days, and back home', '2027-03-05T07:30')
  const plan = await days(page, id)
  const leave = plan.findLast((d) => d.stops.some((s) => s.town !== 'Pune' && !s.on))?.date as string
  const end = plan.at(-1)?.date as string
  const night = plus(end, 1)
  await at(page, `${leave}T09:00`, `/j/${id}/tickets/r_hampi_pune`)
  await page.getByLabel('PNR or booking number').fill('NB20130')
  await page.getByLabel('At what time?').fill('20:00')
  await page.getByLabel('At what time?').blur()
  await expect(page.locator('.kicker')).toContainText('20:00')
  await at(page, `${plus(leave, 1)}T05:00`, `/j/${id}`)
  await expect(page.locator('.j-ride').first()).toContainText('NB20130')
  await expect(await ask(page, id, 'where am I, when do I arrive')).not.toContainText(/At home|trip is over/)
  // The plan is over, and he has not said that he is home.
  await at(page, `${night}T12:00`, `/j/${id}`)
  await expect(page.locator('h1')).toHaveText('Are you home?')
  await expect(page.getByRole('link', { name: 'Open the tickets' })).toBeVisible()
  await page.getByRole('button', { name: 'I am home' }).click()
  await expect(page.locator('h1')).toHaveText('You did it')
})

test('the hotel he saved stands on Today and on its day in the plan', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Hampi 3 days, and back home', '2027-03-05T07:30')
  const plan = await days(page, id)
  const i = plan.findIndex((d) => d.stops.some((s) => s.town === 'Hampi' && !s.on))
  const [a, b] = [plan[i]?.date as string, plus(plan[i]?.date as string, 1)]
  await page.goto(`/j/${id}/ask`)
  await show(page, [
    'HOTEL RIVER STONE',
    'Booking ID: HX77812',
    `Check-in: ${dmy(a)}`,
    `Check-out: ${dmy(plus(a, 2))}`,
    'Address: 12 Temple Road, Hampi',
    'Phone: 0820 2520000',
  ])
  await page.getByRole('button', { name: /Sleep here on/ }).click({ timeout: 30_000 })
  await expect(page.locator('.toast')).toContainText('Kept for')
  for (const d of [a, b]) {
    await at(page, `${d}T18:00`, `/j/${id}`)
    await expect(page.locator('#bed'), d).toContainText(/river stone/i)
    await expect(page.locator('#bed')).toContainText('12 Temple Road')
    await expect(page.locator('#bed a[href^="tel:"]')).toBeVisible()
  }
  await at(page, `${plus(a, 2)}T18:00`, `/j/${id}`)
  await expect(page.locator('.when')).toBeVisible()
  await expect(page.locator('#bed')).toHaveCount(0)
  await at(page, `${a}T18:00`, `/j/${id}`)
  await ask(page, id, 'where do I sleep tonight')
  await page.getByRole('button', { name: 'Open that day' }).click()
  await expect(page).toHaveURL(new RegExp(`/change\\?day=${i + 1}$`))
  await expect(page.getByRole('dialog')).toContainText(/river stone/i)
  await page.goto(`/j/${id}/change`)
  await expect(page.locator('.c-slips')).toContainText(/river stone/i)
})

test('papers opened from a journey keep the bar of that journey', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Hampi 2 days', '2027-03-05T07:30')
  await page.goto(`/j/${id}/more`)
  await page.getByRole('link', { name: /Papers/ }).click()
  await expect(page.locator('h1')).toHaveText('My papers')
  const bar = page.locator('.tabs a')
  await expect(bar.filter({ hasText: 'Today' })).toHaveAttribute('href', `/j/${id}`)
  await expect(bar.filter({ hasText: 'Plan' })).toHaveAttribute('href', `/j/${id}/change`)
  await expect(bar.filter({ hasText: 'Map' })).toHaveCount(0)
  await bar.filter({ hasText: 'Plan' }).click()
  await expect(page).toHaveURL(new RegExp(`/j/${id}/change$`))
})

test('the arrival can be typed on the ticket too, and he is on the way until then', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Jaipur 3 days', '2027-03-05T07:30')
  const first = (await days(page, id))[0]?.date as string
  await page.goto(`/j/${id}/tickets`)
  await page
    .getByRole('link', { name: /Pune to Jaipur/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.getByLabel('At what time?').fill('16:00')
  const lands = page.getByLabel('When is it there?')
  await lands.fill(`${first}T10:00`)
  await lands.blur()
  await expect(page.getByText('That is before it leaves.')).toBeVisible()
  await lands.fill(`${plus(first, 1)}T22:00`)
  await page.waitForTimeout(600)
  await page.reload()
  await expect(lands).toHaveValue(`${plus(first, 1)}T22:00`)
  await at(page, `${first}T15:00`, `/j/${id}`)
  await page.getByRole('button', { name: 'I have left' }).click()
  await at(page, `${plus(first, 1)}T20:00`, `/j/${id}`)
  await expect(page.locator('main')).toContainText('On the way to Jaipur')
  await expect(page.locator('main')).toContainText('22:00')
  await at(page, `${plus(first, 1)}T22:30`, `/j/${id}`)
  await expect(page.locator('main')).not.toContainText('On the way to Jaipur')
})

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 } })
  const TEXT = 'From Pune by bus: Nashik 2 days, Ellora 2 days, and back home'
  const leaving = async (page: Page, id: string) =>
    (await days(page, id)).findLast((d) => d.stops.some((s) => s.town === 'Nashik' && !s.on))?.date as string

  test('a ticket page is no wider than the phone', async ({ page }) => {
    const id = await make(page, TEXT, '2027-03-05T07:30')
    await page.goto(`/j/${id}/tickets/r_nashik_ellora`)
    await expect(page.getByLabel('When is it there?')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const name of ['At what time?', 'When is it there?', 'Where do you get on?']) {
      const box = await page.getByLabel(name).boundingBox()
      expect((box?.x ?? 0) + (box?.width ?? 999), name).toBeLessThanOrEqual(360)
    }
  })

  test('after the ride he is in the next town: by his word, by a tap, or when the guess is over', async ({ page }) => {
    const id = await make(page, TEXT, '2027-03-05T07:30')
    const day = await leaving(page, id)
    await page.getByRole('button', { name: 'I have left' }).click()
    await expect(page.locator('h1')).toHaveText('On the way to Nashik')
    await page.getByRole('button', { name: 'I am in Nashik', exact: true }).click()
    await expect(page.locator('h1')).toHaveText('Nashik')
    await at(page, `${day}T09:00`, `/j/${id}/tickets/r_nashik_ellora`)
    await page.getByRole('button', { name: 'Booked', exact: true }).click()
    await page.getByLabel('At what time?').fill('14:15')
    await page.getByLabel('At what time?').blur()
    await expect(page.locator('.kicker')).toContainText('14:15')
    await at(page, `${day}T16:00`, `/j/${id}`)
    await expect(page.locator('h1')).toHaveText('On the way to Ellora')
    await expect(page.getByRole('button', { name: 'I am in Ellora', exact: true })).toBeVisible()
    // The guess is over.
    await at(page, `${day}T21:30`, `/j/${id}`)
    await expect(page.locator('h1')).toHaveText('Ellora')
    await expect(page.locator('.j-see')).toContainText('Kailasa Temple')
    await expect(await ask(page, id, 'आज रात कहां सोना है')).toContainText('In Ellora, tonight')
    await page.getByRole('button', { name: 'Write down my hotel' }).click()
    await expect(page.getByRole('dialog')).toContainText('Ellora')
    // Before that, his own word.
    await at(page, `${day}T16:30`, `/j/${id}`)
    await expect(page.locator('h1')).toHaveText('On the way to Ellora')
    const card = await ask(page, id, 'एलोरा पहुंच गया')
    await expect(card).toContainText('Then you are in Ellora from now on')
    await card.getByRole('button', { name: 'I am in Ellora' }).click()
    await expect(page.locator('h1')).toHaveText('Ellora')
    await page.goto(`/j/${id}/change`)
    await expect(page.locator('.c-slips .here')).toContainText('Ellora')
  })

  test('another end is one tap on the way home, or one sentence', async ({ page }) => {
    const id = await make(page, TEXT, '2027-03-05T07:30')
    await page.goto(`/j/${id}/change`)
    await page.getByRole('button', { name: /^Home to Pune.*Another end/ }).click()
    await page.getByRole('button', { name: /It ends in another town/ }).click()
    await page.getByRole('dialog').getByRole('textbox').fill('Mumbai')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Mumbai/ })
      .first()
      .click()
    await expect(page.locator('.c-bar')).toContainText('Home to Mumbai, not Pune')
    await page.getByRole('button', { name: 'Take back' }).click()
    for (const text of [
      'घर पुणे नहीं, मुंबई जाना है',
      'शेवटी पुण्याला नाही, मुंबईला जायचंय',
      'end in Mumbai, not Pune',
      'ghar Pune nahi, Mumbai jana hai',
    ]) {
      await page.locator('.ask-line input[type=text]').fill(text)
      await page.keyboard.press('Enter')
      await expect(page.locator('.c-bar'), text).toContainText('Home to Mumbai, not Pune')
      if (!text.startsWith('ghar')) await page.getByRole('button', { name: 'Take back' }).click()
    }
    await page.getByRole('button', { name: 'Look and save' }).click()
    await page.getByRole('button', { name: 'Save the new plan' }).click()
    // The draft shows the new end already. Only this word says that it has been written down.
    await expect(page.locator('.toast')).toContainText('Saved')
    await expect(page.getByRole('button', { name: /^Home to Mumbai.*Another end/ })).toBeVisible()
    expect((await days(page, id)).at(-1)?.stops.at(-1)).toMatchObject({ town: 'Mumbai', home: true })
  })

  test('everything two days later, in his own words', async ({ page }) => {
    const id = await make(page, TEXT, '2027-03-05T07:30')
    const was = (await days(page, id)).at(-1)?.date as string
    const day = await leaving(page, id)
    await page.getByRole('button', { name: 'I have left' }).click()
    for (const [text, by] of [
      ['सब कुछ दो दिन आगे बढ़ा दो', 2],
      ['सगळं दोन दिवस पुढे ढकला', 2],
      ['मैं कल निकलूंगा', 1],
      ['I leave tomorrow', 1],
    ] as const) {
      await at(page, `${day}T09:00`, `/j/${id}/change`)
      await page.locator('.ask-line input[type=text]').fill(text)
      await page.keyboard.press('Enter')
      await page.getByRole('button', { name: 'Look and save' }).click()
      await expect(page.locator('.c-end'), text).toContainText(`${Number(plus(was, by).slice(8))} Mar`)
      await expect(page.locator('.c-end')).toContainText('later')
      await page.getByRole('button', { name: 'Not yet' }).click()
      await page.getByRole('button', { name: 'Take back' }).click()
    }
  })
})
