import { expect, type Page, test } from '@playwright/test'

/** A journey he makes himself: words, a photo, a PDF, then the plan, then the days. Nothing here knows the real trip. */
const errors = (page: Page) => {
  const list: string[] = []
  page.on('pageerror', (e) => list.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/interest-cohort/.test(m.text())) list.push(m.text())
  })
  return list
}
const slips = (page: Page) => page.locator('.j-slips li b')
const open = async (page: Page) => {
  await page.goto('/new')
  await expect(page.getByRole('heading', { name: 'Where do you want to go?' })).toBeVisible()
}
/** The picture of a plan, drawn by the browser itself, so that no file has to be kept for it. */
const plan = (page: Page, lines: string[]) =>
  page.evaluate(async (l) => {
    const c = document.createElement('canvas')
    c.width = 900
    c.height = 120 + l.length * 70
    const g = c.getContext('2d') as CanvasRenderingContext2D
    g.fillStyle = '#f3e3bd'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#222'
    g.font = 'bold 34px Arial'
    l.forEach((t, i) => {
      g.fillText(t, 60, 90 + i * 70)
    })
    return c.toDataURL('image/png').split(',')[1] as string
  }, lines)
/** The smallest PDF with words in it. */
const pdf = (lines: string[]) => {
  const text = `BT /F1 20 Tf 60 760 Td 28 TL ${lines.map((l) => `(${l}) Tj T*`).join(' ')} ET`
  const parts = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${text.length}>>stream\n${text}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ]
  let out = '%PDF-1.4\n'
  const at = parts.map((p, i) => {
    const o = out.length
    out += `${i + 1} 0 obj${p}endobj\n`
    return o
  })
  const x = out.length
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
  return Buffer.from(out)
}

test('from a sentence to the first day, and the days bend when he is late', async ({ page }) => {
  const bad = errors(page)
  await open(page)
  await page.locator('.j-ask textarea').fill('From Delhi: 2 days in Jaipur, Pushkar 1 day, Udaipur 2 days')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible()
  await expect(slips(page)).toHaveText(['Jaipur', 'Pushkar', 'Udaipur'])
  await expect(page.locator('.j-cells b')).toHaveText(['Delhi', 'Today', '5 days'])

  // One place more, and one earlier.
  await page.getByRole('button', { name: 'Add a place' }).click()
  await page.getByLabel('Town or state').fill('jodhp')
  await page.locator('.j-hits button').first().click()
  await expect(slips(page)).toHaveText(['Jaipur', 'Pushkar', 'Udaipur', 'Jodhpur'])
  await page.locator('.j-slips button').nth(3).click()
  await page.getByRole('button', { name: 'Earlier' }).click()
  await page.getByRole('button', { name: 'Good' }).click()
  await expect(slips(page)).toHaveText(['Jaipur', 'Pushkar', 'Jodhpur', 'Udaipur'])

  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await expect(page.getByRole('heading', { name: 'Your plan' })).toBeVisible()
  await expect(page.locator('.j-sights li').first()).toBeVisible()
  await expect(page.locator('.j-photo a').first()).toContainText('Photo:')
  await expect(page.locator('.j-hop').first()).toContainText('Rough guess')
  // Back is one question back, and nothing is lost.
  await page.goBack()
  await expect(slips(page)).toHaveCount(4)
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.getByRole('button', { name: 'Start this journey' }).click()

  await expect(page).toHaveURL(/\/j\/[\w-]+$/)
  await expect(page.locator('h1')).toHaveText('Jaipur')
  await expect(page.locator('.when')).toHaveText('Day 1 of 6')
  await page.locator('.j-sight').first().click()
  await expect(page.locator('.j-sight').first()).toHaveAttribute('aria-pressed', 'true')
  // The stamp must not push the page wider than the phone.
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => innerWidth)).toBe(390)
  await page.getByRole('button', { name: 'I am late, or want to skip' }).click()
  await page.getByRole('button', { name: /I stay one more day/ }).click()
  await expect(page.locator('.when')).toHaveText('Day 1 of 7')
  await page.getByRole('button', { name: 'I am late, or want to skip' }).click()
  await page.getByRole('button', { name: /I skip Pushkar/ }).click()
  await expect(page.locator('.j-way-list b')).toHaveText(['Jaipur', 'Jodhpur', 'Udaipur'])
  // It is still there after the phone has closed the page.
  await page.reload()
  await expect(page.locator('.when')).toHaveText('Day 1 of 6')
  await expect(page.locator('.j-sight').first()).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Delete this one' }).click()
  await page.getByRole('button', { name: 'Delete it' }).click()
  await expect(page).toHaveURL(/\/new$/)
  expect(bad).toEqual([])
})

test('a photo of a plan is read on the phone, with its misspelt names', async ({ page }) => {
  test.setTimeout(120_000)
  const bad = errors(page)
  const away: string[] = []
  await open(page)
  page.on('request', (r) => {
    if (r.method() !== 'GET' || !/^(blob:|data:|http:\/\/localhost)/.test(r.url())) away.push(r.url())
  })
  const png = await plan(page, ['1. Rajsthan', '2. Gujrat', '3. Madhya Pradsh', '4. Chattisgarh', '4. Jharkhnd', '6. West Bengl'])
  await page.locator('[data-plan]').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByText('Your plan does not leave this phone.')).toBeVisible()
  await expect(slips(page)).toHaveText(['Rajasthan', 'Gujarat', 'Madhya Pradesh', 'Chhattisgarh', 'Jharkhand', 'West Bengal'], {
    timeout: 90_000,
  })
  await expect(page.locator('.j-notes')).toContainText('The number 4 stands there more than once')
  expect(away).toEqual([])
  expect(bad).toEqual([])
})

test('a PDF with words, and a file that is no plan', async ({ page }) => {
  const bad = errors(page)
  await open(page)
  await page.locator('[data-plan]').setInputFiles({
    name: 'plan.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['My summer in the south', 'Day 1-2: Kochi', 'Day 3: Munnar', 'Day 4-6: Madurai and the old temple']),
  })
  await expect(slips(page)).toHaveText(['Kochi', 'Munnar', 'Madurai'], { timeout: 60_000 })
  await expect(page.locator('.j-slips em')).toHaveText(['2 days', '1 day', '3 days'])
  await page.goBack()
  await page
    .locator('[data-plan]')
    .setInputFiles({ name: 'song.txt', mimeType: 'text/plain', buffer: Buffer.from('la la la, the road is long') })
  await expect(page.locator('.warn')).toContainText('no town or state')
  expect(bad).toEqual([])
})

test('28 states in five days: he is told that it does not work', async ({ page }) => {
  await open(page)
  await page.locator('.j-ask textarea').fill('28 states in 5 days')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await expect(slips(page)).toHaveCount(28)
  await expect(page.locator('.warn').first()).toContainText('This does not work')
})

test('"8 states from Mumbai": they are picked for him, and a long way takes its day', async ({ page }) => {
  const bad = errors(page)
  await open(page)
  await page.locator('.j-ask textarea').fill('i want to visit 8 states in 15 days from mumbai')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await expect(slips(page)).toHaveCount(8)
  await expect(page.locator('.j-cells b')).toHaveText(['Mumbai', 'Today', '15 days'])
  await expect(page.locator('.j-notes')).toContainText('nearest to Mumbai')

  await open(page)
  await page.locator('.j-ask textarea').fill('kochi 2 days, chennai 2 days from pune')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  // Pune to Kochi is a day and a night. Kochi to Chennai, 11 to 18 hours, takes its day as well.
  await expect(page.locator('.j-cells')).toContainText('2 days on the way')
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await expect(page.getByText('Then home to Pune')).toBeVisible()
  await page.getByRole('button', { name: 'Start this journey' }).click()
  await expect(page.locator('h1')).toHaveText('On the way to Kochi')
  await expect(page.locator('.when')).toHaveText('Day 1 of 6, from Pune')
  // No photo of a state he is not in yet.
  await expect(page.getByRole('link', { name: /reel of/ })).toHaveCount(0)
  // The next journey begins with an empty box, and the website leads back into this one.
  const here = new URL(page.url()).pathname
  await page.goto('/new')
  await expect(page.locator('.j-ask textarea')).toHaveValue('')
  await expect(page.getByText('Go on with my last list')).toHaveCount(0)
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Open my trip' })).toHaveAttribute('href', here)
  expect(bad).toEqual([])
})

test('what an outside look found: bus, a place to skip, a budget, the way back, a photo that says where it is', async ({ page }) => {
  const bad = errors(page)
  await open(page)
  await page.locator('.j-ask textarea').fill('Pune to Goa by bus, then Hampi, then Kerala for 8 days, low budget, skip Bangalore')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await expect(page.locator('.j-cells b')).toHaveText(['Pune', 'Today', '8 days'])
  await expect(slips(page)).toHaveCount(3)
  await expect(slips(page)).toContainText(['Goa', 'Hampi', 'Kerala'])
  await expect(page.locator('.j-wish')).toContainText('By bus')
  await expect(page.locator('.j-wish')).toContainText('As cheap as it goes')
  await expect(page.locator('.j-wish .no')).toHaveText('Bengaluru')
  // The button never lies on the last thing of the page.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  const [add, bar] = await Promise.all([
    page.getByRole('button', { name: 'Add a place' }).boundingBox(),
    page.locator('.thumb').boundingBox(),
  ])
  expect((add?.y ?? 0) + (add?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.locator('.j-head', { hasText: 'Hampi' }).click()
  await expect(page.locator('.j-photo figcaption b')).toContainText('Hampi')
  await expect(page.locator('.j-photo figcaption')).not.toContainText('Not Hampi')

  await open(page)
  await page.locator('.j-ask textarea').fill('mumbai se nikalna hai 5 jan ko, manali aur kasol 6 din, wapas mumbai, budget 15000')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await expect(page.locator('.j-cells b').first()).toHaveText('Mumbai')
  await expect(page.locator('.j-wish')).toContainText('Back to Mumbai')
  await expect(page.locator('.j-wish')).toContainText('₹15,000')
  await expect(page.locator('main')).not.toContainText('do not know')
  expect(bad).toEqual([])
})

test('no trip on this phone: the first screen has no hole, whatever address he opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  for (const at of ['/journal', '/money', '/go']) {
    await page.goto(at)
    await expect(page.locator('.door.new')).toBeVisible()
    await page.waitForTimeout(900)
    const gap = await page.evaluate(() => {
      const land = document.querySelector('.stage')?.getBoundingClientRect().bottom ?? 0
      const ground = document.querySelector('.doors .ground')?.getBoundingClientRect().top ?? 0
      return Math.abs(ground - land)
    })
    expect(gap, at).toBeLessThan(12)
  }
})
