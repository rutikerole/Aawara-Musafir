import { prettyDate } from '../core/clock'
import type { Field, Kind, Picture } from './types'

/**
 * Two readings of one picture become one. What he typed stays, and what the phone read for certain stays. Online only fills what is missing
 * or was doubtful, and where it reads something else it is told, never put in.
 */
export type Loose = Record<string, Field<string | number> | undefined>
export interface Joined {
  pic: Picture
  /** "Coach and seat: online it reads S4 23." */
  differ: string[]
}
const LABEL: Record<string, string> = {
  number: 'Number',
  name: 'Name',
  from: 'From',
  to: 'To',
  date: 'Date',
  dep: 'Leaves',
  arr: 'Arrives',
  arrDate: 'Arrives on',
  pnr: 'PNR or booking number',
  seat: 'Coach and seat',
  status: 'Is the seat sure',
  board: 'Where you get on',
  price: 'Price',
  phone: 'Phone',
  in: 'From',
  out: 'Until',
  address: 'Address',
  ref: 'Booking number',
  town: 'Town',
  total: 'Rupees',
  where: 'Where',
  train: 'Train',
  mins: 'Minutes late',
  platform: 'Platform',
  until: 'Until',
  place: 'Place',
}
const isField = (x: unknown): x is Field<string | number> => typeof x === 'object' && x !== null && 'value' in x && 'sure' in x
const flat = (v: string | number) =>
  String(v)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
const told = (v: string | number) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? prettyDate(String(v)) : String(v))

function fields(mine: Loose, theirs: Loose, differ: string[]): Loose {
  const out: Loose = { ...mine }
  for (const [k, b] of Object.entries(theirs)) {
    if (!isField(b)) {
      // `mode`, `tag`, `what`: a word of its own, no field. An empty one is filled.
      if (!out[k] || (out[k] as unknown) === 'other' || (out[k] as unknown) === 'Other') out[k] = b
      continue
    }
    const a = out[k]
    if (!isField(a)) out[k] = b
    else if (flat(a.value) === flat(b.value)) out[k] = { value: a.value, sure: a.sure || b.sure }
    else {
      if (!a.sure && b.sure) out[k] = { value: b.value, sure: false }
      const other = !a.sure && b.sure ? `the phone read ${told(a.value)}` : `online it reads ${told(b.value)}`
      differ.push(`${LABEL[k] ?? k}: ${other}.`)
    }
  }
  return out
}
/** Rows of a menu, a board or a sign. A row he could rely on stays, one that was doubtful gives way, a new one is added. */
function rows<T extends { sure?: boolean }>(mine: T[], theirs: T[], key: (r: T) => string, say: (r: T) => string, differ: string[]): T[] {
  if (!theirs.length) return mine
  const kept = mine.filter((r) => r.sure !== false)
  const out = theirs.map((b) => {
    const a = kept.find((r) => key(r) === key(b))
    if (a && say(a) !== say(b)) differ.push(`${say(a)}: online it reads ${say(b)}.`)
    return a ? { ...b, ...a } : b
  })
  return [...out, ...kept.filter((a) => !theirs.some((b) => key(a) === key(b)))]
}

/** `typed` is what he put right himself. `loud`: the phone read noise, so none of its rows count. */
export function join(
  mine: Picture,
  theirs: Picture | null,
  typed: Loose = {},
  { said, loud }: { said?: Kind | null; loud?: boolean } = {},
): Joined {
  const differ: string[] = []
  const touched = Object.keys(typed).length > 0
  // What he called it stays. Otherwise a phone that did not know gives way.
  const weak = loud || mine.kindSure < 0.5 || mine.kind === 'other' || !mine.text.length
  const kind = (said ?? (theirs && weak && !touched ? theirs.kind : mine.kind)) as Kind
  if (theirs && theirs.kind !== kind) {
    if (theirs.kind !== 'other') differ.push(`Online it looks like something else: ${theirs.kind}.`)
    theirs = null
  }
  const part = (p: Picture | null) =>
    ((p as unknown as Record<string, Loose | undefined> | null)?.[kind === 'other' ? 'sign' : kind] ?? {}) as Loose
  const own: Loose = { ...(mine.kind === kind || (kind === 'other' && mine.sign) ? part(mine) : {}) }
  // A field he has emptied was wrong. What the phone had read there does not come back.
  for (const [k, v] of Object.entries(typed)) own[k] = v
  const all = theirs ? fields(own, part(theirs), differ) : own
  const list = <T>(p: Picture | null, k: string) => (part(p) as unknown as Record<string, T[] | undefined>)[k] ?? []
  const put = (k: string, v: unknown) => {
    ;(all as Record<string, unknown>)[k] = v
  }
  if (theirs && kind === 'menu') {
    type Item = NonNullable<Picture['menu']>['items'][number]
    put(
      'items',
      rows<Item>(
        loud ? [] : list(mine, 'items'),
        list(theirs, 'items'),
        (r) => flat(r.name),
        (r) => `${r.name}${r.price === undefined ? '' : ` ${r.price}`}`,
        differ,
      ),
    )
  }
  if (theirs && kind === 'timetable') {
    type Ride = NonNullable<Picture['timetable']>['rows'][number]
    put(
      'rows',
      rows<Ride>(
        loud ? [] : list(mine, 'rows'),
        list(theirs, 'rows'),
        (r) => flat(r.to + (r.name ?? '')),
        (r) => `${r.to} ${r.time}`,
        differ,
      ),
    )
  }
  if (theirs && (kind === 'sign' || kind === 'other')) {
    type Row = NonNullable<Picture['sign']>['lines'][number] & { sure?: boolean }
    put(
      'lines',
      rows<Row>(
        loud ? [] : list(mine, 'lines'),
        list(theirs, 'lines'),
        (r) => flat(r.text),
        (r) => r.text,
        [],
      ),
    )
  }
  // The sentence of a notice. What the phone read badly is better said by the other one.
  if (theirs?.notice && kind === 'notice') put('line', loud || !mine.notice?.line ? theirs.notice.line : mine.notice.line)
  return {
    pic: { ...mine, ...(theirs && weak ? { kindSure: theirs.kindSure } : {}), kind, [kind === 'other' ? 'sign' : kind]: all },
    differ: [...new Set(differ)].slice(0, 6),
  }
}
