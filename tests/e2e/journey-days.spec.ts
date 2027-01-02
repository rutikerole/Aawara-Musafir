import type { Page } from '@playwright/test'
import { expect, ist, test } from './kit'

/** One journey of his own, lived on the days that two testers found wrong. */
const DB = (id: string) => `aawara-own-${id}`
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
      new Promise<{ date: string; stops: { town: string; home?: true }[] }[]>((ok, no) => {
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
const names = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))
const TEXT = 'From Mumbai by bus: Manali 2 days, Kullu 2 days, and back home'

test('the day his bus leaves is called today, with the number, the hour and his note, on every page', async ({ page }) => {
  const id = await make(page, TEXT, '2027-03-05T07:30')
  const plan = await days(page, id)
  const leave = plan.filter((d) => d.stops.some((s) => s.town === 'Kullu')).at(-1)?.date as string
  await at(page, `${leave}T08:30`, `/j/${id}/tickets/r_kullu_mumbai`)
  expect(await names(page)).toContain(DB(id))
  await page.getByLabel('PNR or booking number').fill('AB7766')
  await expect(page.locator('fieldset [aria-pressed=true]')).toHaveText('Booked')
  await page.getByLabel('Coach, seat, anything').fill('shaam 6 baje')
  await page.getByLabel('At what time?').fill('18:00')
  await page.getByLabel('At what time?').blur()
  await expect(page.locator('.option.first')).toContainText('18:00')
  await expect(page.locator('.option.first')).not.toContainText('next day')
  for (const h of ['08:30', '16:00']) {
    await at(page, `${leave}T${h}`, `/j/${id}`)
    const ride = page.locator('.j-ride').first()
    await expect(ride).toContainText('Today: bus to Mumbai')
    await expect(ride).toContainText('Booked, AB7766, leaves at 18:00')
    await expect(ride).toContainText('shaam 6 baje')
    await expect(ride).toContainText(/Leave .*, home on/)
    await expect(ride).not.toContainText('State buses')
    await page.goto(`/j/${id}/tickets`)
    await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Today' }) })).toContainText('AB7766')
  }
  await page.goto(`/j/${id}/paper`)
  await expect(page.locator('tbody')).toContainText('18:00, booked AB7766')
  await expect(page.locator('.nums')).not.toContainText(/Sikkim|Nagaland|Mizoram/)
  await page.goto(`/j/${id}/lists`)
  await expect(page.locator('main')).not.toContainText(/Sikkim|[Pp]ermit/)
})

test('the way home says "nearly there" nowhere, and "I am home" closes the journey until he takes it back', async ({ page }) => {
  const id = await make(page, TEXT, '2027-03-05T07:30')
  const plan = await days(page, id)
  const home = plan.filter((d) => d.stops.some((s) => s.home))
  await at(page, `${home[0]?.date}T08:00`, `/j/${id}`)
  await expect(page.locator('.j-ride')).toContainText('On the way')
  await expect(page.locator('main')).not.toContainText('nearly there')
  await at(page, `${home.at(-1)?.date}T21:00`, `/j/${id}/money`)
  await page.getByLabel('Amount in rupees').fill('140')
  await page.getByRole('button', { name: 'Save' }).first().click()
  await expect(page.locator('.ledger li')).toHaveCount(1)
  await page.goto(`/j/${id}`)
  await expect(page.getByRole('button', { name: 'I am late, or want to skip' })).toHaveCount(0)
  await page.getByRole('button', { name: 'I am home' }).click()
  await expect(page.locator('h1')).toHaveText('You did it')
  await expect(page.locator('.j-ended')).toContainText('₹140')
  await expect(page.locator('main')).not.toContainText(/Book on|State buses|In the bag/)
  await page.goto(`/j/${id}/money`)
  await expect(page.locator('main')).not.toContainText('a day from here')
  await expect(page.locator('.ledger li')).toHaveCount(1)
  await page.goto(`/j/${id}/tickets`)
  await expect(page.locator('main')).toContainText('No more tickets to think about')
  await page.goto(`/j/${id}`)
  await page.getByRole('button', { name: 'I am not home yet' }).click()
  await expect(page.locator('h1')).toHaveText('Home to Mumbai')
})

test('on the first day he is at home until he says that he has left, and can start tomorrow', async ({ page }) => {
  const id = await make(page, 'From Pune by bus: Panaji 2 days, Hampi 2 days', '2027-03-05T07:30')
  await expect(page.locator('.j-ride').first()).toContainText('Today: bus to Panaji')
  await page.goto(`/j/${id}/change`)
  await expect(page.locator('.c-slips')).toBeVisible()
  await expect(page.locator('main')).not.toContainText('You are here')
  await expect(page.locator('.c-edge').first()).toContainText('Set off from Pune')
  await page.goto(`/j/${id}`)
  await page.getByRole('button', { name: /I start tomorrow/ }).click()
  await expect(page.locator('.c-bar')).toContainText('Start 1 day later')
  await page.goto(`/j/${id}`)
  await page.getByRole('button', { name: 'I have left' }).click()
  await expect(page.getByRole('button', { name: /I start tomorrow/ })).toHaveCount(0)
  await page.goto(`/j/${id}/change`)
  await expect(page.locator('main')).toContainText('You are here')
})

test('a sight he did not tick is still there the next day, and one tap puts it under that day', async ({ page }) => {
  const id = await make(page, 'From Pune: Jaipur 3 days', '2027-03-05T07:30')
  const plan = await days(page, id)
  const i = plan.findIndex((d) => d.stops.some((s) => s.town === 'Jaipur' && !('on' in s)))
  await at(page, `${plan[i]?.date}T12:00`, `/j/${id}`)
  const name = (await page.locator('.j-sight b').first().innerText()).trim()
  await at(page, `${plan[i + 1]?.date}T12:00`, `/j/${id}`)
  await expect(page.getByRole('heading', { name: 'Still open here' })).toBeVisible()
  await page.locator('.j-sight', { hasText: name }).click()
  await expect(page.locator('.j-sight.done')).toContainText(name)
})

test('two journeys on the same days say so, and the start page opens both', async ({ page }) => {
  const a = await make(page, 'From Pune by bus: Panaji 3 days', '2027-03-05T07:30')
  const b = await make(page, 'From Delhi by bus: Jaipur 3 days', '2027-03-05T07:40')
  await expect(page.getByRole('link', { name: /another journey on these days/ })).toHaveAttribute('href', `/j/${a}`)
  await page.goto('/go')
  await expect(page.locator('.door.go-on')).toHaveCount(2)
  for (const id of [a, b]) await expect(page.locator(`.door[href="/j/${id}"]`)).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Open my trip' })).toHaveAttribute('href', '/j')
})
