import { fixture } from '../fixture'
import { expect, ist, open, test } from './kit'
import { onDisk } from './steady-kit'

const file = (p: unknown) => ({ name: 'trip.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(p)) })
/** Every journey has another number, one is gone, and a step came in before the first one of day 5. */
function newer() {
  const p = fixture()
  p.builtAt = '2027-01-05T00:00:00.000Z'
  const id = (s: string) => `N${s.slice(1)}`
  for (const l of p.legs) l.id = id(l.id)
  for (const d of p.days) for (const t of d.timeline) if (t.legId) t.legId = id(t.legId)
  p.legs = p.legs.filter((l) => l.id !== 'N12')
  for (const d of p.days) d.timeline = d.timeline.filter((t) => t.legId !== 'N12')
  const day = p.days[4]
  const first = day?.timeline[0]
  if (day && first) day.timeline.unshift({ ...first, legId: undefined, text: 'A new first step.', at: '05:00' })
  return p
}

test('a newer plan in the middle of the trip: tickets stay with their trains, he reads what does not fit, and there is a way back', async ({
  page,
}) => {
  await open(page, '2027-01-05T08:00')
  for (const [leg, pnr] of [
    ['T9', '1111111111'],
    ['T12', '2222222222'],
  ]) {
    await page.goto(`/tickets/${leg}`)
    await page.getByRole('button', { name: 'Booked', exact: true }).click()
    await page.getByLabel('PNR or booking number').fill(pnr ?? '')
    await expect.poll(async () => JSON.stringify(await onDisk(page, 'tickets'))).toContain(pnr)
  }
  await page.goto('/keep')
  await page.getByLabel('Load a newer plan').setInputFiles(file(newer()))
  const news = page.locator('.pack-news')
  await expect(news).toContainText('is not in the new plan. Your ticket is still under Tickets.')
  await page.goto('/tickets/N9')
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('1111111111')
  await page.goto('/tickets')
  await expect(page.locator('main')).toContainText('2222222222')
  // It stays until he has read it, also after the app was closed.
  await expect(news).toBeVisible()
  await news.getByRole('button', { name: 'I have read it' }).click()
  await expect(news).toHaveCount(0)

  await page.goto('/keep')
  await page.getByRole('button', { name: 'Back to the plan before this one' }).click()
  await expect(page).toHaveURL(/\/go$/)
  for (const [leg, pnr] of [
    ['T9', '1111111111'],
    ['T12', '2222222222'],
  ]) {
    await page.goto(`/tickets/${leg}`)
    await expect(page.getByLabel('PNR or booking number')).toHaveValue(pnr ?? '')
  }
})

test('an older plan never slips in: he is asked, and can keep his own', async ({ page }) => {
  await page.clock.setSystemTime(ist('2027-01-05T08:00'))
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', file(newer()))
  await expect(page.locator('.tabs')).toBeVisible()
  await page.goto('/keep')
  const built = async () => (await onDisk<{ k: string; v: { builtAt?: string } }>(page, 'kv')).find((r) => r.k === 'pack')?.v.builtAt
  await page.getByLabel('Load a newer plan').setInputFiles(file(fixture()))
  const ask = page.locator('.older-plan')
  await expect(ask).toContainText('older than the one on this phone')
  expect(await built()).toBe('2027-01-05T00:00:00.000Z')
  await ask.getByRole('button', { name: 'Keep the one I have' }).click()
  await expect(ask).toHaveCount(0)
  expect(await built()).toBe('2027-01-05T00:00:00.000Z')
  await page.getByLabel('Load a newer plan').setInputFiles(file(fixture()))
  await ask.getByRole('button', { name: 'Use the older one' }).click()
  await expect.poll(built).toBe(fixture().builtAt)
})
