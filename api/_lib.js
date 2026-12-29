import { createHash, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * Everything sits in one PRIVATE store. Sync parts are sealed on the phone before they arrive; the server cannot read them.
 * Published photos and the public trail are the only things ever handed to a stranger, and only through /api/trail and /api/photo.
 */
const env = process.env
export const hasStore = () => Boolean(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID || env.AAWARA_STORE_DIR)
export const hasKey = () => /^[0-9a-f]{64}$/.test(env.AAWARA_KEY ?? '')
export const isOn = () => hasStore() && hasKey()

const local = env.AAWARA_STORE_DIR
const at = (n) => {
  const p = path.resolve(local, n)
  if (!p.startsWith(path.resolve(local) + path.sep)) throw new Error('bad name')
  return p
}
export async function put(name, body, type) {
  if (local) {
    await fs.mkdir(path.dirname(at(name)), { recursive: true })
    await fs.writeFile(at(name), Buffer.from(body))
    return
  }
  const { put: up } = await import('@vercel/blob')
  await up(name, Buffer.from(body), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: type })
}
export async function get(name) {
  if (local) {
    const b = await fs.readFile(at(name)).catch(() => null)
    return b && new Uint8Array(b)
  }
  const { get: down } = await import('@vercel/blob')
  const r = await down(name, { access: 'private', useCache: false })
  return r?.stream ? new Uint8Array(await new Response(r.stream).arrayBuffer()) : null
}
export async function del(names) {
  if (!names.length) return
  if (local) return void (await Promise.all(names.map((n) => fs.rm(at(n), { force: true }))))
  const { del: rm } = await import('@vercel/blob')
  await rm(names)
}
/** The phone sends a token made from the owner's phrase. The server keeps only the hash of that token. */
export function allowed(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') ?? '')
  if (!m || !hasKey()) return false
  return timingSafeEqual(createHash('sha256').update(m[1]).digest(), Buffer.from(env.AAWARA_KEY, 'hex'))
}
const base = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
export const json = (x, status = 200, more = {}) =>
  new Response(JSON.stringify(x), { status, headers: { ...base, 'content-type': 'application/json', ...more } })
export const bytes = (b, type = 'application/octet-stream', more = {}) =>
  new Response(b, { headers: { ...base, 'content-type': type, ...more } })
export const off = () => json({ error: 'off' }, 503)
export const no = () => json({ error: 'not yours' }, 401)
export const bad = (why) => json({ error: why }, 400)
/** Vercel functions take at most 4.5 MB a request. */
export async function body(req, max = 4_200_000) {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null
  const b = new Uint8Array(await req.arrayBuffer())
  return b.byteLength > max ? null : b
}
export const parse = (b) => {
  try {
    return b ? JSON.parse(new TextDecoder().decode(b)) : null
  } catch {
    return null
  }
}
