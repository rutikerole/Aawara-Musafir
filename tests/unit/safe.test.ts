import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup, openBackup, restore } from '../../src/core/backup'
import { readBody } from '../../src/core/body'
import { listsFor } from '../../src/core/checklists'
import { istToMs } from '../../src/core/clock'
import { cleanCode, gzip, newRecoveryCode, randomBytes, seal, toB64u, unseal, utf8 } from '../../src/core/crypto'
import { AawaraDB, type BodyRow, dropBallast, layBallast, removeRow } from '../../src/core/db'
import { addFile, blankEntry, NoRoom, noteOf, openEntry, readWal, rescueAll, revisions, saveEntry, writeWal } from '../../src/core/journal'
import { climbBack, keepPlan, keepRest, readBoat, readRest } from '../../src/core/lifeboat'
import { readMoney } from '../../src/core/money'
import { openPack, packLink, readPackFile } from '../../src/core/pack'
import { buildPlan } from '../../src/core/planner'
import { leftStates, makeTrail, mayPublish, privacyWarnings, toPublicPage } from '../../src/core/publish'
import { moveTicket, saveTicket, ticketOf } from '../../src/core/tickets'
import { fixture } from '../fixture'

let n = 0
let d: AawaraDB
beforeEach(() => {
  localStorage.clear()
  ;(localStorage as unknown as { full: boolean }).full = false
  d = new AawaraDB(`t${n++}`)
})
const page = (id: string, day: number, text: string, rev = 1) => ({
  ...blankEntry(id, day, ['PB'], 1000),
  text,
  rev,
  updatedAt: 1000 + rev,
})

describe('the journal never loses words', () => {
  it('brings back text typed in the instant before the tab was killed', async () => {
    await saveEntry(page('2027-01-01', 2, 'The sea was'), d)
    writeWal({ id: '2027-01-01', text: 'The sea was loud and I was not afraid', title: '', rev: 2, at: 5, day: 2, states: ['PB'] })
    const { entry, rescued } = await openEntry('2027-01-01', 2, ['PB'], 9, d)
    expect(entry.text).toBe('The sea was loud and I was not afraid')
    expect(rescued).toBe(true)
    // the second copy stays, and says the same as the first
    expect(readWal('2027-01-01')).toMatchObject({ text: entry.text, rev: entry.rev })
    expect(await rescueAll(d)).toBe(0)
    expect((await d.journal.get('2027-01-01'))?.text).toBe(entry.text)
  })
  it('rescues a page that never reached the database at all', async () => {
    writeWal({ id: '2027-01-05', text: 'Only here', title: '', rev: 1, at: 5, day: 6, states: ['OD'] })
    expect(await rescueAll(d)).toBe(1)
    expect(await d.journal.get('2027-01-05')).toMatchObject({ text: 'Only here', day: 6, states: ['OD'] })
  })
  it('an older emergency copy never overwrites newer words', async () => {
    await saveEntry(page('x', 1, 'new', 9), d)
    writeWal({ id: 'x', text: 'old', title: '', rev: 3, at: 5, day: 1, states: [] })
    expect((await openEntry('x', 1, [], 9, d)).entry.text).toBe('new')
  })
  it('keeps what was there before a big deletion', async () => {
    const long = 'A long evening by the river, and a man who sold me tea for nothing.'
    await saveEntry(page('x', 1, long, 1), d)
    await saveEntry(page('x', 1, '', 2), d)
    expect((await revisions('x', d))[0]?.text).toBe(long)
  })
  it('keeps what was there when words are pasted over, or taken away letter by letter', async () => {
    const a = 'The fort at dusk, and two hundred parrots.'
    await saveEntry(page('x', 1, a, 1), d)
    await saveEntry(page('x', 1, 'Something else, of nearly the same length', 2), d)
    expect((await revisions('x', d)).map((r) => r.text)).toEqual([a])
    const b = 'Rain on the tin roof all night long.'
    await saveEntry(page('y', 1, b, 1), d)
    for (let i = 1; i <= 20; i++) await saveEntry(page('y', 1, b.slice(0, -i), 1 + i), d)
    expect((await revisions('y', d)).map((r) => r.text)).toContain(b)
  })
  it('normal typing and small corrections do not fill the older versions', async () => {
    let t = ''
    for (let i = 1; i <= 30; i++) {
      t += i % 7 ? 'word ' : 'wrod '
      await saveEntry(page('x', 1, t, i), d)
    }
    await saveEntry(page('x', 1, t.replace('wrod', 'word'), 31), d)
    expect(await revisions('x', d)).toEqual([])
  })
  it('a photo from the window that was behind is not lost, and neither is its text', async () => {
    await saveEntry({ ...page('x', 1, 'window one', 5), photos: [{ fileId: 'a', caption: '' }] }, d)
    expect(await saveEntry({ ...page('x', 1, 'window two', 3), photos: [{ fileId: 'b', caption: '' }] }, d)).toBe('elsewhere')
    const now = await d.journal.get('x')
    expect(now?.text).toBe('window one')
    expect(now?.photos.map((p) => p.fileId)).toEqual(['a', 'b'])
  })
  it('a photo whose page was closed too early finds its way back, once', async () => {
    const id = await addFile(new Blob(['jpeg'], { type: 'image/jpeg' }), 'p.jpg', d, '2027-01-03')
    expect((await openEntry('2027-01-03', 4, ['PB'], 9, d)).entry.photos.map((p) => p.fileId)).toEqual([id])
    const { entry } = await openEntry('2027-01-03', 4, ['PB'], 9, d)
    expect(entry.photos).toHaveLength(1)
    // taken off on purpose: it stays off
    await saveEntry({ ...entry, photos: [], gone: [{ fileId: id, caption: '' }], rev: entry.rev + 1 }, d)
    expect((await openEntry('2027-01-03', 4, ['PB'], 9, d)).entry.photos).toEqual([])
  })
  it('the database is thrown away: words, plan and tickets come back from the second copy', async () => {
    const e = page('2027-01-01', 2, 'The sea was loud')
    writeWal(noteOf(e))
    await saveEntry(e, d)
    await saveTicket({ legId: 'T1', option: 0, title: 'x', date: '2026-12-31' }, { pnr: '4512378906', status: 'booked' }, d)
    await d.kv.put({ k: 'ops', v: [{ kind: 'option', id: 'o', legId: 'T3', option: 1 }] })
    await keepPlan(fixture())
    keepRest(await readRest(d))
    const empty = new AawaraDB(`t${n++}`)
    const boat = await readBoat()
    expect(await climbBack(boat!, empty)).toBe(true)
    expect(await rescueAll(empty)).toBe(1)
    expect((await empty.journal.get('2027-01-01'))?.text).toBe('The sea was loud')
    expect((await empty.tickets.toArray())[0]).toMatchObject({ pnr: '4512378906', status: 'booked' })
    expect((await empty.kv.get('pack'))?.v).toMatchObject({ format: 'aawara-pack' })
    expect((await empty.kv.get('ops'))?.v).toHaveLength(1)
    // a second time adds nothing
    await climbBack(boat!, empty)
    expect(await empty.tickets.count()).toBe(1)
  })
  it('the second copy is given up before a single word is', () => {
    localStorage.setItem('aawara.boat.plan', 'x'.repeat(100))
    const real = localStorage.setItem.bind(localStorage)
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (localStorage.getItem('aawara.boat.plan')) throw new Error('full')
      real(k, v)
    })
    expect(writeWal(noteOf(page('x', 1, 'words')))).toBe(true)
    vi.restoreAllMocks()
    expect(readWal('x')?.text).toBe('words')
  })
  it('no photo or ticket is taken in when there is no room to spare for words', async () => {
    vi.spyOn(d.kv, 'put').mockRejectedValue(Object.assign(new Error(), { name: 'UnknownError' }))
    await expect(addFile(new Blob(['x']), 'x', d)).rejects.toBeInstanceOf(NoRoom)
    expect(await d.files.count()).toBe(0)
    vi.restoreAllMocks()
  })
  it('two tabs: the later write wins and the other text is kept', async () => {
    await saveEntry(page('x', 1, 'tab one', 5), d)
    await saveEntry(page('x', 1, 'tab two, behind', 3), d)
    expect((await d.journal.get('x'))?.text).toBe('tab one')
    expect((await revisions('x', d)).map((r) => r.text)).toContain('tab two, behind')
  })
  it('storage full: gives back the ballast and still saves the words', async () => {
    expect(await layBallast(d)).toBe(true)
    const real = d.journal.put.bind(d.journal)
    let fails = 1
    vi.spyOn(d.journal, 'put').mockImplementation(((v: never) =>
      fails-- > 0 ? Promise.reject(Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' })) : real(v)) as never)
    expect(await saveEntry(page('x', 1, 'words'), d)).toBe('words-only')
    vi.restoreAllMocks()
    expect((await d.journal.get('x'))?.text).toBe('words')
    expect(await dropBallast(d)).toBe(false)
  })
  it('storage full with nothing to give back: keeps the emergency copy and says so', async () => {
    vi.spyOn(d.journal, 'put').mockRejectedValue(Object.assign(new Error(), { name: 'QuotaExceededError' }))
    const e = page('x', 1, 'words', 4)
    writeWal({ id: 'x', text: 'words', title: '', rev: 4, at: 1, day: 1, states: [] })
    expect(await saveEntry(e, d)).toBe('words-only')
    expect(readWal('x')?.text).toBe('words')
    ;(localStorage as unknown as { full: boolean }).full = true
    expect(writeWal({ id: 'y', text: 'z', title: '', rev: 1, at: 1, day: 1, states: [] })).toBe(false)
    expect(await saveEntry(page('y', 1, 'z'), d)).toBe('only-in-memory')
    vi.restoreAllMocks()
  })
})

describe('tickets', () => {
  const T = { legId: 'T3', option: 0, title: 'x', date: '2027-01-02' }
  it('typing the number and tapping Booked at the same moment makes one ticket with both', async () => {
    await Promise.all([
      ...['4', '45', '451', '4512378906'].map((pnr) => saveTicket(T, { pnr }, d)),
      saveTicket(T, { status: 'booked' }, d),
      saveTicket(T, { note: 'B4, 32' }, d),
    ])
    expect(await d.tickets.toArray()).toHaveLength(1)
    expect((await d.tickets.toArray())[0]).toMatchObject({ pnr: '4512378906', status: 'booked', note: 'B4, 32' })
  })
  it('old double records become one, and nothing in either is lost', async () => {
    const row = { legId: 'T3', option: 0, title: 'x', date: '2027-01-02', costInr: null }
    await d.tickets.bulkPut([
      { ...row, id: 'a', status: 'to-book', pnr: '4512378906', note: '', files: ['f'], updatedAt: 1 },
      { ...row, id: 'b', status: 'booked', pnr: '', note: 'B4', files: [], updatedAt: 2 },
    ])
    expect(ticketOf(await d.tickets.toArray(), 'T3', 0)).toMatchObject({ pnr: '4512378906', status: 'booked', note: 'B4', files: ['f'] })
    await saveTicket(T, { note: 'B5' }, d)
    expect(await d.tickets.toArray()).toHaveLength(1)
  })
  it('a ticket saved under the wrong train can be moved to the right one', async () => {
    await saveTicket(T, { pnr: '99', files: ['f'], status: 'booked' }, d)
    await moveTicket(T, { ...T, option: 1 }, d)
    const all = await d.tickets.toArray()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ option: 1, pnr: '99', files: ['f'], status: 'booked' })
  })
})

describe('backup', () => {
  const fill = async () => {
    const fileId = await addFile(new Blob(['jpegjpegjpeg'], { type: 'image/jpeg' }), 'sea.jpg', d)
    await saveEntry({ ...page('2027-01-01', 2, 'नमस्ते from the sea'), photos: [{ fileId, caption: 'low tide' }] }, d)
    await saveEntry(page('2027-01-02', 3, 'second'), d)
    await d.tickets.put({
      id: 't',
      legId: 'T1',
      title: 'x',
      date: '2026-12-31',
      status: 'booked',
      pnr: '1234567890',
      note: '',
      costInr: 500,
      option: 0,
      files: [fileId],
      updatedAt: 1,
    })
    await d.money.add({ at: 1, amount: 40, tag: 'Food', note: 'tea', cash: true })
    await d.kv.put({ k: 'ops', v: [] })
    return fileId
  }
  it('round-trips onto an empty phone', async () => {
    const id = await fill()
    const b = await makeBackup(null, d)
    const fresh = new AawaraDB(`fresh${n++}`)
    const o = await openBackup(b, null)
    expect(o.check).toMatchObject({ ok: true, locked: false, counts: { pages: 2, files: 1, tickets: 1 } })
    expect(await restore(o, fresh)).toEqual({ pages: 2, files: 1, tickets: 1, keptNewer: 0 })
    expect((await fresh.journal.get('2027-01-01'))?.text).toBe('नमस्ते from the sea')
    expect(await (await fresh.files.get(id))?.blob.text()).toBe('jpegjpegjpeg')
    expect(await restore(o, fresh)).toMatchObject({ pages: 0, files: 0 })
    expect(await fresh.money.count()).toBe(1)
  })
  it('locked: hides everything, forgives messy handwriting, refuses a wrong code', async () => {
    await fill()
    const code = newRecoveryCode()
    const b = await makeBackup(code, d)
    const raw = await b.text()
    for (const secret of ['1234567890', 'second', 'sea.jpg']) expect(raw).not.toContain(secret)
    expect((await openBackup(b, null)).check).toMatchObject({ locked: true, ok: false })
    expect((await openBackup(b, '00000-00000-00000-00000')).check.fatal).toMatch(/does not open/)
    const messy = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')
    expect((await openBackup(b, messy)).check.ok).toBe(true)
    expect(cleanCode('oil')).toBe('011')
  })
  it('broken backup: says exactly what is lost and restores the rest', async () => {
    await fill()
    const b = await makeBackup(null, d)
    const cut = b.slice(0, b.size - 6)
    const o = await openBackup(cut, null)
    expect(o.check.fatal).toBeNull()
    expect(o.check.damaged).toEqual(['1 of 1 photos and files'])
    const fresh = new AawaraDB(`fresh${n++}`)
    expect((await restore(o, fresh)).pages).toBe(2)
  })
  it('an expense he removed stays removed when an old backup comes back', async () => {
    await fill()
    const old = await makeBackup(null, d)
    const [tea] = await d.money.toArray()
    await removeRow('money', tea!.key!, d)
    await restore(await openBackup(old, null), d)
    expect(await d.money.count()).toBe(0)
  })
  it('garbage, an empty file and a cut-off header are refused, and nothing is touched', async () => {
    await fill()
    const b = await makeBackup(null, d)
    for (const bad of [new Blob(['hello there, not a backup']), new Blob([]), b.slice(0, 60)]) {
      const o = await openBackup(bad, null)
      expect(o.check.fatal).toBeTruthy()
      await expect(restore(o, d)).rejects.toThrow()
    }
    expect(await d.journal.count()).toBe(2)
  })
  it('restoring an old backup never replaces newer words, and keeps both', async () => {
    await saveEntry(page('x', 1, 'first draft', 1), d)
    const old = await openBackup(await makeBackup(null, d), null)
    await saveEntry({ ...page('x', 1, 'the better version', 2), updatedAt: 99999 }, d)
    expect(await restore(old, d)).toMatchObject({ keptNewer: 1 })
    expect((await d.journal.get('x'))?.text).toBe('the better version')
    expect((await revisions('x', d)).map((r) => r.text)).toContain('first draft')
  })
})

describe('trip pack', () => {
  it('opens with its key, from a link or a file, and with nothing else', async () => {
    const key = randomBytes(32)
    const box = await seal(key, await gzip(utf8(JSON.stringify(fixture()))))
    expect((await openPack(box, toB64u(key))).days).toHaveLength(28)
    await expect(openPack(box, toB64u(randomBytes(32)))).rejects.toThrow(/key/)
    const file = new Blob([`${toB64u(key)}\n`, box])
    expect((await readPackFile(file)).legs).toHaveLength(28)
    await expect(readPackFile(new Blob(['nope']))).rejects.toThrow()
    expect(packLink(`#pack=abcdefgh12.${toB64u(key)}`)).toEqual({ id: 'abcdefgh12', key: toB64u(key) })
    expect(packLink('#pack=short.key')).toBeNull()
    const bad = new Uint8Array(box)
    bad[40]! ^= 1
    await expect(unseal(key, bad)).rejects.toThrow()
  })
})

describe('privacy', () => {
  const pack = fixture()
  const plan = buildPlan(pack, [])
  it('nobody learns of a state until a full day after he has left it, at any hour of the trip', () => {
    for (let t = istToMs('2026-12-29'); t < istToMs('2027-02-01'); t += 3600_000) {
      const left = leftStates(plan, t)
      for (const day of plan.days) {
        if (day.type !== 'trip') continue
        const lastDay = plan.days.filter((x) => x.type === 'trip' && x.src.states.includes(day.src.states[0]!)).at(-1)!
        const gone = istToMs(lastDay.date) + 48 * 3600_000
        if (t < gone) expect(left).not.toContain(day.src.states[0])
        else expect(left).toContain(day.src.states[0])
      }
    }
  })
  it('a public page holds only what was chosen for it', () => {
    const e = {
      ...page('2027-01-01', 2, 'hello'),
      mood: 2,
      voice: [{ fileId: 'v', seconds: 3 }],
      photos: [
        { fileId: 'p', caption: 'c' },
        { fileId: 'gone', caption: '' },
      ],
    }
    expect(toPublicPage(e, 1, (id) => (id === 'p' ? '/p.webp' : undefined))).toEqual({
      n: 1,
      states: ['PB'],
      title: '',
      text: 'hello',
      photos: [{ src: '/p.webp', caption: 'c' }],
    })
  })
  it('drafts and places he is still in stay out, and no date or plan word gets through', () => {
    const at = istToMs('2027-01-04', '12:00')
    const s1 = pack.days[0]!.states
    const s6 = pack.days[5]!.states
    const old = { ...page('2026-12-31', 1, 'gone from there'), states: s1, publishedAt: 5 }
    const draft = { ...page('2027-01-01', 2, 'SECRET draft'), states: pack.days[1]!.states }
    const early = { ...page('2027-01-05', 6, 'SECRET future'), states: s6, publishedAt: 5 }
    expect(mayPublish(early, plan, at).ok).toBe(false)
    const json = JSON.stringify(makeTrail([old, draft, early], plan, at, () => undefined))
    expect(JSON.parse(json).pages).toHaveLength(1)
    expect(json).not.toMatch(/SECRET|2026-12-31|2027-01-0[15]|Station road|Town|Test Express/)
  })
  it('warns before a number or a plan slips out', () => {
    expect(privacyWarnings('PNR 2345678901 came through')).toHaveLength(1)
    expect(privacyWarnings('1234 5678 9012')).not.toHaveLength(0)
    expect(privacyWarnings('Tomorrow I go to the hills')).toHaveLength(1)
    expect(privacyWarnings('I drank 3 teas')).toEqual([])
  })
})

describe('the body gets a vote', () => {
  const at = istToMs('2027-01-10', '08:00')
  const sleep = (daysAgo: number, h: number): BodyRow => ({ at: at - daysAgo * 86_400_000, kind: 'sleep', value: h })
  it.each([
    [[sleep(0, 7.5), sleep(1, 7), sleep(2, 6.5)], 'go'],
    [[sleep(0, 5.5), sleep(1, 6), sleep(2, 5.5)], 'easy'],
    [[sleep(0, 4), sleep(1, 5), sleep(2, 4.5)], 'stop'],
    [[sleep(0, 2)], 'stop'],
    [[sleep(0, 8), { at: at - 1000, kind: 'ill', value: 1 } as BodyRow], 'stop'],
    [[sleep(0, 8), { at: at - 1000, kind: 'energy', value: 1 } as BodyRow], 'easy'],
    [[], 'unknown'],
  ] as const)('reads %j as %s', (rows, pace) => {
    expect(readBody([...rows], at).pace).toBe(pace)
  })
  it('being well again lifts the stop', () => {
    expect(readBody([sleep(0, 8), { at: at - 5000, kind: 'ill', value: 1 }, { at: at - 1000, kind: 'ill', value: 0 }], at).pace).toBe('go')
  })
})

describe('lists and money', () => {
  const pack = fixture()
  const plan = buildPlan(pack, [])
  it('shows packing before the trip, and tonight at night', () => {
    const before = listsFor(pack, plan, istToMs('2026-12-30', '12:00'), '2026-12-30').map((l) => l.id)
    expect(before[0]).toBe('permits')
    expect(before).toContain('packing')
    expect(listsFor(pack, plan, istToMs('2027-01-05', '21:00'), '2027-01-05')[0]?.id).toBe('tonight')
    expect(listsFor(pack, plan, istToMs('2027-01-05', '06:00'), '2027-01-05')[0]?.id).toBe('morning')
  })
  it('at 1 am tonight is still the evening that has not ended', () => {
    const late = listsFor(pack, plan, istToMs('2027-01-06', '01:00'), '2027-01-06')[0]!
    const eve = listsFor(pack, plan, istToMs('2027-01-05', '22:00'), '2027-01-05')[0]!
    expect(late.items[0]!.id).toBe(eve.items[0]!.id)
  })
  it('works out what is left per day', () => {
    const v = readMoney(
      [{ at: istToMs('2027-01-01', '10:00'), amount: 6000, tag: 'Travel', note: '', cash: false }],
      56000,
      28,
      3,
      istToMs('2027-01-02', '10:00'),
    )
    expect(v).toMatchObject({ spent: 6000, today: 0, left: 50000, ahead: 0 })
    expect(v.perDayLeft).toBe(Math.round(50000 / 26))
  })
})
