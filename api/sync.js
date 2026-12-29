import { allowed, bad, body, bytes, del, get, isOn, json, no, off, parse, put } from './_lib.js'

const ID = /^[0-9a-z]{8,40}$/
const names = (m) => (m ? Array.from({ length: m.of }, (_, i) => `sync/${m.id}/${i}`) : [])
const manifest = async () => parse(await get('sync/manifest.json'))

export async function GET(req) {
  if (!isOn()) return off()
  if (!allowed(req)) return no()
  const q = new URL(req.url).searchParams
  if (!q.has('part')) return json((await manifest()) ?? { id: null })
  const [id, part] = [q.get('id') ?? '', Number(q.get('part'))]
  if (!ID.test(id) || !Number.isInteger(part) || part < 0 || part > 400) return bad('part')
  const b = await get(`sync/${id}/${part}`)
  return b ? bytes(b) : json({ error: 'gone' }, 404)
}
/** Parts first, then the manifest. Until the manifest is written, the older copy stays the good one. */
export async function PUT(req) {
  if (!isOn()) return off()
  if (!allowed(req)) return no()
  const q = new URL(req.url).searchParams
  const [id, part, of] = [q.get('id') ?? '', Number(q.get('part')), Number(q.get('of'))]
  if (!ID.test(id) || !Number.isInteger(part) || !Number.isInteger(of) || part < 0 || part > of || of < 1 || of > 400) return bad('part')
  if (part < of) {
    const b = await body(req)
    if (!b?.byteLength) return bad('size')
    await put(`sync/${id}/${part}`, b, 'application/octet-stream')
    return json({ ok: true })
  }
  const old = await manifest()
  const seen = q.get('seen') ?? ''
  if (old?.id && old.id !== seen) return json({ error: 'newer', id: old.id }, 409)
  for (const n of names({ id, of })) if (!(await get(n))) return bad('missing part')
  await put('sync/manifest.json', new TextEncoder().encode(JSON.stringify({ id, of, at: Date.now() })), 'application/json')
  if (old?.id && old.id !== id) await del(names(old)).catch(() => {})
  return json({ ok: true, id })
}
