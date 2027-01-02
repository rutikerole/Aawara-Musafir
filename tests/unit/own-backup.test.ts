import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gotOf, holds, makeBackup, openBackup, packBackup, restore } from '../../src/core/backup'
import { AawaraDB, db, type TicketRow } from '../../src/core/db'
import { addFile, blankEntry, saveEntry } from '../../src/core/journal'
import { type JourneyRow, shelf } from '../../src/core/shelf'
import { fixture } from '../fixture'
import * as old from '../old-backup'

/** Two invented journeys, and a third one that was made and never opened. */
const A = 'aaaa-1111'
const B = 'bbbb-2222'
const C = 'cccc-3333'
const CODE = 'TESTT-TESTT-TESTT-TESTT'
const box = (id: string) => `aawara-own-${id}`
const journey = (id: string, title: string, over: Partial<JourneyRow> = {}): JourneyRow => ({
  id,
  title,
  from: 'Pune',
  days: ['2027-05-01', '2027-05-02', '2027-05-03'].map((date, i) => ({
    date,
    stops: [{ town: i ? 'Hampi' : 'Badami', code: 'KA', lat: 15, lng: 76, see: [{ name: `sight ${i}` }], note: '' }],
  })),
  createdAt: 1,
  updatedAt: 10,
  ...over,
})
const ticket = (over: Partial<TicketRow> = {}): TicketRow => ({
  id: 't-r_pune_badami-0',
  legId: 'r_pune_badami',
  option: 0,
  title: 'Pune to Badami',
  date: '2027-05-01',
  status: 'booked',
  pnr: '1111111111',
  note: '',
  costInr: null,
  files: [],
  updatedAt: 10,
  ...over,
})
const page = (id: string, text: string, over = {}) => ({ ...blankEntry(id, 1, ['KA'], 1), text, rev: 1, updatedAt: 10, ...over })
/** Looks into a box without making one. */
async function peek<T>(id: string, f: (d: AawaraDB) => PromiseLike<T>): Promise<T> {
  const d = new AawaraDB(box(id))
  try {
    return await f(d)
  } finally {
    d.close()
  }
}
async function newPhone() {
  localStorage.clear()
  await db.delete()
  await db.open()
  await shelf.journeys.clear()
  for (const id of [A, B, C]) await Dexie.delete(box(id))
}
/** The big trip with one page and one photo, and two journeys with a ticket and its paper, a page and its photo, and money. */
async function fill() {
  await db.kv.put({ k: 'pack', v: fixture() })
  const sea = await addFile(new Blob(['the sea'], { type: 'image/jpeg' }), 'sea.jpg', db)
  await saveEntry(page('2027-01-01', 'big trip', { photos: [{ fileId: sea, caption: '' }] }), db)
  await db.tickets.put(ticket({ id: 't-T1-0', legId: 'T1', title: 'Town 1 to Town 2', pnr: '9999999999' }))
  await shelf.journeys.bulkPut([journey(A, 'Stones'), journey(B, 'Hills'), journey(C, 'Never opened')])
  for (const id of [A, B])
    await peek(id, async (d) => {
      const paper = await addFile(new Blob([`paper ${id}`], { type: 'application/pdf' }), `${id}.pdf`, d)
      const photo = await addFile(new Blob([`photo ${id}`], { type: 'image/jpeg' }), `${id}.jpg`, d)
      await d.tickets.put(ticket({ pnr: `PNR-${id}`, files: [paper] }))
      await saveEntry(page('2027-05-01', `words ${id}`, { photos: [{ fileId: photo, caption: '' }] }), d)
      await d.money.add({ at: 5, amount: 40, tag: 'Food', note: id, cash: true })
      await d.kv.put({ k: 'beds', v: { 2: { name: `Inn ${id}`, phone: '1' } } })
    })
  localStorage.clear()
}
interface Part {
  offset: number
  size: number
}
type Head = Record<string, unknown> & {
  tables: Record<string, Part>
  files: Part[]
  own?: { id: string; row: Part; again: Part; tables: Record<string, Part>; files: Part[] }[]
}
async function head(b: Blob): Promise<{ m: Head; base: number }> {
  const len = new DataView(await b.slice(8, 12).arrayBuffer()).getUint32(0)
  return { m: JSON.parse(await b.slice(12, 12 + len).text()), base: 12 + len }
}
/** One wrong byte in the middle of each of these sections. */
async function spoil(b: Blob, pick: (m: Head) => Part[]) {
  const { m, base } = await head(b)
  const bytes = new Uint8Array(await b.arrayBuffer())
  for (const s of pick(m)) bytes[base + s.offset + (s.size >> 1)]! ^= 1
  return new Blob([bytes])
}
const second = (m: Head) => m.own!.find((o) => o.id === B)!
/** The phone is full for everything that wants to go into these databases. */
function fullFor(...names: string[]) {
  const real = { put: IDBObjectStore.prototype.put, add: IDBObjectStore.prototype.add }
  for (const k of ['put', 'add'] as const)
    vi.spyOn(IDBObjectStore.prototype, k).mockImplementation(function (this: IDBObjectStore, ...a: unknown[]) {
      if (names.includes(this.transaction.db.name)) throw new DOMException('no room', 'QuotaExceededError')
      return real[k].apply(this, a as never)
    } as never)
}
beforeEach(newPhone)
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function expectBoth() {
  expect((await shelf.journeys.toArray()).map((j) => j.title).sort()).toEqual(['Hills', 'Never opened', 'Stones'])
  for (const id of [A, B])
    await peek(id, async (d) => {
      expect((await d.tickets.toArray()).map((t) => t.pnr)).toEqual([`PNR-${id}`])
      const e = await d.journal.get('2027-05-01')
      expect(e?.text).toBe(`words ${id}`)
      const [t] = await d.tickets.toArray()
      expect(await (await d.files.get(t!.files[0]!))?.blob.text()).toBe(`paper ${id}`)
      expect(await (await d.files.get(e!.photos[0]!.fileId))?.blob.text()).toBe(`photo ${id}`)
      expect((await d.money.toArray()).map((m) => m.note)).toEqual([id])
      expect((await d.kv.get('beds'))?.v).toEqual({ 2: { name: `Inn ${id}`, phone: '1' } })
    })
}

describe('a backup holds the big trip and every journey', () => {
  for (const code of [null, CODE])
    it(`round trip onto an empty phone, ${code ? 'locked with a code' : 'without a code'}`, async () => {
      await fill()
      expect(await holds()).toEqual({ trip: true, own: 3, pages: 3, files: 5, tickets: 3 })
      const b = await makeBackup(code)
      await newPhone()
      const o = await openBackup(b, code)
      expect(o.check).toMatchObject({ ok: true, trip: true, own: 3, damaged: [], counts: { pages: 3, files: 5, tickets: 3 } })
      expect(await restore(o)).toEqual({ pages: 3, files: 5, tickets: 3, keptNewer: 0, own: 3 })
      await expectBoth()
      // Nothing of the journeys has landed in the big trip, and none of it the other way round.
      expect((await db.tickets.toArray()).map((t) => t.pnr)).toEqual(['9999999999'])
      expect((await db.journal.toArray()).map((e) => e.text)).toEqual(['big trip'])
      expect(await db.files.count()).toBe(1)
      expect(await peek(A, (d) => d.kv.get('pack'))).toBeUndefined()
      // A journey that was never opened has no box, and gets none.
      expect(await Dexie.exists(box(C))).toBe(false)
      // The same file a second time changes nothing.
      expect(await restore(o)).toEqual({ pages: 0, files: 0, tickets: 3, keptNewer: 0, own: 3 })
      await expectBoth()
    })
  it('a locked one tells nothing about the journeys without the code', async () => {
    await fill()
    const b = await makeBackup(CODE)
    const raw = await b.text()
    for (const word of ['Stones', 'Hills', 'Hampi', 'PNR-', 'words ', `${A}.pdf`, 'Inn ']) expect(raw).not.toContain(word)
    expect((await openBackup(b, null)).check).toMatchObject({ locked: true, ok: false })
    expect((await openBackup(b, '00000-00000-00000-00000')).check.fatal).toMatch(/does not open/)
  })
  it('the small copy has every ticket with its paper and every word, and counts the photos it leaves out', async () => {
    await fill()
    const o = await openBackup((await packBackup(null, db, true)).file, null)
    expect(o.check).toMatchObject({ ok: true, without: 3, counts: { pages: 3, files: 2, tickets: 3 } })
    await newPhone()
    await restore(o)
    for (const id of [A, B])
      await peek(id, async (d) => {
        expect((await d.files.toArray()).map((f) => f.name)).toEqual([`${id}.pdf`])
        expect((await d.journal.get('2027-05-01'))?.photos).toHaveLength(1)
      })
  })
  it('what belongs to one phone, and what was only rehearsed, stays out of every box', async () => {
    await fill()
    await peek(A, async (d) => {
      await d.kv.bulkPut([
        { k: 'syncPhrase', v: 'secret phrase' },
        { k: 'ballast', v: 1 },
      ])
      await d.money.add({ at: 6, amount: 1, tag: 'Food', note: 'pretended', cash: true, play: true })
    })
    const raw = await (await makeBackup(null)).text()
    expect(raw).not.toContain('secret phrase')
    expect(raw).not.toContain('pretended')
  })
  it('words and numbers that only stand in the second place are in it, each in its own journey', async () => {
    await fill()
    const wal = (text: string) => JSON.stringify({ id: '2027-05-01', text, title: '', rev: 9, at: 99, day: 1, states: ['KA'] })
    localStorage.setItem(`own.${A}.aawara.wal.2027-05-01`, wal('the newest words'))
    localStorage.setItem('aawara.wal.2027-05-01', wal('of the big trip'))
    const of = { legId: 'r_badami_hampi', option: 0, title: 'Badami to Hampi', date: '2027-05-02' }
    localStorage.setItem(
      `own.${B}.aawara.typed.t.r_badami_hampi.0.pnr`,
      JSON.stringify({ kind: 'ticket', of, field: 'pnr', value: 'TYPED', at: 50 }),
    )
    localStorage.setItem(`own.${B}.aawara.typed.p.Bank`, JSON.stringify({ kind: 'paper', label: 'Bank', value: '1800', at: 50 }))
    const b = await makeBackup(null)
    await newPhone()
    await restore(await openBackup(b, null))
    expect(await peek(A, (d) => d.journal.toArray().then((l) => l.map((e) => e.text)))).toEqual(['the newest words'])
    expect((await db.journal.toArray()).map((e) => e.text)).toEqual(['big trip', 'of the big trip'])
    expect(await peek(B, (d) => d.tickets.toArray().then((l) => l.map((t) => t.pnr).sort()))).toEqual([`PNR-${B}`, 'TYPED'])
    expect(await peek(B, (d) => d.papers.toArray().then((l) => l.map((t) => t.number)))).toEqual(['1800'])
    expect(await db.papers.count()).toBe(0)
  })
  it('a box that does not open any more is named, and everything else is in the file', async () => {
    await fill()
    const at = IDBDatabase.prototype.transaction
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...a: unknown[]) {
      if (this.name === box(A)) throw new DOMException('gone', 'UnknownError')
      return at.apply(this, a as never)
    } as never)
    const { file, missing } = await packBackup(null)
    expect(missing).toEqual(['tickets, money and pages of Stones'])
    vi.restoreAllMocks()
    await newPhone()
    expect(await restore(await openBackup(file, null))).toMatchObject({ pages: 2, files: 3, tickets: 2, own: 3 })
    expect((await shelf.journeys.get(A))?.title).toBe('Stones')
  })
})

describe('the older app and the newer one', () => {
  it('the older app opens a new file and brings the big trip back, with and without a code', async () => {
    for (const code of [null, CODE]) {
      await newPhone()
      await fill()
      const b = await makeBackup(code)
      await newPhone()
      const o = await old.openBackup(b, code)
      // It counts what it can bring back, and no more than that.
      expect(o.check).toEqual({
        ok: true,
        locked: Boolean(code),
        madeAt: expect.any(Number),
        counts: { pages: 1, files: 1, tickets: 1 },
        damaged: [],
        fatal: null,
      })
      expect(await old.restore(o)).toEqual({ pages: 1, files: 1, tickets: 1, keptNewer: 0 })
      expect((await db.journal.get('2027-01-01'))?.text).toBe('big trip')
      expect((await db.kv.get('pack'))?.v).toMatchObject({ format: 'aawara-pack' })
      expect(await (await db.files.toArray())[0]?.blob.text()).toBe('the sea')
      expect(await shelf.journeys.count()).toBe(0)
    }
  })
  it('the file differs from an old one in one field only', async () => {
    await fill()
    const [now, then] = [(await head(await makeBackup(null))).m, (await head(await old.makeBackup(null))).m]
    expect(Object.keys(now).filter((k) => !(k in then))).toEqual(['own'])
    expect(Object.keys(then).filter((k) => !(k in now))).toEqual([])
    for (const k of ['v', 'locked', 'counts']) expect(now[k]).toEqual(then[k])
    const shas = (x: Head) => Object.entries(x.tables).map(([k, s]) => [k, s.size, (s as unknown as { sha: string }).sha])
    expect(shas(now)).toEqual(shas(then))
    // Without a journey of his own the field is not there at all.
    await shelf.journeys.clear()
    expect('own' in (await head(await makeBackup(null))).m).toBe(false)
  })
  it('an old file comes back as before, and leaves the journeys on this phone alone', async () => {
    for (const code of [null, CODE]) {
      await newPhone()
      await fill()
      const b = await old.makeBackup(code)
      await db.delete()
      await db.open()
      const o = await openBackup(b, code)
      expect(o.check).toMatchObject({ ok: true, counts: { pages: 1, files: 1, tickets: 1 } })
      expect(o.check.own).toBeUndefined()
      expect(await restore(o)).toEqual({ pages: 1, files: 1, tickets: 1, keptNewer: 0 })
      await expectBoth()
    }
  })
})

describe('a journey that is on both sides', () => {
  const change = (id: string, over: Partial<JourneyRow>) => shelf.journeys.update(id, over)
  it('the newer plan on the phone stays, and its box takes in what it does not have', async () => {
    await fill()
    const b = await makeBackup(null)
    await change(A, { title: 'Stones and the sea', updatedAt: 99 })
    await peek(A, async (d) => {
      await d.tickets.update('t-r_pune_badami-0', { note: 'window', updatedAt: 99 })
      await d.tickets.put(ticket({ id: 't-r_badami_hampi-0', legId: 'r_badami_hampi', pnr: 'NEW', updatedAt: 99 }))
      await saveEntry(page('2027-05-01', 'better words', { rev: 5, updatedAt: 99 }), d)
      await d.files.clear()
    })
    expect(await restore(await openBackup(b, null))).toMatchObject({ keptNewer: 1, files: 2, own: 3 })
    expect(await shelf.journeys.get(A)).toMatchObject({ title: 'Stones and the sea', updatedAt: 99 })
    await peek(A, async (d) => {
      expect((await d.tickets.toArray()).map((t) => [t.pnr, t.note]).sort()).toEqual([
        ['NEW', ''],
        [`PNR-${A}`, 'window'],
      ])
      expect((await d.journal.get('2027-05-01'))?.text).toBe('better words')
      expect((await d.journalRevs.toArray()).map((r) => r.text)).toContain(`words ${A}`)
      expect(await d.files.count()).toBe(2)
      expect(await d.money.count()).toBe(1)
    })
  })
  it('a newer plan from the backup comes in. What was ticked here stays ticked, and every night stays on its date', async () => {
    await fill()
    const later = ['2027-05-03', '2027-05-04', '2027-05-05']
    const plan = journey(A, 'Stones')
    await change(A, { updatedAt: 50, days: plan.days.map((d, i) => ({ ...d, date: later[i]! })) })
    await peek(A, (d) => d.kv.put({ k: 'beds', v: { 1: { name: 'Their inn', phone: '2' } } }))
    const b = await makeBackup(null)
    const ticked = plan.days.map((d, i) =>
      i ? d : { ...d, stops: d.stops.map((s) => ({ ...s, see: [{ name: 'sight 0', done: true }] })) },
    )
    await change(A, { updatedAt: 20, days: ticked })
    // On this phone the night of 3 May is the third one. In the new plan it is the first, and the night of 2 May lies before it.
    await peek(A, (d) => d.kv.put({ k: 'beds', v: { 2: { name: 'Early inn', phone: '3' }, 3: { name: 'My inn', phone: '4' } } }))
    const o = await openBackup(b, null)
    for (const _ of [1, 2]) {
      await restore(o)
      const j = await shelf.journeys.get(A)
      expect(j?.days.map((d) => d.date)).toEqual(later)
      expect(j?.days[0]?.stops[0]?.see).toEqual([{ name: 'sight 0', done: true }])
      expect((await peek(A, (d) => d.kv.get('beds')))?.v).toEqual({
        0: { name: 'Early inn', phone: '3', date: '2027-05-02' },
        1: { name: 'My inn', phone: '4', date: '2027-05-03' },
      })
    }
  })
  it('an older plan with another first day changes nothing here: my nights keep their number, theirs go to their date', async () => {
    await fill()
    await peek(A, (d) => d.kv.put({ k: 'beds', v: { 3: { name: 'Their inn', phone: '2' } } }))
    const b = await makeBackup(null)
    const later = ['2027-05-03', '2027-05-04', '2027-05-05']
    await change(A, { updatedAt: 99, days: journey(A, 'Stones').days.map((d, i) => ({ ...d, date: later[i]! })) })
    await peek(A, (d) => d.kv.put({ k: 'beds', v: { 2: { name: 'My inn', phone: '4' } } }))
    await restore(await openBackup(b, null))
    expect((await shelf.journeys.get(A))?.days.map((d) => d.date)).toEqual(later)
    expect((await peek(A, (d) => d.kv.get('beds')))?.v).toMatchObject({ 1: { name: 'Their inn' }, 2: { name: 'My inn' } })
  })
  it('a plan that is changed on the phone while the backup comes in is not overwritten', async () => {
    await fill()
    await change(A, { title: 'From the backup', updatedAt: 50 })
    const b = await makeBackup(null)
    await change(A, { title: 'Stones', updatedAt: 10 })
    const o = await openBackup(b, null)
    const real = shelf.journeys.get.bind(shelf.journeys) as (id: string) => Promise<JourneyRow | undefined>
    vi.spyOn(shelf.journeys, 'get').mockImplementationOnce((async (id: string) => {
      const seen = await real(id)
      await change(A, { title: 'Just now', updatedAt: 99 })
      return seen
    }) as never)
    await restore(o)
    expect((await shelf.journeys.toArray()).map((j) => j.title).sort()).toEqual(['Hills', 'Just now', 'Never opened'])
  })
  it('words that only stand in the second place of a closed box are not lost when an older page comes in', async () => {
    await fill()
    const b = await makeBackup(null)
    const key = `own.${A}.aawara.wal.2027-05-01`
    localStorage.setItem(
      key,
      JSON.stringify({ id: '2027-05-01', text: 'written last night', title: '', rev: 2, at: 99, day: 1, states: ['KA'] }),
    )
    await peek(A, (d) => d.journal.update('2027-05-01', { text: 'older here', updatedAt: 20 }))
    await restore(await openBackup(b, null))
    await peek(A, async (d) => {
      expect((await d.journal.get('2027-05-01'))?.text).toBe('written last night')
      expect((await d.journal.get('2027-05-01'))?.photos).toHaveLength(1)
      expect((await d.journalRevs.toArray()).map((r) => r.text).sort()).toEqual(['older here', `words ${A}`])
    })
  })
})

describe('a file that is not whole', () => {
  it('one damaged table in one box: it is said which, and all the rest comes back', async () => {
    await fill()
    const b = await spoil(await makeBackup(null), (m) => [second(m).tables.tickets!, second(m).files[0]!])
    await newPhone()
    const o = await openBackup(b, null)
    expect(o.check).toMatchObject({ ok: false, fatal: null, damaged: ['tickets of Hills', '1 of 2 photos and files of Hills'] })
    const r = await restore(o)
    expect(r).toMatchObject({ pages: 3, files: 4, tickets: 2, own: 3 })
    // The trip file is whole, so nobody is told to load it again.
    expect(r.noPlan).toBeUndefined()
    expect(await peek(B, (d) => d.journal.count())).toBe(1)
    expect(await peek(A, (d) => d.tickets.count())).toBe(1)
  })
  it('the plan of a journey is in the file twice. If both are damaged, the plan on this phone counts', async () => {
    await fill()
    const b = await makeBackup(null)
    const once = await openBackup(await spoil(b, (m) => [second(m).row]), null)
    expect(once.check.ok).toBe(true)
    const twice = await spoil(b, (m) => [second(m).row, second(m).again])
    await peek(B, (d) => d.tickets.clear())
    const here = await openBackup(twice, null)
    expect(here.check.damaged).toEqual(['the plan of Hills'])
    await restore(here)
    expect(await peek(B, (d) => d.tickets.count())).toBe(1)
    await newPhone()
    const gone = await openBackup(twice, null)
    expect(gone.check.damaged).toEqual(['one of your own journeys'])
    expect(await restore(gone)).toMatchObject({ pages: 2, own: 2 })
    expect((await shelf.journeys.toArray()).map((j) => j.title).sort()).toEqual(['Never opened', 'Stones'])
    expect(await Dexie.exists(box(B))).toBe(false)
  })
  it('a file that broke off on its way has the words of every journey', async () => {
    await fill()
    const b = await makeBackup(null)
    const { m, base } = await head(b)
    await newPhone()
    const o = await openBackup(b.slice(0, base + m.files[0]!.offset), null)
    expect(o.check.damaged).toEqual(['1 of 1 photos and files', '2 of 2 photos and files of Stones', '2 of 2 photos and files of Hills'])
    expect(await restore(o)).toMatchObject({ pages: 3, tickets: 3, files: 0, own: 3 })
  })
  it('a plan with a hole in it never reaches the shelf', async () => {
    await fill()
    await shelf.journeys.update(B, { days: [{ date: '2027-05-01', stops: [] }] })
    const b = await makeBackup(null)
    await newPhone()
    expect((await openBackup(b, null)).check.damaged).toEqual(['one of your own journeys'])
  })
})

describe('a phone that is full in the middle', () => {
  it('the journey that finds no room is named. The rest is in, and the same file brings it later', async () => {
    await fill()
    const b = await makeBackup(null)
    await newPhone()
    fullFor(box(A))
    const o = await openBackup(b, null)
    const e = await restore(o).catch((x: unknown) => x)
    expect((e as Error).message).toMatch(/^There was no room for Stones\. Every other page and ticket is back\./)
    expect(gotOf(e)).toMatchObject({ pages: 2, files: 3, tickets: 2, own: 2 })
    expect(await peek(B, (d) => d.tickets.count())).toBe(1)
    vi.restoreAllMocks()
    expect(await restore(o)).toMatchObject({ pages: 1, files: 2, own: 3 })
    await expectBoth()
  })
  it('no room for the photos: every word of every journey is in, and the number that is missing is told', async () => {
    await fill()
    const b = await makeBackup(null)
    await newPhone()
    let room = 2
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a: unknown[]) {
      if (this.name === 'files' && room-- <= 0) throw new DOMException('no room', 'QuotaExceededError')
      return put.apply(this, a as never)
    } as never)
    const o = await openBackup(b, null)
    expect(await restore(o)).toMatchObject({ pages: 3, tickets: 3, files: 2, left: 3, own: 3 })
    vi.restoreAllMocks()
    expect(await restore(o)).toMatchObject({ files: 3 })
    await expectBoth()
  })
})

describe('made and brought back on a page of a journey', () => {
  /** The app as it starts on that page: which box is open is decided once, by the address. */
  async function inside(id: string) {
    vi.resetModules()
    vi.stubGlobal('location', { pathname: `/j/${id}/keep` })
    const [b, d] = [await import('../../src/core/backup'), await import('../../src/core/db')]
    expect(d.db.name).toBe(box(id))
    return { ...b, open: d.db }
  }
  it('it is the same backup: the big trip is the big trip, and nothing of it lands in the open box', async () => {
    await fill()
    localStorage.setItem(
      `own.${A}.aawara.wal.2027-05-02`,
      JSON.stringify({ id: '2027-05-02', text: 'only here', title: '', rev: 1, at: 9, day: 2, states: [] }),
    )
    const made = await inside(A)
    expect(await made.holds()).toMatchObject({ trip: true, own: 3, tickets: 3 })
    const b = await made.makeBackup(null)
    made.open.close()
    made.big.close()
    await newPhone()
    const back = await inside(A)
    const o = await back.openBackup(b, null)
    expect(o.check).toMatchObject({ ok: true, trip: true, own: 3, counts: { pages: 4, files: 5, tickets: 3 } })
    await back.restore(o)
    expect((await back.open.journal.toArray()).map((e) => e.text)).toEqual([`words ${A}`, 'only here'])
    expect(await back.open.kv.get('pack')).toBeUndefined()
    expect((await db.journal.toArray()).map((e) => e.text)).toEqual(['big trip'])
    expect((await db.tickets.toArray()).map((t) => t.pnr)).toEqual(['9999999999'])
    expect((await db.kv.get('pack'))?.v).toMatchObject({ format: 'aawara-pack' })
    back.open.close()
    back.big.close()
  })
  it('a newer trip file that comes in there leaves its second copy with the big trip', async () => {
    await db.kv.put({ k: 'pack', v: { ...fixture(), builtAt: '2099-01-01T00:00:00Z' } })
    await shelf.journeys.put(journey(A, 'Stones'))
    const b = await makeBackup(null)
    await db.kv.put({ k: 'pack', v: fixture() })
    const back = await inside(A)
    await back.restore(await back.openBackup(b, null))
    expect((await db.kv.get('pack'))?.v).toMatchObject({ builtAt: '2099-01-01T00:00:00Z' })
    expect(localStorage.getItem('aawara.boat.plan')).toBeTruthy()
    expect(localStorage.getItem(`own.${A}.aawara.boat.plan`)).toBeNull()
    back.open.close()
    back.big.close()
  })
})
