import { expect, ist, open, test } from './kit'
import { onDisk } from './steady-kit'

// A microphone that hums, given by the browser, and the permission already given. This needs a browser of its own.
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})
test('the tab dies while he speaks: what he said until a few seconds before is on the page and plays', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByRole('button', { name: 'Speak' }).click()
  await expect.poll(async () => (await onDisk<{ size: number }>(page, 'files')).length, { timeout: 15_000 }).toBe(1)
  await page.close({ runBeforeUnload: false })
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-05T21:00'))
  await p.goto('/journal/2027-01-05')
  await expect(p.locator('.voice audio')).toHaveCount(1)
  const [row] = await onDisk<{ size: number }>(p, 'files')
  expect(row?.size).toBeGreaterThan(1000)
  const plays = () =>
    p.locator('.voice audio').evaluate(async (e) => {
      const a = e as HTMLAudioElement
      a.muted = true
      await a.play()
      return a.error === null
    })
  expect(await plays()).toBe(true)
})
