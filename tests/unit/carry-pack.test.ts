import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
// @ts-expect-error a plain script, without types
import { carry } from '../../scripts/carry-pack.mjs'

const env = { VERCEL_ENV: 'production', PACK_ID: 'abcDEF_12345', VERCEL_PROJECT_PRODUCTION_URL: 'example.test' }
const dir = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'carry-')), 'pack')
const site =
  (body: Uint8Array<ArrayBuffer>, type = 'application/octet-stream', status = 200) =>
  async () =>
    new Response(body, { status, headers: { 'content-type': type } })
const sealed = new Uint8Array(20_000).fill(7)

it('a build from git carries the sealed trip over from the live site', async () => {
  const d = dir()
  const asked: string[] = []
  await carry(env, d, async (u: string) => {
    asked.push(u)
    return site(sealed)()
  })
  expect(asked).toEqual(['https://example.test/pack/abcDEF_12345.bin'])
  expect(fs.readFileSync(path.join(d, 'abcDEF_12345.bin')).equals(Buffer.from(sealed))).toBe(true)
})
it('without it the build stops, so the last good site stays online', async () => {
  for (const bad of [site(sealed, 'text/html; charset=utf-8'), site(sealed, 'application/octet-stream', 404), site(sealed.slice(0, 50))]) {
    const d = dir()
    await expect(carry(env, d, bad)).rejects.toThrow('did not give the sealed trip')
    expect(fs.existsSync(d)).toBe(false)
  }
})
it('leaves previews, forks and builds from the laptop alone', async () => {
  const never = async () => {
    throw new Error('asked')
  }
  const d = dir()
  await carry({ ...env, VERCEL_ENV: 'preview' }, d, never)
  await carry({}, d, never)
  expect(fs.existsSync(d)).toBe(false)
  fs.mkdirSync(d)
  fs.writeFileSync(path.join(d, 'mine.bin'), 'x')
  await carry(env, d, never)
  expect(fs.readdirSync(d)).toEqual(['mine.bin'])
})
