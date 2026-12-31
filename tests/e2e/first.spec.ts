import { stat } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { fixture } from '../fixture'
import { expect, ist, open, test } from './kit'

/** The first screen, half asleep: what now, what leaves next, where he sleeps, what he must do himself. */
const at = async (page: Page, when: string) => {
  await page.clock.setSystemTime(ist(when))
  await page.goto('/go')
}
const withPack = async (page: Page, when: string, change: (p: ReturnType<typeof fixture>) => void) => {
  const p = fixture()
  change(p)
  await page.clock.setSystemTime(ist(when))
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', {
    name: 'trip.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  })
  await expect(page.locator('.tabs')).toBeVisible()
}
const TODO = [
  { id: 'far', title: 'Book a room', why: 'Any room.', by: '2027-01-02T10:00' },
  {
    id: 'soon',
    title: 'Apply for the permit',
    why: 'The office is shut for three days.',
    by: '2026-12-30T18:00',
    mark: 'the office closes',
  },
]

test('the most urgent thing to do is the headline, and it stays until he ticks it', async ({ page }) => {
  await withPack(page, '2026-12-30T09:00', (p) => Object.assign(p, { todo: TODO }))
  const h1 = page.locator('h1')
  await expect(h1).toHaveText('Apply for the permit')
  await expect(page.getByText('Today by 18:00, in 9 h.').first()).toBeVisible()
  await page.reload()
  await expect(h1).toHaveText('Apply for the permit')
  await page.getByRole('button', { name: 'Done, next one' }).click()
  await expect(h1).toHaveText('Book a room')
  // A wrong tap comes back.
  await page.getByRole('button', { name: /undo/i }).click()
  await expect(h1).toHaveText('Apply for the permit')
  await page.getByRole('button', { name: 'Done, next one' }).click()
  await expect(h1).toHaveText('Book a room')
  await page.reload()
  await expect(h1).toHaveText('Book a room')
})

test('on the road a to-do that is late is still on the first screen, and says so', async ({ page }) => {
  await withPack(page, '2027-01-01T12:00', (p) => Object.assign(p, { todo: TODO }))
  const row = page.locator('.glance li', { hasText: 'To do' })
  await expect(row).toContainText('Apply for the permit')
  await expect(row).toContainText('Late: was due Wed 30 Dec, 18:00.')
  await page.getByRole('button', { name: 'Done: Apply for the permit' }).click()
  await expect(row).toContainText('Book a room')
})

for (const [w, h] of [
  [360, 640],
  [390, 844],
] as const)
  test(`next, sleep and book are seen without scrolling at ${w}x${h}, at any hour`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await open(page, '2026-12-31T04:00')
    for (const when of [
      '2026-12-31T04:00',
      '2026-12-31T13:00',
      '2027-01-01T02:00',
      '2027-01-01T18:00',
      '2027-01-02T09:00',
      '2027-01-03T23:30',
    ]) {
      await page.clock.setSystemTime(ist(when))
      await page.goto('/go')
      await expect(page.locator('h1')).toBeVisible()
      const bar = (await page.locator('.thumb').boundingBox())?.y ?? 0
      for (const word of ['Next', 'Sleep', 'Book']) {
        const box = await page.locator('.glance li', { hasText: word }).first().boundingBox()
        expect(box, `${when} ${word}`).toBeTruthy()
        expect((box?.y ?? 0) + (box?.height ?? 0), `${when} ${word} stands above the buttons`).toBeLessThanOrEqual(bar)
      }
    }
  })

test('days without a word: it asks where he is before it says anything else, and one tap mends the plan', async ({ page }) => {
  await open(page, '2027-01-01T09:00')
  // He took a later way on the first day, which breaks the next journey, and never opened the app again.
  const legs = fixture().legs
  await page.evaluate(
    (id) =>
      new Promise<void>((ok) => {
        const r = indexedDB.open('aawara')
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite')
          t.objectStore('kv').put({ k: 'ops', v: [{ kind: 'option', id: `opt-${id}`, legId: id, option: 1, later: 1 }] })
          t.oncomplete = () => ok()
        }
      }),
    legs[0]?.id,
  )
  await page.clock.setSystemTime(ist('2027-01-04T12:00'))
  await page.goto('/go')
  await expect(page.locator('h1')).toHaveText('Tell me where you are')
  await expect(page.locator('.glance li', { hasText: 'Sleep' })).toContainText('I do not know')
  await page.getByRole('button', { name: /^I am .*, as planned$/ }).click()
  await expect(page.locator('h1')).not.toHaveText('Tell me where you are')
  await expect(page.locator('.glance li', { hasText: 'Sleep' })).not.toContainText('I do not know')
})

test('ill: first what helps him, then the plan', async ({ page }) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/fix?why=ill')
  await expect(page.getByText('First you, then the plan')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Fever' })).toHaveAttribute('href', '/help/fever')
  await expect(page.locator('a[href="tel:108"]').first()).toBeVisible()
  const first = await page.getByText('First you, then the plan').boundingBox()
  const plan = await page
    .getByRole('button', { name: /Change the plan/ })
    .first()
    .boundingBox()
  expect(first?.y ?? 0).toBeLessThan(plan?.y ?? 0)
})

test('"I am on it" begins the ride and does not end it, and a late train is not in before it is in', async ({ page }) => {
  // Out at 14:00, in at 20:00 on paper, and lately at 21:10.
  await withPack(page, '2027-01-06T14:05', (p) => {
    for (const l of p.legs) if (l.primary.dep === '14:00') Object.assign(l.primary, { lately: '21:10' })
  })
  const head = page.locator('main h1')
  const main = page.locator('.btn.main').last()
  await page.getByRole('button', { name: 'I am on it' }).click()
  await expect(page.getByText('Good. Have a safe ride.')).toBeVisible()
  for (const t of ['14:30', '17:00', '19:00']) {
    await page.clock.setSystemTime(ist(`2027-01-06T${t}`))
    await page.goto('/go')
    await expect(head).toContainText('On the way to Town 8')
    await expect(main).toHaveText(/ticket/)
  }
  // Past the hour on paper, and still rolling.
  await page.clock.setSystemTime(ist('2027-01-06T20:30'))
  await page.goto('/go')
  await expect(head).toContainText('On the way to Town 8')
  await expect(page.locator('.riding')).toContainText('On paper it came in at 20:00. Lately it was about 21:10')
  await page.getByRole('button', { name: 'I have arrived' }).click()
  await expect(page.getByText('Good. Here is the next thing.')).toBeVisible()
  await expect(head).not.toContainText('On the way')
  await page.goto('/go')
  await expect(head).not.toContainText('On the way')
})

test('once "Sleep" is ticked it says sleep until morning, not "wash and charge" and not "you are free"', async ({ page }) => {
  await withPack(page, '2027-01-05T22:30', (p) => {
    for (const d of p.days) for (const x of d.timeline) if (/breakfast/i.test(x.text)) x.at = '08:15'
  })
  const head = page.locator('main h1')
  await expect(head).toHaveText('Sleep. Alarm for 08:15')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByText('Done. Here is the next thing.')).toBeVisible()
  for (const t of ['2027-01-05T22:31', '2027-01-06T01:00', '2027-01-06T04:00', '2027-01-06T05:20']) {
    await page.clock.setSystemTime(ist(t))
    await page.goto('/go')
    await expect(head).toHaveText(/^Sleep\. Nothing until \d\d:\d\d$/)
  }
})

test('"Sleep" does not stand above a train without a ticket whose chart is made before the alarm rings', async ({ page }) => {
  await withPack(page, '2027-01-05T23:50', (p) => {
    for (const d of p.days) for (const x of d.timeline) if (/breakfast/i.test(x.text)) x.at = '08:15'
    const l = p.legs.find((x) => x.date === '2027-01-06')
    if (l) {
      l.primary.dep = '14:15'
      l.primary.mode = 'train'
      l.primary.book.rule = 'general'
    }
  })
  const head = page.locator('main h1')
  if (await page.getByRole('button', { name: 'Done', exact: true }).count())
    await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(head).toHaveText(/^Book .+ first\. Then sleep\.$/)
  await expect(page.locator('main')).toContainText('Its chart is made at 04:15')
  await expect(page.locator('main')).toContainText('IRCTC rests from 23:45 to 00:20')
  // The chart is made: nothing left that cannot wait for the morning.
  await page.clock.setSystemTime(ist('2027-01-06T04:20'))
  await page.goto('/go')
  await expect(head).toHaveText(/^Sleep\. Nothing until \d\d:\d\d$/)
})

test('at midnight the list says that the railway site is shut for half an hour', async ({ page }) => {
  await withPack(page, '2026-12-30T23:50', (p) => {
    p.todo = [
      { id: 'x', title: 'Book the first train', why: 'Seats are going.', by: '2026-12-31T04:00', url: 'https://www.irctc.co.in/' },
    ] as typeof p.todo
  })
  const main = page.locator('main')
  await expect(main).toContainText('IRCTC rests every night from 23:45 to 00:20')
  await page.clock.setSystemTime(ist('2026-12-31T00:25'))
  await page.goto('/go')
  await expect(main).toContainText('Book the first train')
  await expect(main).not.toContainText('IRCTC rests')
})

test('any picture becomes a photo that the permit forms take, without signal', async ({ page, context }) => {
  await open(page, '2026-12-30T19:00')
  await page.goto('/permits')
  await context.setOffline(true)
  // A picture as a phone takes it: big, and full of small detail.
  const big = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 3000
    c.height = 4000
    const g = c.getContext('2d') as CanvasRenderingContext2D
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `hsl(${(i * 37) % 360} 50% ${40 + (i % 40)}%)`
      g.fillRect((i * 997) % 3000, (i * 613) % 4000, 90, 90)
    }
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.95))
    return [...new Uint8Array(await (b as Blob).arrayBuffer())]
  })
  await page.setInputFiles('.form-photo input[type=file]', { name: 'me.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big) })
  await expect(page.locator('.form-photo canvas')).toBeVisible()
  await page.getByLabel('Closer').fill('2')
  const down = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save it for the form' }).click()
  const { size } = await stat(await (await down).path())
  expect(size).toBeGreaterThan(20_000)
  expect(size).toBeLessThan(50_000)
  await expect(page.locator('.form-photo')).toContainText(/Saved as permit-photo.jpg, \d\d KB/)
})

test('"I got there another way" can be taken back, with the tap itself and from the road', async ({ page }) => {
  await open(page, '2027-01-01T14:10')
  const miss = async () => {
    await page.getByRole('button', { name: /^It broke/ }).click()
    await page.getByRole('button', { name: 'I missed it, or it did not go', exact: true }).click()
  }
  await miss()
  // The night bus comes in after the ride that follows has gone.
  const more = page.getByRole('button', { name: /^\d+ more$/ })
  if (await more.count()) await more.first().click()
  await page.locator('dialog .option', { hasText: 'Night bus' }).last().getByRole('button', { name: 'Take this' }).click()
  const other = page.getByRole('button', { name: /^I got to .* another way$/ })
  await expect(other).toBeVisible()
  // The advice for the whole plan is worked out a moment after the list.
  await expect(page.getByText('What I would do')).toBeVisible()
  const before = await page.locator('main').innerText()
  await other.click()
  await expect(other).toBeHidden()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(other).toBeVisible()
  await expect.poll(() => page.locator('main').innerText()).toBe(before)
  await other.click()
  await expect(other).toBeHidden()
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect(page.locator('.toast')).toContainText('undone')
  await page.goto('/go')
  await expect(other).toBeVisible()
})

test('"Done" on a booking marks the ticket itself, and undo takes both back', async ({ page }) => {
  await withPack(page, '2026-12-30T09:00', (p) => {
    const leg = p.legs[0]!
    Object.assign(p, {
      todo: [
        {
          id: 'one',
          title: 'Book the first train',
          why: 'It fills up.',
          by: '2026-12-30T10:00',
          parts: [{ text: 'The first train', leg: leg.id }],
        },
      ],
    })
  })
  const kept = () =>
    page.evaluate(
      () =>
        new Promise<string[]>((ok) => {
          const r = indexedDB.open('aawara')
          r.onsuccess = () => {
            const q = r.result.transaction('tickets').objectStore('tickets').getAll()
            q.onsuccess = () => {
              r.result.close()
              ok(q.result.map((t: { status: string }) => t.status))
            }
          }
        }),
    )
  await page.getByRole('button', { name: 'Done, next one' }).click()
  await expect.poll(kept).toEqual(['booked'])
  await page.getByRole('button', { name: /undo/i }).click()
  await expect.poll(kept).toEqual(['to-book'])
  await expect(page.locator('h1')).toHaveText('Book the first train')
})

test('ill, said on the first screen: it stays said, no sight before noon, and one tap when he is well', async ({ page }) => {
  await withPack(page, '2027-01-05T09:00', (p) => {
    for (const d of p.days) for (const x of d.timeline) if (d.date === '2027-01-05' && x.kind !== 'move') x.kind = 'see'
  })
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I am ill' }).click()
  await expect(page.locator('main')).toContainText('First you, then the plan')
  // He puts the phone away without choosing a plan.
  await at(page, '2027-01-05T10:30')
  await expect(page.locator('.nudge').first()).toContainText('You are ill')
  await expect(page.locator('main h1')).toContainText(/^Lie down\./)
  await expect(page.locator('main')).toContainText('This can wait:')
  await page.getByRole('button', { name: 'I am well again' }).click()
  await expect(page.locator('main h1')).not.toContainText('Lie down')
  await expect(page.locator('main')).not.toContainText('You are ill')
})

test('before the alarm has rung there is nothing to tick off: sleepy taps never carry him past it', async ({ page }) => {
  await withPack(page, '2027-01-06T04:00', (p) => {
    for (const d of p.days) for (const x of d.timeline) if (/breakfast/i.test(x.text)) x.at = '06:15'
  })
  const thumb = page.locator('.thumb')
  await expect(page.locator('main h1')).toContainText('Sleep')
  await expect(thumb.getByRole('button', { name: 'It broke' })).toBeVisible()
  await expect(thumb.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0)
  await at(page, '2027-01-06T06:20')
  await expect(thumb.getByRole('button', { name: 'Done', exact: true })).toBeVisible()
})

test('a train that is in on paper: "still on it" is one tap, and the plan counts with the delay', async ({ page }) => {
  await withPack(page, '2027-01-05T20:40', (p) => {
    // The next one leaves the same night.
    const leg = p.legs[6]!
    Object.assign(leg, { date: '2027-01-05' })
    Object.assign(leg.primary, { dep: '23:30', arr: '05:00', arrDayOffset: 1 })
  })
  await page.getByRole('button', { name: /^Still on the 90006\?/ }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('How late is it now?')
  await sheet.getByRole('button', { name: '1 h', exact: true }).click()
  await expect(page.locator('main')).toContainText('1 h late')
  await expect(page.locator('main')).toContainText('21:00')
})

test('the button of the first task is in sight on a small phone, however long its text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const why = `Class CC, about Rs 1,255. Look once. ${'Then there is a lot more to say about it, for whoever wants to know. '.repeat(8)}The last word.`
  await withPack(page, '2026-12-30T09:00', (p) =>
    Object.assign(p, { todo: [{ id: 'long', title: 'Book the first train', why, by: '2026-12-30T18:00' }] }),
  )
  const box = await page.getByRole('button', { name: 'Done, next one' }).boundingBox()
  const tabs = await page.locator('.tabs').boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(tabs!.y)
  // Nothing is lost: the rest is one tap away.
  await expect(page.getByText('The last word.')).toBeHidden()
  await page.locator('main details.more summary').first().click()
  await expect(page.getByText('The last word.')).toBeVisible()
})

test('a try has two ends: "No luck" books nothing, "I got it" moves the plan to that train, and undo takes it back', async ({ page }) => {
  const why = 'At 10:00 the seats open.'
  let other = ''
  await withPack(page, '2026-12-30T09:00', (p) => {
    const leg = p.legs.find((l) => l.planB.length > 0)!
    other = `/tickets/${leg.id}`
    const parts = [{ leg: leg.id, text: 'the other one', option: 1 }]
    Object.assign(p, {
      todo: [{ id: 'tk', title: 'Try Tatkal for the other one', why, by: '2026-12-30T10:00', mark: 'Tatkal opens', parts }],
    })
  })
  await expect(page.locator('h1')).toHaveText('Try Tatkal for the other one')
  await expect(page.getByRole('button', { name: 'Done, next one' })).toHaveCount(0)
  await page.getByRole('button', { name: 'No luck' }).click()
  await expect(page.locator('h1')).toHaveText('You are ready. Sleep now.')
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('button', { name: 'I got it' }).click()
  await expect(page.locator('.toast')).toContainText('The whole plan uses this one now')
  await page.goto('/plan')
  await expect(page.locator('main')).toContainText('You changed the plan')
  await page.goto(other)
  await expect(page.locator('main')).toContainText('Booked')
})
