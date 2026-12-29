import { expect, open, readyOffline, test } from './kit'
import { expectSaid, onDisk, smallPhone } from './steady-kit'

test('a really full phone: the room set aside is used, and every small tap is kept', async ({ page, context }) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-02T08:50')
  await expect.poll(async () => (await onDisk(page, 'kv')).some((r) => r.k === 'ballast')).toBe(true)
  await page.goto('/icon.svg')
  await phone.fill({ spare: true })
  await page.goto('/body')
  await page.locator('.tile', { hasText: 'Water' }).click()
  await expect(page.locator('main .glasses')).toHaveAttribute('aria-label', '1 of 8 glasses')
  await page.goto('/go')
  await page.getByRole('button', { name: /Log water/ }).click()
  const sheet = page.locator('dialog')
  await sheet.getByRole('button', { name: '7', exact: true }).click()
  await expect(sheet).toContainText('Slept 7 h')
  await sheet.getByRole('button', { name: '6', exact: true }).click()
  await expect(sheet).toContainText('Slept 6 h')
  await sheet.getByLabel('Amount in rupees').fill('120')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet.getByLabel('Amount in rupees')).toHaveValue('')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.goto('/papers')
  await page.getByLabel('Aadhaar, number or note').fill('in the blue pocket')
  await page.goto('/lists')
  await page.locator('details[open] .check').first().click()
  await expect(page.locator('details[open] .check.on')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('details[open] .check.on')).toHaveCount(1)
  expect(await onDisk(page, 'tickets')).toMatchObject([{ pnr: '4512378906', status: 'booked' }])
  expect(await onDisk(page, 'papers')).toMatchObject([{ number: 'in the blue pocket' }])
  expect(await onDisk(page, 'money')).toMatchObject([{ amount: 120 }])
  // one night is one number
  expect((await onDisk(page, 'body')).filter((r) => r.kind === 'sleep')).toMatchObject([{ value: 6 }])
})

test('not one byte left: every tap that cannot be kept says so, on top of everything, and what he typed stays', async ({
  page,
  context,
}) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-02T08:50')
  await page.goto('/icon.svg')
  await phone.fill()
  await page.goto('/go')
  const head = page.locator('main h1.huge')
  const before = await head.innerText()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expectSaid(page, /not (kept|saved)/i)
  await expect(head).toHaveText(before)
  await page.reload()
  await page.getByRole('button', { name: /Log water/ }).click()
  const sheet = page.locator('dialog')
  for (const tap of [
    () => sheet.locator('.tile').first().click(),
    () => sheet.getByRole('button', { name: '7', exact: true }).click(),
    () => sheet.getByRole('button', { name: 'Fine', exact: true }).click(),
    async () => {
      await sheet.getByLabel('Amount in rupees').fill('120')
      await sheet.getByRole('button', { name: 'Save' }).click()
    },
  ]) {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('toast', { detail: { msg: '' } })))
    await tap()
    await expectSaid(page, /not (kept|saved)/i)
  }
  await expect(sheet.getByLabel('Amount in rupees')).toHaveValue('120')
  await expect(sheet.locator('.glasses')).toHaveAttribute('aria-label', '0 of 8 glasses')

  await page.goto('/fix?why=late')
  await page.getByRole('button', { name: 'Change the plan to this' }).first().click()
  await expectSaid(page, /not (kept|saved)/i)
  await expect(page).toHaveURL(/fix/)

  await page.goto('/lists')
  await page.locator('details[open] .check').first().click()
  await expectSaid(page, /not (kept|saved)/i)
  await expect(page.locator('details[open] .check.on')).toHaveCount(0)

  await page.goto('/keep')
  await page.getByRole('button', { name: 'Make a recovery code' }).click()
  await expectSaid(page, /not (kept|saved)/i)
})

test('not one byte left: a number typed on a ticket is still there after the app was killed, and lands once there is room', async ({
  page,
  context,
}) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-02T08:50')
  await page.goto('/icon.svg')
  await phone.fill()
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await expectSaid(page, /full/i)
  await page.goto('/papers')
  await page.getByLabel('Aadhaar, number or note').fill('blue pocket')
  await expectSaid(page, /full/i)
  await page.goto('/tickets/T3')
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('4512378906')
  await page.goto('/papers')
  await expect(page.getByLabel('Aadhaar, number or note')).toHaveValue('blue pocket')
  await phone.free()
  // the browser notices the new room after a while
  await expect
    .poll(
      async () => {
        await page.reload()
        await page.waitForTimeout(300)
        return (await onDisk(page, 'tickets')).map((t) => t.pnr).join()
      },
      { timeout: 30_000, intervals: [1500] },
    )
    .toBe('4512378906')
  await expect.poll(async () => (await onDisk(page, 'papers')).map((t) => t.number).join()).toBe('blue pocket')
})

test('the backup still comes out of a phone that is full, and it does not claim to have failed', async ({ page, context }) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-02T20:00')
  await page.goto('/journal/2027-01-02')
  await page.getByLabel('Your thoughts').fill('Carried out of a full phone.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.goto('/icon.svg')
  await phone.fill()
  await page.goto('/keep')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()])
  const fs = await import('node:fs')
  expect(fs.readFileSync(await dl.path()).toString('utf8')).toContain('Carried out of a full phone.')
  await expectSaid(page, /Downloads/)
})

test('a full phone, a killed tab, and words that only exist in the second copy: the page still opens and shows them', async ({
  page,
  context,
}) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('The first half of a long evening, already on the disk.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.goto('/icon.svg')
  await phone.fill()
  // The last words before the kill reached only the second copy.
  await page.evaluate(() => {
    const k = 'aawara.wal.2027-01-05'
    const w = JSON.parse(localStorage.getItem(k) as string)
    localStorage.setItem(
      k,
      JSON.stringify({ ...w, text: 'Quite another evening, typed over the first one.', rev: w.rev + 9, at: w.at + 5000 }),
    )
  })
  await page.goto('/journal/2027-01-05')
  await expect(page.getByLabel('Your thoughts')).toHaveValue('Quite another evening, typed over the first one.')
  await expect(page.locator('.save')).toContainText('Your words are safe')
  await page.getByLabel('Your thoughts').fill('Quite another evening, typed over the first one. And on.')
  await page.reload()
  await expect(page.getByLabel('Your thoughts')).toHaveValue('Quite another evening, typed over the first one. And on.')
})

test('a ticket on a full phone: the scenery of the world makes room for it', async ({ page, context }) => {
  const phone = await smallPhone(context, page)
  await open(page, '2027-01-02T08:50')
  await readyOffline(page)
  // Twelve megabytes of scenery, fetched on a good day.
  await page.evaluate(async () => {
    const w = await caches.open('world')
    for (let i = 0; i < 12; i++) await w.put(`/photos/x${i}.webp`, new Response(new Uint8Array(1_000_000)))
  })
  await page.goto('/icon.svg')
  await phone.fill({ spare: true, room: 200_000 })
  await page.goto('/tickets/T3')
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(3_000_000, 7)])
  await page.setInputFiles('main input[type=file] >> nth=0', { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(page.locator('main')).toContainText('Keeping it safe')
  await expect(page.locator('main').getByRole('link', { name: 'Open ticket.pdf' })).toBeVisible({ timeout: 20_000 })
  const [f] = await onDisk<{ size: number; id: string }>(page, 'files')
  expect(f?.size).toBe(pdf.length)
  expect(await onDisk(page, 'tickets')).toMatchObject([{ files: [f?.id], status: 'booked' }])
})
