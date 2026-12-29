import { createHash } from 'node:crypto'
import { defineConfig } from '@playwright/test'

/** An invented phrase, for tests only. */
export const PHRASE = 'TESTT-TESTT-TESTT-TESTT'
const token = createHash('sha256')
  .update(`aawara-token:${PHRASE.replace(/-/g, '')}`)
  .digest('hex')
const key = createHash('sha256').update(token).digest('hex')

/** Several builds can be tested side by side: AW_DIST=dist-map AW_PORT=4300 npx playwright test */
export const PORT = Number(process.env.AW_PORT ?? 4173)
export const DIST = process.env.AW_DIST ?? 'dist'
const serve = `node scripts/serve.mjs --dir ${DIST} --port`

export default defineConfig({
  outputDir: `test-results/${PORT}`,
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    timezoneId: 'America/New_York',
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    { command: `${serve} ${PORT}`, port: PORT, reuseExistingServer: true },
    { command: `${serve} ${PORT + 1} --store .cache/test-store-${PORT} --key ${key}`, port: PORT + 1, reuseExistingServer: true },
  ],
})
