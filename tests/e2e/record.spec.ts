import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { airplane, expect, ist, open, readyOffline, test } from './kit'

/** A real picture and a real film, made by the browser itself. */
async function camera(page: Page) {
  const [jpg, webm] = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 360
    c.height = 640
    const g = c.getContext('2d') as CanvasRenderingContext2D
    const draw = (k: number) => {
      g.fillStyle = '#2a6460'
      g.fillRect(0, 0, 360, 640)
      g.fillStyle = '#ffcb26'
      g.fillRect(40 + k * 200, 200, 80, 80)
    }
    draw(0)
    const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())]
    const still = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b as Blob), 'image/jpeg', 0.9))
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp8' })
    const bits: Blob[] = []
    rec.ondataavailable = (e) => bits.push(e.data)
    rec.start()
    for (let i = 0; i < 20; i++) {
      draw(i / 20)
      await new Promise((r) => requestAnimationFrame(r))
      await new Promise((r) => setTimeout(r, 30))
    }
    await new Promise((ok) => {
      rec.onstop = ok
      rec.stop()
    })
    return Promise.all([bytes(still), bytes(new Blob(bits))])
  })
  return {
    photo: { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg as number[]) },
    reel: { name: 'VID_1.webm', mimeType: 'video/webm', buffer: Buffer.from(webm as number[]) },
  }
}
const book = async (page: Page) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/record')
  await expect(page.locator('.r-wall li').first()).toBeVisible()
}
const count = (page: Page) => page.getByTestId('count')

test('one photo and one reel strike a state, without a signal, and it is still so tomorrow', async ({ page, context }) => {
  await book(page)
  const { photo, reel } = await camera(page)
  await readyOffline(page)
  await airplane(context)
  const go = page.locator('.r-here .r-go')
  await expect(go).toContainText('Take the photo')
  await expect(go.locator('input')).toHaveAttribute('capture', 'environment')
  await go.locator('input').setInputFiles(photo)
  await expect(go).toContainText('Now a reel')
  await expect(count(page)).toContainText('1 more needs the other half')
  await go.locator('input').setInputFiles(reel)
  await expect(page.locator('.r-here .r-stamp')).toBeVisible()
  await expect(count(page)).toContainText(/^1\s*of/)
  await page.reload()
  await expect(count(page)).toContainText(/^1\s*of/)
  await expect(page.locator('.r-box.has2')).toHaveCount(1)
})

test('a box keeps the place, the witness and the picture, and deletes only when told twice', async ({ page }) => {
  await book(page)
  const { photo } = await camera(page)
  const first = page.locator('.r-wall li button').first()
  await first.click()
  const sheet = page.locator('dialog')
  await sheet.getByLabel('Place, as you want it in the log').fill('Some Junction')
  await sheet.getByLabel('Place, as you want it in the log').blur()
  await sheet.getByText('Did someone see you here?').click()
  await sheet.getByLabel('Name of witness 1').fill('A Stranger')
  await sheet.getByLabel('Name of witness 1').blur()
  await sheet.locator('input[type=file][multiple]').setInputFiles([photo, { ...photo, name: 'IMG_2.jpg' }])
  await expect(sheet.locator('.r-item')).toHaveCount(2)
  await page.reload()
  await first.click()
  await expect(sheet.getByLabel('Place, as you want it in the log')).toHaveValue('Some Junction')
  await expect(sheet.getByText('Witness: A Stranger')).toBeVisible()
  await sheet.getByRole('button', { name: 'Delete', exact: true }).first().click()
  await expect(sheet.locator('.r-item')).toHaveCount(2)
  await sheet.getByRole('button', { name: 'Delete for good' }).click()
  await expect(sheet.locator('.r-item')).toHaveCount(1)
})

test('the proof is one box with every file and a log', async ({ page }) => {
  await book(page)
  const { photo, reel } = await camera(page)
  await page.locator('.r-here .r-go input').setInputFiles(photo)
  await expect(page.locator('.r-here .r-go')).toContainText('Now a reel')
  await page.locator('.r-here .r-go input').setInputFiles(reel)
  await expect(page.locator('.r-box.has2')).toHaveCount(1)
  await page.getByRole('button', { name: 'Pack my proof' }).click()
  await expect(page.getByText('Your proof is packed')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Share or save/ }).click()])
  const zip = readFileSync(await file.path())
  expect(zip.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004')
  for (const n of ['log.html', 'log.csv', '-photo-1.jpg', '-reel-1.webm']) expect(zip.includes(n)).toBe(true)
  expect(zip.includes(photo.buffer)).toBe(true)
  expect(zip.includes(reel.buffer)).toBe(true)
})

test('the packed proof comes back on another phone, with its time and its seal', async ({ page, browser }) => {
  await book(page)
  const { photo, reel } = await camera(page)
  await page.locator('.r-here .r-go input').setInputFiles(photo)
  await expect(page.locator('.r-here .r-go')).toContainText('Now a reel')
  await page.locator('.r-here .r-go input').setInputFiles(reel)
  await expect(page.locator('.r-box.has2')).toHaveCount(1)
  await page.getByRole('button', { name: 'Pack my proof' }).click()
  await expect(page.getByText('Your proof is packed')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Share or save/ }).click()])
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await other.newPage()
  await open(p, '2027-01-09T09:00')
  await p.goto('/keep')
  const back = p.getByLabel('Bring a backup back')
  await back.setInputFiles(await file.path())
  await expect(p.getByText('Your record: 1 photo and 1 reel')).toBeVisible()
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expect(p.getByText('Back in your record: 2.')).toBeVisible()
  await back.setInputFiles(await file.path())
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expect(p.getByText('All of it is in your record already.')).toBeVisible()
  await p.goto('/record')
  await expect(p.locator('.r-box.has2')).toHaveCount(1)
  await p.locator('.r-box.has2').click()
  await expect(p.locator('dialog .r-item')).toHaveCount(2)
  await expect(p.locator('dialog')).toContainText('Sat 2 Jan')
  await other.close()
})

test('a full phone is told plainly, and the picture can still be saved', async ({ page }) => {
  await book(page)
  const { photo } = await camera(page)
  await page.evaluate(() => {
    const full = () => {
      throw new DOMException('no room', 'QuotaExceededError')
    }
    IDBObjectStore.prototype.add = full
    IDBObjectStore.prototype.put = full
  })
  await page.locator('.r-here .r-go input').setInputFiles(photo)
  const lost = page.locator('.r-lost')
  await expect(lost).toBeVisible()
  await expect(count(page)).toContainText(/^0\s*of/)
  const [file] = await Promise.all([page.waitForEvent('download'), lost.getByRole('button', { name: /Save the photo/ }).click()])
  expect(readFileSync(await file.path()).equals(photo.buffer)).toBe(true)
})

test('every target on the page is large enough for a thumb', async ({ page }) => {
  await book(page)
  const small = await page.locator('.record button, .record label, .record summary').evaluateAll((all) =>
    all
      .map((e) => ({ r: e.getBoundingClientRect(), t: (e.textContent ?? '').trim().slice(0, 30) }))
      .filter(({ r }) => r.width > 0 && (r.height < 48 || r.width < 48))
      .map(({ r, t }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
  )
  expect(small).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('a journey of his own: the photo lands in the state he is in, the struck match stays, and nothing is lost with the journey', async ({
  page,
}) => {
  await page.goto('/new')
  await page.locator('.j-ask textarea').fill('from pune: goa 2 days, kerala 3 days')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.getByRole('button', { name: 'Start this journey' }).click()
  await expect(page).toHaveURL(/\/j\/[\w-]+$/)
  const id = new URL(page.url()).pathname.split('/')[2]
  const { photo, reel } = await camera(page)
  // The second state, although the first one is still open.
  await page.goto(`/record/${id}/KL`)
  const here = page.locator('.r-here')
  await expect(here).toContainText('Kerala')
  await expect(here).toContainText('Kochi')
  await here.locator('.r-go input').setInputFiles(photo)
  await expect(here.locator('.r-go')).toContainText('Now a reel')
  await here.locator('.r-go input').setInputFiles(reel)
  await expect(here).toContainText('Kerala is struck')
  await page.waitForTimeout(1200)
  await expect(here).toContainText('Kerala is struck')
  await expect(page.getByRole('button', { name: /^Kerala: photo and reel kept/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Goa: nothing yet/ })).toBeVisible()

  // Without a state in the address the first open one is shown, and only a tap goes on.
  await page.goto('/record/all')
  await expect(count(page)).toContainText(/^1\s*of 28/)
  await here.locator('.r-go input').setInputFiles(photo)
  await here.locator('.r-go input').setInputFiles(reel)
  await expect(count(page)).toContainText(/^2\s*of 28/)
  await expect(here).toContainText('is struck')
  await here.getByRole('button', { name: /^Next: / }).click()
  await expect(here.locator('.r-go')).toContainText('Take the photo')

  await page.goto(`/j/${id}`)
  await page.getByRole('button', { name: 'Delete this one' }).click()
  await page.getByRole('button', { name: 'Delete it' }).click()
  await expect(page).toHaveURL(/\/new$/)
  await expect(page.getByRole('heading', { name: 'Where do you want to go?' })).toBeVisible()
  await page.goto('/go')
  await page.getByRole('link', { name: /My record: 2 of 28/ }).click()
  await expect(count(page)).toContainText(/^2\s*of 28/)
})

test('a state left out of the plan keeps its picture in sight and in the packed proof', async ({ page }) => {
  await page.clock.setSystemTime(ist('2027-03-05T07:30'))
  await page.goto('/new')
  await page.locator('.j-ask textarea').fill('From Pune by bus: Goa 2 days')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.getByRole('button', { name: 'Start this journey' }).click()
  await expect(page).toHaveURL(/\/j\/[\w-]+$/)
  await page.goto(`/record/${new URL(page.url()).pathname.split('/')[2]}`)
  const { photo } = await camera(page)
  await page.locator('.r-here .r-go input').setInputFiles(photo)
  await expect(page.locator('.r-box.has1')).toHaveCount(1)
  // As if the plan had gone there when he took it, and does not any more.
  await page.evaluate(
    () =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open('aawara-shelf')
        r.onsuccess = () => {
          const t = r.result.transaction('proof', 'readwrite')
          const s = t.objectStore('proof')
          s.openCursor().onsuccess = (e) => {
            const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result
            if (c) c.update({ ...c.value, code: 'MZ' })
          }
          t.oncomplete = () => {
            r.result.close()
            ok()
          }
          t.onerror = () => no(t.error)
        }
      }),
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Kept, but not counted' })).toBeVisible()
  await expect(page.locator('.r-rest .r-box.has1')).toHaveCount(1)
  await expect(count(page)).toContainText(/^0\s*of/)
  await page.locator('.r-rest .r-box').click()
  await expect(page.getByRole('dialog')).toContainText('Mizoram')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Pack my proof' }).click()
  await expect(page.getByText('Your proof is packed')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Share or save/ }).click()])
  const zip = readFileSync(await file.path())
  expect(zip.includes('MZ-photo-1.jpg')).toBe(true)
  expect(zip.includes(photo.buffer)).toBe(true)
})
