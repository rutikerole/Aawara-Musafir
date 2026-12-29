import { PHRASE, PORT } from '../../playwright.config'
import { expect, ist, PACK, test } from './kit'

const ON = `http://localhost:${PORT + 1}`
test('with no credentials the server says off, and the app says so plainly', async ({ page, request }) => {
  expect(await (await request.get('/api/status')).json()).toEqual({ sync: false, publish: false })
  expect((await request.get('/api/sync')).status()).toBe(503)
  await page.clock.setSystemTime(ist('2027-01-10T20:00'))
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', PACK)
  await expect(page.locator('.tabs')).toBeVisible()
  await page.goto('/keep')
  await expect(page.locator('main')).toContainText('Sync is off')
  await expect(page.locator('main')).toContainText('Publishing is off')
})

test('strangers cannot read or write the sealed copy', async ({ request }) => {
  const wrong = { authorization: `Bearer ${'0'.repeat(64)}` }
  for (const headers of [{}, wrong]) {
    expect((await request.get(`${ON}/api/sync`, { headers })).status()).toBe(401)
    expect((await request.put(`${ON}/api/sync?id=aaaaaaaaaa&part=0&of=1`, { headers, data: 'x' })).status()).toBe(401)
    expect((await request.put(`${ON}/api/trail`, { headers, data: { format: 'aawara-trail', pages: [], walked: [] } })).status()).toBe(401)
    expect((await request.put(`${ON}/api/photo?id=${'a'.repeat(32)}`, { headers, data: 'x' })).status()).toBe(401)
  }
  expect((await request.get(`${ON}/api/photo?id=../sync/manifest.json`)).status()).toBe(404)
})

test('phone to laptop and back, then one page to the public road, and only the right one', async ({ browser }) => {
  const fs = await import('node:fs')
  fs.rmSync(`.cache/test-store-${PORT}`, { recursive: true, force: true })
  const device = async () => {
    const c = await browser.newContext({ baseURL: ON })
    const p = await c.newPage()
    await p.clock.setSystemTime(ist('2027-01-10T20:00'))
    await p.goto('/go')
    await p.setInputFiles('input[type=file] >> nth=0', PACK)
    await expect(p.locator('.tabs')).toBeVisible()
    return p
  }
  const write = async (p: Awaited<ReturnType<typeof device>>, d: string, text: string) => {
    await p.goto(`/journal/${d}`)
    await p.getByLabel('Your thoughts').fill(text)
    await p.waitForTimeout(700)
  }
  const sync = async (p: Awaited<ReturnType<typeof device>>) => {
    await p.goto('/keep/sync')
    const field = p.getByLabel('20 letters and numbers')
    await expect(p.locator('main')).toContainText(/Your phrase|Sync now/)
    if (await field.count()) {
      await field.fill(PHRASE)
      await p.getByRole('button', { name: 'Use this phrase' }).click()
    }
    await p.getByRole('button', { name: 'Sync now' }).click()
    await expect(p.locator('body')).toContainText('Done.')
  }
  const phone = await device()
  await write(phone, '2027-01-03', 'Left this place long ago SECRETWORDONE')
  await write(phone, '2027-01-10', 'I am here right now SECRETWORDTWO')
  await sync(phone)
  const store = fs.readdirSync(`.cache/test-store-${PORT}`, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  for (const f of store) expect(fs.readFileSync(`${f.parentPath}/${f.name}`).toString('latin1')).not.toContain('SECRETWORD')

  const laptop = await device()
  await sync(laptop)
  await laptop.goto('/journal/2027-01-03')
  await expect(laptop.locator('main')).toContainText('SECRETWORDONE')

  // mark both pages by hand, as if a bug had let today's page be marked too
  await phone.evaluate(async () => {
    const o = indexedDB.open('aawara')
    const d = await new Promise<IDBDatabase>((ok) => {
      o.onsuccess = () => ok(o.result)
    })
    const s = d.transaction('journal', 'readwrite').objectStore('journal')
    const all = await new Promise<{ publishedAt: number }[]>((ok) => {
      const r = s.getAll()
      r.onsuccess = () => ok(r.result)
    })
    for (const e of all) s.put({ ...e, publishedAt: 1 })
  })
  await phone.goto('/keep/sync')
  await phone.getByRole('button', { name: 'Update the public pages' }).click()
  await expect(phone.locator('body')).toContainText('1 page is on the public road. 1 still waiting.')
  const seen = await (await fetch(`${ON}/api/trail`)).text()
  expect(seen).toContain('SECRETWORDONE')
  expect(seen).not.toContain('SECRETWORDTWO')
  expect(seen).not.toMatch(/Town|Station road|Test Express|T\d+"/)
})
