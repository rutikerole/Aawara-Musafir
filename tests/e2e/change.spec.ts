import type { Page } from '@playwright/test'
import type { fixture } from '../fixture'
import { airplane, expect, ist, open, readyOffline, test } from './kit'

/** Changing the big trip on the map: by words, by touch, with tickets, without signal, and back again. */
const WHEN = '2027-01-04T11:20'
const say = async (page: Page, text: string) => {
  await page.locator('.ask-line input[type=text]').fill(text)
  await page.keyboard.press('Enter')
}
const slip = (page: Page, town: string) => page.locator('.c-slips li', { has: page.getByText(town, { exact: true }) })
const sheet = (page: Page) => page.locator('dialog[open]')
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Look and save' }).click()
  await page.getByRole('button', { name: 'Save the new plan' }).click()
  await expect(page.locator('.toast')).toContainText('Saved')
}
const kv = (page: Page, k: string) =>
  page.evaluate(
    (key) =>
      new Promise<unknown>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const q = r.result.transaction('kv').objectStore('kv').get(key)
          q.onsuccess = () => {
            r.result.close()
            ok(q.result?.v)
          }
        }
      }),
    k,
  )
const dates = async (page: Page) => ((await kv(page, 'pack')) as ReturnType<typeof fixture>).days.map((d) => `${d.date} ${d.title}`)
/** A ticket for the ride of this trip day, as the ticket page would save it. */
const ticket = (page: Page, day: number, date: string) =>
  page.evaluate(
    ([n, on]) =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const t = r.result.transaction('tickets', 'readwrite')
          t.objectStore('tickets').put({
            id: `t-T${n}-0`,
            legId: `T${n}`,
            option: 0,
            title: `Ride ${n}`,
            status: 'booked',
            pnr: '1234567890',
            coach: 'S4',
            seat: '23',
            note: '',
            date: on,
            files: [],
            updatedAt: 1,
          })
          t.oncomplete = () => {
            r.result.close()
            ok()
          }
        }
      }),
    [day, date] as const,
  )

test('ill without signal: one sentence, a look, saved, and one tap back', async ({ page, context }) => {
  await open(page, WHEN)
  await readyOffline(page)
  const first = await dates(page)
  await airplane(context)
  await page.goto('/change')
  await expect(page.locator('.b-pin').first()).toBeVisible()
  await say(page, "I'm sick, stay here one more day")
  await expect(page.locator('.c-bar')).toContainText('1 day more')
  // Nothing is written before he says yes.
  expect(await dates(page)).toEqual(first)
  await page.getByRole('button', { name: 'Look and save' }).click()
  await expect(sheet(page)).toContainText('Your last day: Thu 28 Jan, 1 day later')
  await page.getByRole('button', { name: 'Save the new plan' }).click()
  await expect(page.locator('.toast')).toContainText('Saved')
  const after = await dates(page)
  expect(after).not.toEqual(first)
  expect(after.slice(0, 5)).toEqual(first.slice(0, 5))
  // The first screen obeys at once: no walk through the old town for somebody who is ill.
  await page.goto('/go')
  await expect(page.locator('.say')).toBeVisible()
  await expect(page.locator('main')).toContainText('Get well first')
  await expect(page.locator('main')).toContainText('Nothing to catch today')
  await page.goto('/plan')
  await expect(page.getByText('You changed this plan yourself')).toBeVisible()
  // Back with one tap from the history.
  await page.goto('/change')
  await page.getByRole('button', { name: 'History' }).click()
  await sheet(page).getByRole('button', { name: 'Before this' }).click()
  await expect(page.locator('.toast')).toContainText('as it was')
  expect(await dates(page)).toEqual(first)
})

test('a booked ticket holds its day until he lets it go, and stays in his tickets', async ({ page }) => {
  await open(page, WHEN)
  await ticket(page, 7, '2027-01-06')
  await page.goto('/change')
  await expect(page.locator('.c-slips')).toContainText('Booked, stays as it is')
  await say(page, 'stay here 3 more days')
  await expect(page.locator('.c-bar')).toContainText('1 booking breaks')
  await page.getByRole('button', { name: 'Look and save' }).click()
  await expect(sheet(page)).toContainText('This booking breaks')
  await expect(page.getByRole('button', { name: 'First decide about the booking' })).toBeDisabled()
  await sheet(page).getByRole('button', { name: 'Let it go' }).click()
  await expect(sheet(page)).toContainText('You let go')
  await expect(sheet(page)).toContainText('The app cannot do that for you')
  await page.getByRole('button', { name: 'Save the new plan' }).click()
  await expect(page.locator('.toast')).toContainText('Saved')
  await page.goto('/tickets')
  await expect(page.locator('main')).toContainText('Your ticket is for Wed 6 Jan')
  // It is money until the train leaves, so the first screen goes on reminding.
  await page.goto('/go')
  await expect(page.locator('main')).toContainText('90007 Test Express 7, Town 7 to Town 8')
})

test('by touch: days on the slip, a place out of the plan, a state lost and named, another ride', async ({ page }) => {
  await open(page, WHEN)
  await page.goto('/change')
  const t9 = slip(page, 'Town 9')
  await t9.getByRole('button', { name: /one day more/ }).click()
  await expect(t9).toContainText('3 days')
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect(page.locator('.c-bar')).toHaveCount(0)
  await t9.locator('.c-in').click()
  await sheet(page).getByRole('button', { name: 'Leave it out' }).click()
  await expect(page.locator('.c-bar')).toContainText('You lose')
  await save(page)
  await page.goto('/go')
  await page.goto('/plan')
  await expect(page.locator('main')).toContainText('You changed this plan yourself')
  // By bus instead: somebody has looked that up, so it is taken with its hour.
  await page.goto('/change')
  await slip(page, 'Town 11').locator('.c-in').click()
  await sheet(page).getByRole('button', { name: 'Bus', exact: true }).click()
  await expect(page.locator('.c-bar')).toContainText('bus')
  await save(page)
  expect(await kv(page, 'ops')).toContainEqual(expect.objectContaining({ kind: 'option', option: 1 }))
})

test('a match is pulled to another town, and the thread to a new one', async ({ page }) => {
  await open(page, WHEN)
  await page.goto('/change')
  const pin = page.locator('.b-pin.next', { hasText: /^6$/ })
  await expect(pin).toBeVisible()
  await page.waitForTimeout(600)
  const box = (await pin.boundingBox()) as { x: number; y: number; width: number; height: number }
  const [x, y] = [box.x + box.width / 2, box.y + 12]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 50, y + 30, { steps: 8 })
  await expect(page.locator('.b-word')).toBeVisible()
  await page.mouse.up()
  await expect(page.locator('.c-bar')).toContainText(/instead of|Leave out/)
  await expect(page.locator('.c-slips .new')).toHaveCount(1)
  await save(page)
  await page.goto('/change')
  await expect(page.locator('.b-pin').first()).toBeVisible()
  await page.getByRole('button', { name: 'Add a place' }).click()
  await sheet(page).getByRole('textbox').fill('Madurai')
  await sheet(page)
    .getByRole('button', { name: /Madurai/ })
    .first()
    .click()
  await expect(slip(page, 'Madurai')).toContainText('New')
  await save(page)
  await expect(slip(page, 'Madurai')).toBeVisible()
})

test('what was changed last is taken back, and nothing else: first the small step, then the plan', async ({ page }) => {
  await open(page, WHEN)
  // A ride he chose two days ago. Taking back a change of today must leave it alone.
  const mine = [{ id: 'mine', kind: 'option', legId: 'T12', option: 1 }]
  await page.evaluate(
    (ops) =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite')
          t.objectStore('kv').put({ k: 'ops', v: ops })
          t.objectStore('kv').put({ k: 'opsPast', v: [[]] })
          t.oncomplete = () => {
            r.result.close()
            ok()
          }
        }
      }),
    mine,
  )
  const before = await dates(page)
  await page.goto('/change')
  await say(page, 'one more day here')
  await save(page)
  expect((await dates(page)).length).toBe(before.length + 1)

  await page.goto('/plan')
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect(page.locator('.toast')).toContainText('Taken back')
  await expect.poll(() => dates(page)).toEqual(before)
  expect(await kv(page, 'ops')).toEqual(mine)

  // The same button on the first screen, and then there is only the small step left.
  await page.goto('/change')
  await say(page, 'one more day here')
  await save(page)
  await page.goto('/go?broke=missed')
  await sheet(page).getByRole('button', { name: 'Take back my last change' }).click()
  await expect.poll(() => dates(page)).toEqual(before)
  expect(await kv(page, 'ops')).toEqual(mine)
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect.poll(() => kv(page, 'ops')).toEqual([])
  await expect(page.getByRole('button', { name: 'Undo last' })).toHaveCount(0)
})

test('whoever has travelled on is not sent back to a plan of before', async ({ page }) => {
  await open(page, WHEN)
  await page.goto('/change')
  await say(page, 'one more day here')
  await save(page)
  // Two days later the road behind is another one than in the old plan.
  await page.clock.setSystemTime(ist('2027-01-06T20:30'))
  await page.goto('/change')
  await page.getByRole('button', { name: 'History' }).click()
  await sheet(page).getByRole('button', { name: 'Before this' }).click()
  await expect(page.locator('.toast')).toContainText('travelled on')
})

test('nothing he says is lost: a question goes on to the answers, nonsense is not a change', async ({ page }) => {
  await open(page, WHEN)
  await page.goto('/change')
  await say(page, 'undo')
  await expect(page.locator('.toast')).toContainText('nothing to undo')
  await say(page, 'leave out Town 99')
  await expect(page.locator('.c-bar')).toHaveCount(0)
})
