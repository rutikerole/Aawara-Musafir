import type { Tag } from '../journey/talk'
import type { Row } from './blot'
import { clear, money, moneyAt, nice, type Page } from './rail'
import { means } from './spoken'
import type { Field, Picture } from './types'

/** Reads what things cost: the menu on the wall, and the bill at the end. */

type Item = NonNullable<Picture['menu']>['items'][number]
/** Dishes that carry a number in their name. Here 65 is no price. */
const NAMED = /\b(?:chicken|gobi|gobhi|paneer|mushroom|egg|fish|mutton|prawns?|corn)$/i
const UNIT = /^(?:ml|l|ltr|litres?|pcs?|pc|pieces?|gms?|g|kg|nos?|plates?|inch|persons?|people|am|pm|hrs?|years?|%)\b/i
const NO_DISH =
  /\b(?:total|gst|vat|tax|phone|ph|mob|mobile|tel|open|time|timings?|table|date|bill|since|estd|road|pin|room|sr|qty|rate|price|amount|items?|discount|free|delivery|order|call|no|advance|balance|cash|change|paid|deposit|nights?)\b|@|www/i

export function menuOf(p: Page): Item[] {
  const out: (Item & { raw: string; row: number })[] = []
  const both = /\bhalf\b/i.test(p.all) && /\bfull\b/i.test(p.all)
  p.rows.forEach((r: Row, row) => {
    let name: Row['words'] = []
    let cost: { v: number; raw: string; fixed: boolean }[] = []
    const flush = () => {
      const s = name.map((w) => w.text).join(' ')
      const label = s.replace(/^[\d\s.)*•-]+|[\s.:=_–-]+$|\.{2,}/g, '').trim()
      if (
        label.replace(/[^\p{L}]/gu, '').length > 2 &&
        name.some((w) => w.sure >= 50 && /\p{L}{3}/u.test(w.text)) &&
        !NO_DISH.test(label) &&
        cost.length
      ) {
        const sure = name.every((w) => w.sure >= 70) && cost.every((c) => !c.fixed)
        const sense = means(label, true)
        const add = (n: string, c: (typeof cost)[number], ok: boolean) =>
          out.push({
            name: n.replace(/^\p{Ll}(?=.* \p{Lu})/u, (x) => x.toUpperCase()),
            ...(sense ? { means: sense } : {}),
            price: c.v,
            sure: ok,
            raw: c.raw,
            row,
          })
        const [a, b] = cost
        if (a && b && cost.length === 2 && both) {
          add(`${nice(label)} (half)`, a, sure)
          add(`${nice(label)} (full)`, b, sure)
        } else if (a) add(nice(label), a, sure && cost.length === 1)
      }
      name = []
      cost = []
    }
    let sign = false
    r.words.forEach((w, i) => {
      const next = r.words[i + 1]
      // "Idli.....40"
      const t = w.text.replace(/^[.…_·-]{2,}/, '')
      if (!t || /^[.…_·:=-]+$/.test(t)) return
      if (/^(?:₹|rs\.?|inr)$/i.test(t)) return
      // ₹ is often read as a 2 or a % of its own.
      if (/^[?%&<€£Zz2FX7]$/.test(t) && name.length && next && /^\d{2,4}(?:\/-|\.00)?$/.test(next.text)) {
        sign = true
        return
      }
      const glued = t.match(/^(\p{L}[\p{L}\s.()]*?)[.…]{2,}(\d{1,4}(?:\/-)?)$/u)
      if (glued) name.push({ ...w, text: glued[1] as string })
      const n = glued ? (glued[2] as string) : t
      const m = money(n.replace(/(?:\/-|\/=|-\/|\/|-)$/, ''))
      const marked = /₹|^rs|\/[-=]$/i.test(n) || /^(?:₹|rs\.?)$/i.test(r.words[i - 1]?.text ?? '') || sign
      const end = !next || r.cells.some((c) => c.to === w.to)
      if (
        m &&
        /\d/.test(n) &&
        m.to === n.replace(/(?:\/-|\/=|-\/|\/|-)$/, '').length &&
        name.length &&
        !(next && UNIT.test(next.text)) &&
        m.v >= 5 &&
        m.v < 20000
      ) {
        const inName = !marked && NAMED.test(name.at(-1)?.text ?? '') && m.v === 65
        if (!inName && (marked || end || m.v % 5 === 0 || cost.length)) {
          cost.push({ v: m.v, raw: n, fixed: m.fixed || sign || w.sure < 70 || Boolean(w.fixed) })
          sign = false
          return
        }
      }
      if (cost.length) flush()
      else if (name.length && r.cells.some((c) => c.from === w.from) && !/^\d/.test(t)) name = []
      name.push({ ...w, text: glued ? '' : t })
    })
    flush()
  })
  // "2120, 280, 260, 2150": every price begins with the same 2, and some are far too high. That 2 was a ₹.
  const all = out.filter((o) => /^2\d{2,}$/.test(o.raw))
  if (all.length > 2 && all.length === out.length) {
    const wide = new Set(all.map((o) => o.raw.length)).size > 1 && all.some((o) => (o.price as number) > 1999)
    for (const o of all) Object.assign(o, { sure: false, ...(wide ? { price: Number(o.raw.slice(1)) } : {}) })
  }
  return out.map(({ raw: _, row: __, ...x }) => x)
}

const KINDS: [Tag, RegExp][] = [
  ['Bed', /\b(?:room (?:no|rent|charges?)|check ?-?(?:in|out)|lodg\w*|nights?|guest house|hostel|dormitory|tariff)\b/i],
  ['Local', /\b(?:auto|rickshaw|taxi|cab|parking|toll|metro|uber|ola|rapido|petrol|diesel|cycle|scooty|bike)\b/i],
  ['Travel', /\b(?:bus|train|ticket|fare|ferry|flight|passenger|journey)\b/i],
  [
    'Food',
    /\b(?:restaurant|cafe|café|dhaba|bhojanalay|kitchen|food|foods|kot|dine|table|veg|thali|tea|chai|coffee|dosa|idli|rice|roti|biryani|bakery|sweets|mess|canteen|bhavan|bhawan|momos?|paneer|chicken|water bottle|covers?|waiter|steward)\b/i,
  ],
]
/** What was paid. Only a line that says "total" counts: the tax number, the subtotal and the change are none. */
export function billOf(p: Page): NonNullable<Picture['bill']> {
  const grand = moneyAt(
    p,
    /\b(?:grand ?total|net ?(?:total|amount|payable|amt)(?: ?payable)?|(?:total )?amount ?(?:payable|paid|due|to pay)|total ?(?:payable|bill|amount|amt|due|paid|fare|charges?)|bill ?(?:amount|amt|total)|to ?pay|payable)\b(?: ?\([^)]*\))?/,
  )
  const plain = moneyAt(
    p,
    /(?<!\bsub ?-?)(?<!\bsub ?-? ?)\btotal\b(?! ?(?:qty|items?|quantity|gst|tax|discount|no|nos|pax|covers|savings?))(?: ?\([^)]*\))?/,
  )
  let total: Field<number> | undefined = grand ?? plain
  const sub = moneyAt(p, /\bsub ?-? ?total\b/)
  // The largest thing on the bill cannot cost more than all of it.
  const rows = p.rows.filter(
    (r) => !/cash|tender|received|change|gst|phone|bill ?no|invoice|date|total|paid|advance|token|order|\bno\b/i.test(r.s),
  )
  const most = Math.max(0, ...rows.flatMap((r) => r.cells.slice(1).map((c) => money(r.s.slice(c.from, c.to))?.v ?? 0)))
  if (total && (most > total.value || (sub && (total.value < sub.value * 0.5 || total.value > sub.value * 1.5))))
    total = { ...total, sure: false }
  if (total && grand && plain && !sub && plain.value > grand.value * 1.5) total = { ...total, sure: false }
  // Ten times the sum above it: the point was lost. Such a number helps nobody.
  if (total && sub && (total.value > sub.value * 3 || total.value * 3 < sub.value)) total = undefined
  const tag = KINDS.find(([, re]) => re.test(p.all))?.[0] ?? 'Other'
  // The name of the place stands on top, before the first number.
  const top = p.rows
    .slice(0, 4)
    .find(
      (r) =>
        /\p{L}{3}/u.test(r.s) &&
        !/\b(?:invoice|bill|receipt|cash memo|gst\w*|date|welcome|ph|phone|original|copy|estimate|order|token)\b|\d{5}/i.test(r.s),
    )
  const c = top?.cells[0]
  return {
    ...(total ? { total } : {}),
    tag,
    ...(top && c ? { where: { value: nice(top.s.slice(c.from, c.to)), sure: clear(top, c.from, c.to) } } : {}),
  }
}
export const hasTotal = (p: Page) => Boolean(billOf(p).total)
