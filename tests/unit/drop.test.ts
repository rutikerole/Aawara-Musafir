import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alone } from '../../src/core/alone'
import { makeBackup, openBackup, restore } from '../../src/core/backup'
import { AawaraDB, db, NoRoom, type TicketRow, TooSlow } from '../../src/core/db'
import { blankEntry } from '../../src/core/journal'
import { type JourneyRow, shelf } from '../../src/core/shelf'
import { bringBack, canComeBack, DAYS, dropJourney, sayLater, tidy, undo } from '../../src/journey/drop'
import { past } from '../../src/journey/past'

/** Two invented journeys. The first is the one that is deleted. */
const A = 'aaaa-1111'
const B = 'bbbb-2222'
const DAY = 864e5
const box = (id: string) => `aawara-own-${id}`
const journey = (id: string, title: string, over: Partial<JourneyRow> = {}): JourneyRow => ({
  id,
  title,
  from: 'Pune',
  days: [
    {
      date: '2027-05-01',
      stops: [{ town: 'Badami', code: 'KA', lat: 15.9, lng: 75.7, see: [{ name: 'Caves', done: true }], note: 'early' }],
    },
  ],
  createdAt: 1,
  updatedAt: 10,
  budget: 9000,
  ...over,
})
const ticket = (id: string): TicketRow => ({
  id: 't-r_pune_badami-0',
  legId: 'r_pune_badami',
  option: 0,
  title: 'Pune to Badami',
  date: '2027-05-01',
  status: 'booked',
  pnr: `PNR-${id}`,
  note: '',
  costInr: null,
  files: [],
  updatedAt: 10,
})
async function inBox<T>(id: string, f: (d: AawaraDB) => PromiseLike<T>): Promise<T> {
  const d = new AawaraDB(box(id))
  try {
    return await f(d)
  } finally {
    d.close()
  }
}
const fill = (id: string) =>
  inBox(id, async (d) => {
    await d.tickets.put(ticket(id))
    await d.journal.put({ ...blankEntry('2027-05-01', 1, ['KA'], 1), text: `words ${id}`, rev: 1, updatedAt: 10 })
    await d.money.add({ at: 5, amount: 40, tag: 'Food', note: id, cash: true })
  })
/** What lies in the box, or null if there is none. Looking does not make one. */
const inside = async (id: string) =>
  (await Dexie.exists(box(id)))
    ? inBox(id, async (d) => [
        (await d.tickets.toArray())[0]?.pnr,
        (await d.journal.get('2027-05-01'))?.text,
        (await d.money.toArray())[0]?.note,
      ])
    : null
const whole = (id: string) => [`PNR-${id}`, `words ${id}`, id]
const list = async (now = Date.now()) =>
  (await canComeBack(await past.rows.toArray(), await shelf.journeys.toArray(), now)).map((d) => d.row.title)
const titles = async () => (await shelf.journeys.toArray()).map((j) => j.title).sort()
/** Deleted so many days ago. */
const age = (id: number, days: number) => past.rows.update(id, { at: Date.now() - days * DAY })
/** The phone is full for everything that wants to go into this database. */
function fullFor(name: string) {
  const real = { put: IDBObjectStore.prototype.put, add: IDBObjectStore.prototype.add }
  for (const k of ['put', 'add'] as const)
    vi.spyOn(IDBObjectStore.prototype, k).mockImplementation(function (this: IDBObjectStore, ...a: unknown[]) {
      if (this.transaction.db.name === name) throw new DOMException('no room', 'QuotaExceededError')
      return real[k].apply(this, a as never)
    } as never)
}
/** Stops somebody in the middle until `go` is called. `there` is done when they have come to that point. */
function gate() {
  let go = () => {}
  let arrive = () => {}
  const open = new Promise<void>((r) => (go = r))
  const there = new Promise<void>((r) => (arrive = r))
  const pass = () => {
    arrive()
    return open
  }
  return { go: () => go(), there, pass }
}
/** The clean-up stands still at the worst moment: it has decided, and the box is not deleted yet. */
function slowDelete() {
  const g = gate()
  const real = Dexie.delete.bind(Dexie)
  vi.spyOn(Dexie, 'delete').mockImplementation((async (n: string) => {
    await g.pass()
    return real(n)
  }) as never)
  return g
}
/** Whoever brings it back stands still at the worst moment: it has the plan in hand, and nothing is written yet. */
function slowBack() {
  const g = gate()
  const real = past.rows.get.bind(past.rows) as (id: number) => Promise<unknown>
  vi.spyOn(past.rows, 'get').mockImplementationOnce((async (id: number) => {
    const r = await real(id)
    await g.pass()
    return r
  }) as never)
  return g
}
const later = () => Date.now() + (DAYS + 1) * DAY
const soon = () => new Promise((r) => setTimeout(r, 40))

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await db.delete()
  await db.open()
  await past.rows.clear()
  await shelf.journeys.clear()
  await shelf.proof.clear()
  for (const id of [A, B]) {
    await Dexie.delete(box(id))
    await fill(id)
  }
  await shelf.journeys.bulkPut([journey(A, 'Stones'), journey(B, 'Hills')])
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('deleting a journey', () => {
  it('takes the plan away and leaves the tickets, the money and the pages where they are', async () => {
    await dropJourney(journey(A, 'Stones'))
    expect(await titles()).toEqual(['Hills'])
    expect(await inside(A)).toEqual(whole(A))
    expect(await list()).toEqual(['Stones'])
  })
  it('keeps the plan as it is on the phone, not as the page last saw it', async () => {
    const seen = journey(A, 'Stones')
    await shelf.journeys.update(A, { budget: 12000, updatedAt: 20 })
    const id = await dropJourney(seen)
    await bringBack(id)
    expect(await shelf.journeys.get(A)).toEqual({ ...seen, budget: 12000, updatedAt: 20 })
  })
  it('deletes nothing when there is no room for the way back', async () => {
    fullFor('aawara-past')
    await expect(dropJourney(journey(A, 'Stones'))).rejects.toBeInstanceOf(NoRoom)
    expect(await titles()).toEqual(['Hills', 'Stones'])
    expect(await inside(A)).toEqual(whole(A))
  })
  it('a delete that failed leaves the journey, and does not list it as deleted', async () => {
    vi.spyOn(shelf.journeys, 'delete').mockRejectedValueOnce(new Error('no'))
    await expect(dropJourney(journey(A, 'Stones'))).rejects.toThrow('no')
    expect(await titles()).toEqual(['Hills', 'Stones'])
    expect(await past.rows.count()).toBe(1)
    expect(await list()).toEqual([])
  })
})

describe('bringing it back', () => {
  it('puts everything back as it was', async () => {
    const was = await shelf.journeys.get(A)
    const id = await dropJourney(journey(A, 'Stones'))
    expect(await bringBack(id)).toEqual(was)
    expect(await shelf.journeys.get(A)).toEqual(was)
    expect(await inside(A)).toEqual(whole(A))
    expect(await list()).toEqual([])
    // A second tap finds nothing to do and breaks nothing.
    expect(await bringBack(id)).toBeNull()
    expect(await titles()).toEqual(['Hills', 'Stones'])
  })
  it('the newer plan stays, on whichever side it is', async () => {
    const one = await dropJourney(journey(A, 'Stones'))
    await shelf.journeys.put(journey(A, 'Newer from a backup', { updatedAt: 99 }))
    await bringBack(one)
    expect((await shelf.journeys.get(A))?.title).toBe('Newer from a backup')
    await dropJourney(journey(A, ''))
    await shelf.journeys.put(journey(A, 'Older from a backup', { updatedAt: 1 }))
    const [d] = await canComeBack(await past.rows.toArray(), await shelf.journeys.toArray())
    await bringBack(d!.id)
    expect((await shelf.journeys.get(A))?.title).toBe('Newer from a backup')
  })
  it('on a full phone it says so, and the way back is still there for the next try', async () => {
    const id = await dropJourney(journey(A, 'Stones'))
    fullFor('aawara-shelf')
    await expect(bringBack(id)).rejects.toBeInstanceOf(NoRoom)
    vi.restoreAllMocks()
    expect(await list()).toEqual(['Stones'])
    await bringBack(id)
    expect(await titles()).toEqual(['Hills', 'Stones'])
  })
  it('a second tap while the first is still at work says nothing wrong', async () => {
    const id = await dropJourney(journey(A, 'Stones'))
    const win = new EventTarget()
    const said: string[] = []
    win.addEventListener('toast', (e) => said.push((e as CustomEvent<{ msg: string }>).detail.msg))
    vi.stubGlobal('window', win)
    await Promise.all([undo(id, true), undo(id, true)])
    expect(said).toEqual(['Stones is back.'])
    expect(await titles()).toEqual(['Hills', 'Stones'])
    // Later it is really gone from the list, and that is said.
    await undo(id, true)
    expect(said[1]).toContain('gone for good')
  })
  it('is offered once on the page that is loaded next, and one tap opens the journey again', async () => {
    sayLater(await dropJourney(journey(A, 'Stones')), 'Stones')
    // A page that is loaded anew knows only what is on the phone.
    const load = async () => {
      vi.resetModules()
      const win = Object.assign(new EventTarget(), { scrollTo: () => {} })
      const said: { msg: string; undo?: () => void }[] = []
      win.addEventListener('toast', (e) => said.push((e as CustomEvent).detail))
      const assign = vi.fn()
      vi.stubGlobal('window', win)
      vi.stubGlobal('location', { pathname: '/new', search: '', hash: '', assign, replace: assign })
      vi.stubGlobal('history', { state: null, scrollRestoration: 'auto' })
      const fresh = await import('../../src/journey/drop')
      fresh.offerBack()
      await soon()
      return { said, assign }
    }
    const first = await load()
    expect(first.said.map((s) => s.msg)).toEqual(['Stones is deleted.'])
    expect(await titles()).toEqual(['Hills'])
    first.said[0]?.undo?.()
    await vi.waitFor(() => expect(first.assign).toHaveBeenCalledWith(`/j/${A}`))
    expect(await titles()).toEqual(['Hills', 'Stones'])
    expect(await inside(A)).toEqual(whole(A))
    expect((await load()).said).toEqual([])
  })
})

describe('what was deleted in the last 30 days', () => {
  it('the latest first, each journey once, and only what is not back', async () => {
    const a = await dropJourney(journey(A, 'Stones'))
    await age(a, 5)
    await dropJourney(journey(B, 'Hills'))
    expect(await list()).toEqual(['Hills', 'Stones'])
    await bringBack(a)
    expect(await list()).toEqual(['Hills'])
    await shelf.journeys.update(A, { title: 'Stones again', updatedAt: 30 })
    await age(await dropJourney(journey(A, '')), 2)
    await shelf.journeys.put(journey(A, 'Stones', { updatedAt: 20 }))
    await dropJourney(journey(A, ''))
    expect(await list()).toEqual(['Stones', 'Hills'])
  })
  it('ends after 30 days, and a line that cannot be read does not hide the others', async () => {
    const a = await dropJourney(journey(A, 'Stones'))
    const b = await dropJourney(journey(B, 'Hills'))
    await age(a, DAYS - 0.1)
    expect(await list()).toEqual(['Hills', 'Stones'])
    await age(a, DAYS + 0.1)
    expect(await list()).toEqual(['Hills'])
    await age(a, 1)
    await past.rows.update(b, { before: new Uint8Array([1, 2, 3]) })
    expect(await list()).toEqual(['Stones'])
  })
})

describe('the quiet clean-up', () => {
  it('after 30 days the box, its second copies and its history go, and nothing else', async () => {
    const id = await dropJourney(journey(A, 'Stones'))
    for (const k of [`own.${A}.aawara.wal.x`, `own.${A}.aawara.typed.y`, `own.${B}.aawara.wal.x`, 'aawara.wal.x'])
      localStorage.setItem(k, 'words')
    for (const j of [A, B, 'trip']) await past.rows.add({ journey: j, at: 1, say: 'one day more', before: new Uint8Array() })
    await shelf.proof.add({ id: 'p1', journey: A, state: 'KA', kind: 'photo' } as never)
    await db.tickets.put(ticket('trip'))
    await tidy(Date.now() + (DAYS - 0.1) * DAY)
    expect(await inside(A)).toEqual(whole(A))
    expect(await bringBack(id)).not.toBeNull()
    await dropJourney(journey(A, 'Stones'))

    await tidy(later())
    expect(await inside(A)).toBeNull()
    expect(await inside(B)).toEqual(whole(B))
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort()).toEqual([
      'aawara.wal.x',
      `own.${B}.aawara.wal.x`,
    ])
    expect((await past.rows.toArray()).map((r) => r.journey)).toEqual([B, 'trip'])
    // His photos in the record were promised to stay.
    expect(await shelf.proof.count()).toBe(1)
    expect((await db.tickets.toArray()).map((t) => t.pnr)).toEqual(['PNR-trip'])
  })
  it('never deletes the box of a journey that is on the shelf', async () => {
    await dropJourney(journey(A, 'Stones'))
    await shelf.journeys.put(journey(A, 'Back by a backup'))
    await tidy(later())
    expect(await inside(A)).toEqual(whole(A))
    expect(await titles()).toEqual(['Back by a backup', 'Hills'])
    expect(await past.rows.count()).toBe(0)
  })
  it('counts the 30 days from the last time it was deleted', async () => {
    await age(await dropJourney(journey(A, 'Stones')), DAYS + 5)
    await shelf.journeys.put(journey(A, 'Stones'))
    await dropJourney(journey(A, 'Stones'))
    await tidy()
    expect(await inside(A)).toEqual(whole(A))
    expect(await list()).toEqual(['Stones'])
  })
  it('deletes nothing as long as a newer line cannot be read: nobody knows whose box it needs', async () => {
    await age(await dropJourney(journey(A, 'Stones')), DAYS + 5)
    await past.rows.add({ journey: 'dropped', at: Date.now(), say: 'Stones', before: new Uint8Array([1]) })
    await tidy().catch(() => {})
    expect(await inside(A)).toEqual(whole(A))
    expect(await past.rows.count()).toBe(2)
  })
  it('when the box cannot be deleted, it is tried again the next time', async () => {
    await dropJourney(journey(A, 'Stones'))
    vi.spyOn(Dexie, 'delete').mockRejectedValueOnce(new Error('busy'))
    await tidy(later())
    expect(await past.rows.count()).toBe(1)
    await tidy(later())
    expect(await inside(A)).toBeNull()
    expect(await past.rows.count()).toBe(0)
  })
})

describe('the clean-up and the way back at the same moment', () => {
  it('whoever starts when: a journey on the shelf has its box, and one that is gone is not half there', async () => {
    const ends = new Set<string>()
    for (let wait = 0; wait < 12; wait++)
      for (const first of ['tidy', 'back']) {
        await past.rows.clear()
        await shelf.journeys.put(journey(A, 'Stones'))
        if (!(await inside(A))) await fill(A)
        const id = await dropJourney(journey(A, 'Stones'))
        const turns = async () => {
          for (let i = 0; i < wait; i++) await new Promise((r) => setImmediate(r))
        }
        const [, row] = await Promise.all([
          (first === 'tidy' ? Promise.resolve() : turns()).then(() => tidy(later())),
          (first === 'back' ? Promise.resolve() : turns()).then(() => bringBack(id)),
        ])
        const there = Boolean(await shelf.journeys.get(A))
        expect(there).toBe(Boolean(row))
        expect(await inside(A)).toEqual(there ? whole(A) : null)
        ends.add(there ? 'back' : 'gone')
      }
    // Both really happened, or this has shown nothing.
    expect([...ends].sort()).toEqual(['back', 'gone'])
  })
  it('brought back first: the clean-up leaves it alone', async () => {
    const id = await dropJourney(journey(A, 'Stones'))
    const g = slowBack()
    const back = bringBack(id)
    await g.there
    await tidy(later())
    expect(await inside(A)).toEqual(whole(A))
    g.go()
    expect((await back)?.title).toBe('Stones')
    await tidy(later())
    expect(await titles()).toEqual(['Hills', 'Stones'])
    expect(await inside(A)).toEqual(whole(A))
  })
  it('cleared away first: it is told that it is gone, and no empty journey appears', async () => {
    const id = await dropJourney(journey(A, 'Stones'))
    const g = slowDelete()
    const clean = tidy(later())
    await g.there
    const back = bringBack(id)
    await soon()
    expect(await titles()).toEqual(['Hills'])
    g.go()
    expect(await back).toBeNull()
    await clean
    expect(await titles()).toEqual(['Hills'])
    expect(await inside(A)).toBeNull()
  })
  it('a backup that brings it in waits for the clean-up, and then comes in whole', async () => {
    const o = await openBackup(await makeBackup(null), null)
    await dropJourney(journey(A, 'Stones'))
    const g = slowDelete()
    const clean = tidy(later())
    await g.there
    const back = restore(o)
    await soon()
    expect(await titles()).toEqual(['Hills'])
    g.go()
    await Promise.all([clean, back])
    expect(await titles()).toEqual(['Hills', 'Stones'])
    expect(await inside(A)).toEqual(whole(A))
  })
  it('deleted again while the clean-up runs: it has its full 30 days', async () => {
    // The clean-up is busy with the box of the other one.
    await age(await dropJourney(journey(B, 'Hills')), DAYS + 5)
    await age(await dropJourney(journey(A, 'Stones')), DAYS + 5)
    await shelf.journeys.put(journey(A, 'Stones'))
    const g = slowDelete()
    const clean = tidy()
    await g.there
    const drop = dropJourney(journey(A, 'Stones'))
    await soon()
    g.go()
    await Promise.all([clean, drop])
    expect(await inside(A)).toEqual(whole(A))
    expect(await list()).toEqual(['Stones'])
  })
  it('a browser without locks never clears anything away, and everything else works', async () => {
    vi.stubGlobal('navigator', {})
    const id = await dropJourney(journey(A, 'Stones'))
    await tidy(later())
    expect(await inside(A)).toEqual(whole(A))
    expect((await bringBack(id))?.title).toBe('Stones')
  })
  it('whoever waits too long is told that the phone is slow, and nothing was done', async () => {
    const g = gate()
    const long = alone(g.pass)
    await g.there
    const f = vi.fn(async () => 1)
    await expect(alone(f, 20)).rejects.toBeInstanceOf(TooSlow)
    expect(f).not.toHaveBeenCalled()
    g.go()
    await long
    expect(await alone(f)).toBe(1)
  })
})
