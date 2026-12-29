import { createHash } from 'node:crypto'
import { defineConfig } from '@playwright/test'

/** An invented phrase, for tests only. */
export const PHRASE = 'TESTT-TESTT-TESTT-TESTT'
const token = createHash('sha256')
  .update(`aawara-token:${PHRASE.replace(/-/g, '')}`)
  .digest('hex')
const key = createHash('sha256').update(token).digest('hex')

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    timezoneId: 'America/New_York',
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    { command: 'node scripts/serve.mjs --port 4173', port: 4173, reuseExistingServer: true },
    { command: `node scripts/serve.mjs --port 4174 --store .cache/test-store --key ${key}`, port: 4174, reuseExistingServer: true },
  ],
})
