import { allowed, bad, body, bytes, get, isOn, json, no, off, parse, put } from './_lib.js'

const ID = /^[0-9a-f]{32}$/
/** Only photographs that a published page points at are ever shown. Take the page back, and its photographs go dark too. */
export async function GET(req) {
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!isOn() || !ID.test(id)) return json({ error: 'gone' }, 404)
  const t = parse(await get('public/trail.json'))
  if (!t?.pages?.some((p) => p.photos.some((f) => f.src === `/api/photo?id=${id}`))) return json({ error: 'gone' }, 404)
  const b = await get(`public/photo/${id}`)
  return b
    ? bytes(b, b[0] === 0xff ? 'image/jpeg' : 'image/webp', { 'cache-control': 'public, max-age=300' })
    : json({ error: 'gone' }, 404)
}
export async function PUT(req) {
  if (!isOn()) return off()
  if (!allowed(req)) return no()
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!ID.test(id)) return bad('id')
  const b = await body(req)
  const jpeg = b?.[0] === 0xff && b[1] === 0xd8
  const webp = b && String.fromCharCode(...b.slice(8, 12)) === 'WEBP'
  if (!jpeg && !webp) return bad('photo')
  await put(`public/photo/${id}`, b, jpeg ? 'image/jpeg' : 'image/webp')
  return json({ ok: true })
}
