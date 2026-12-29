import { allowed, bad, body, get, isOn, json, no, off, parse, put } from './_lib.js'

const CODES = new Set('MH GA KA KL TN AP TG CG OD JH WB SK AS ML AR NL MN MZ TR BR UP UK HP PB HR RJ GJ MP'.split(' '))
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '')
const codes = (x) => (Array.isArray(x) ? [...new Set(x.filter((c) => CODES.has(c)))] : [])
const empty = { format: 'aawara-trail', updatedOn: null, walked: [], pages: [] }

/** Rebuilt field by field, so nothing extra can travel through by accident. */
function clean(t) {
  if (t?.format !== 'aawara-trail' || !Array.isArray(t.pages)) return null
  const walked = codes(t.walked)
  const ok = new Set(walked)
  return {
    format: 'aawara-trail',
    updatedOn: /^\d{4}-\d{2}-\d{2}$/.test(t.updatedOn) ? t.updatedOn : null,
    walked,
    pages: t.pages
      .slice(0, 60)
      .map((p, i) => ({
        n: i + 1,
        states: codes(p.states),
        title: str(p.title, 200),
        text: str(p.text, 40_000),
        photos: (Array.isArray(p.photos) ? p.photos : [])
          .slice(0, 30)
          .flatMap((f) => (/^\/api\/photo\?id=[0-9a-f]{32}$/.test(f?.src) ? [{ src: f.src, caption: str(f.caption, 300) }] : [])),
      }))
      // A page about a place he has not left yet is refused here too, not only on the phone.
      .filter((p) => p.states.length && p.states.every((s) => ok.has(s))),
  }
}
export async function GET() {
  if (!isOn()) return json(empty)
  return json(parse(await get('public/trail.json')) ?? empty, 200, { 'cache-control': 'public, max-age=60, s-maxage=300' })
}
export async function PUT(req) {
  if (!isOn()) return off()
  if (!allowed(req)) return no()
  const t = clean(parse(await body(req, 2_000_000)))
  if (!t) return bad('trail')
  await put('public/trail.json', new TextEncoder().encode(JSON.stringify(t)), 'application/json')
  return json({ ok: true, pages: t.pages.length })
}
