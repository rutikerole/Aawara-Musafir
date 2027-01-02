import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { EYES, eyes } from '../../src/ask/ready'

it('keeps the part that reads pictures under the version it really has, on the page and in the service worker', () => {
  const { version } = JSON.parse(readFileSync('node_modules/tesseract.js/package.json', 'utf8'))
  expect(EYES).toBe(`ocr-${version}`)
  expect(readFileSync('src/sw.js', 'utf8')).toContain(`const O = '${EYES}'`)
})
it('fetches early exactly the files that tesseract.js would ask for', () => {
  const build = readFileSync('vite.config.ts', 'utf8')
  for (const u of eyes()) expect(build).toContain(u.replace('/ocr/', '').replace(/-(?:relaxedsimd-|simd-)?lstm.*/, ''))
})
