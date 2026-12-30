import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup, openBackup, restore } from '../../src/core/backup'
import { AawaraDB, type FileRow, type TicketRow, tick } from '../../src/core/db'
import { addFile, blankEntry, noteOf, saveEntry, writeWal } from '../../src/core/journal'
import { savePack } from '../../src/core/pack'
import { attachPaper, savePaper, saveTyped } from '../../src/core/typed'
import { fixture } from '../fixture'

let n = 0
let d: AawaraDB
const fresh = () => new AawaraDB(`b${n++}`)
beforeEach(() => {
  localStorage.clear()
  d = fresh()
})
const full = () => Object.assign(new Error('no room'), { name: 'QuotaExceededError' })
const page = (id: string, text: string, over = {}) => ({ ...blankEntry(id, 1, ['PB'], 1), text, rev: 1, updatedAt: 10, ...over })
const ticket = (over: Partial<TicketRow> = {}): TicketRow => ({
  id: 't-T1-0',
  legId: 'T1',
  option: 0,
  title: 'Town 1 to Town 2',
  date: '2027-01-01',
  status: 'booked',
  pnr: '1234567890',
  note: '',
  costInr: null,
  files: [],
  updatedAt: 10,
  ...over,
})
async function withPhotos(count: number) {
  const photos: { fileId: string; caption: string }[] = []
  for (let i = 0; i < count; i++)
    photos.push({ fileId: await addFile(new Blob([`photo ${i}`], { type: 'image/jpeg' }), `${i}.jpg`, d, '2027-01-01'), caption: '' })
  await saveEntry(page('2027-01-01', 'the first day', { photos }), d)
  return photos
}
/** The file with its table of contents changed, as another version of the app would have written it. */
async function rewrite(b: Blob, change: (m: Record<string, unknown>) => void) {
  const len = new DataView(await b.slice(8, 12).arrayBuffer()).getUint32(0)
  const m = JSON.parse(await b.slice(12, 12 + len).text())
  change(m)
  const out = new TextEncoder().encode(JSON.stringify(m))
  const l = new Uint8Array(4)
  new DataView(l.buffer).setUint32(0, out.byteLength)
  return new Blob([b.slice(0, 8), l, out, b.slice(12 + len)])
}

describe('a backup that comes back to a phone with too little room', () => {
  it('words, tickets and plan come first. Photos follow as far as there is room, he is told the number, and a second try brings the rest', async () => {
    await withPhotos(5)
    await d.tickets.put(ticket())
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    let room = 2
    const put = to.files.put.bind(to.files)
    const spy = vi.spyOn(to.files, 'put').mockImplementation(((f: FileRow) => (room-- > 0 ? put(f) : Promise.reject(full()))) as never)
    const r = await restore(o, to)
    expect((await to.journal.get('2027-01-01'))?.text).toBe('the first day')
    expect(await to.tickets.count()).toBe(1)
    expect(r).toMatchObject({ pages: 1, files: 2, left: 3 })
    spy.mockRestore()
    expect(await restore(o, to)).toEqual({ pages: 0, files: 3, tickets: 1, keptNewer: 0 })
    expect(await to.files.count()).toBe(5)
  })
  it('one row that is not whole does not keep all the others out', async () => {
    await withPhotos(1)
    await d.tickets.bulkPut([ticket()])
    const b = await makeBackup(null, d)
    const o = await openBackup(b, null)
    ;(o.rows.journal as unknown[]).push(null, { text: 'no name' }, { id: '2027-01-02', text: 'only words' })
    ;(o.rows.tickets as unknown[]).push({ pnr: 1 }, 'x')
    ;(o.rows.money as unknown[]).push(null)
    const to = fresh()
    await restore(o, to)
    expect(await to.journal.toCollection().primaryKeys()).toEqual(['2027-01-01', '2027-01-02'])
    expect((await to.journal.get('2027-01-02'))?.photos).toEqual([])
    expect(await to.tickets.count()).toBe(1)
  })
})

describe('what goes into a backup', () => {
  it('words that only fitted into the second copy are in it', async () => {
    await saveEntry(page('2027-01-01', 'the first day'), d)
    const put = vi.spyOn(d.journal, 'put').mockRejectedValue(full())
    // As the page does it: the second copy first, then the database, which refuses.
    for (const e of [
      page('2027-01-01', 'the first day, and the evening', { rev: 2, updatedAt: 20 }),
      page('2027-01-02', 'written on a full phone'),
    ]) {
      writeWal(noteOf(e))
      expect(await saveEntry(e, d)).toBe('words-only')
    }
    put.mockRestore()
    expect((await d.journal.get('2027-01-01'))?.text).toBe('the first day')
    const to = fresh()
    const b = await makeBackup(null, d)
    localStorage.clear()
    await restore(await openBackup(b, null), to)
    expect((await to.journal.toArray()).map((e) => e.text)).toEqual(['the first day, and the evening', 'written on a full phone'])
  })
  it('a booking number the full phone has not taken yet is in it', async () => {
    await d.tickets.put(ticket({ pnr: '' }))
    const of = { legId: 'T1', option: 0, title: 'Town 1 to Town 2', date: '2027-01-01' }
    const other = { ...of, legId: 'T2', title: 'Town 2 to Town 3' }
    const put = vi.spyOn(d.tickets, 'put').mockRejectedValue(full())
    const paper = vi.spyOn(d.papers, 'put').mockRejectedValue(full())
    for (const t of [of, other]) await saveTyped({ kind: 'ticket', of: t, field: 'pnr', value: `PNR${t.legId}`, at: 1 }, d).catch(() => {})
    await saveTyped({ kind: 'paper', label: 'Bank', value: '1800-1', at: 1 }, d).catch(() => {})
    put.mockRestore()
    paper.mockRestore()
    const to = fresh()
    const b = await makeBackup(null, d)
    localStorage.clear()
    await restore(await openBackup(b, null), to)
    expect((await to.tickets.toArray()).map((t) => [t.legId, t.pnr])).toEqual([
      ['T1', 'PNRT1'],
      ['T2', 'PNRT2'],
    ])
    expect((await to.papers.toArray()).map((p) => [p.label, p.number])).toEqual([['Bank', '1800-1']])
  })
  it('a photo the phone cannot read any more is left out and named. The rest is saved', async () => {
    const photos = await withPhotos(3)
    const get = d.files.get.bind(d.files)
    vi.spyOn(d.files, 'get').mockImplementation((async (id: string) => {
      const f = (await get(id)) as FileRow
      if (id !== photos[1]?.fileId) return f
      return {
        ...f,
        blob: Object.assign(new Blob(['x']), { arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }),
      }
    }) as never)
    const { packBackup } = await import('../../src/core/backup')
    const { file, lost } = await packBackup(null, d)
    expect(lost).toEqual(['1.jpg'])
    expect(await restore(await openBackup(file, null), fresh())).toMatchObject({ pages: 1, files: 2 })
  })
  it('the small copy has every word and every ticket paper, no photos and no voice, and says so', async () => {
    await withPhotos(3)
    const id = await addFile(new Blob(['the ticket'], { type: 'application/pdf' }), 'ticket.pdf', d)
    await d.tickets.put(ticket({ files: [id] }))
    await attachPaper('ID', new Blob(['id card'], { type: 'image/jpeg' }), 'id.jpg', d)
    const { packBackup } = await import('../../src/core/backup')
    const o = await openBackup((await packBackup(null, d, true)).file, null)
    expect(o.check).toMatchObject({ ok: true, without: 3, counts: { pages: 1, files: 2, tickets: 1 } })
    // Brought back to the phone that still has them, no photo disappears from a page.
    await restore(o, d)
    expect((await d.journal.get('2027-01-01'))?.photos).toHaveLength(3)
    expect(await d.files.count()).toBe(5)
  })
  it('ticks from a rehearsal stay out', async () => {
    await d.checks.bulkPut([
      { id: 'do.1.0', at: 1 },
      { id: 'play.do.1.1', at: 1 },
    ])
    const to = fresh()
    await restore(await openBackup(await makeBackup(null, d), null), to)
    expect(await to.checks.toCollection().primaryKeys()).toEqual(['do.1.0'])
  })
})

describe('files that are not what they should be', () => {
  it('from a newer version of the app: he is told to let the newer version in, not that it is broken', async () => {
    await withPhotos(1)
    const b = await rewrite(await makeBackup(null, d), (m) => {
      m.v = 2
    })
    expect((await openBackup(b, null)).check.fatal).toMatch(/newer version/)
  })
  it('from an older version, without a table that came later: the rest comes back', async () => {
    await withPhotos(1)
    const b = await rewrite(await makeBackup(null, d), (m) => {
      delete (m.tables as Record<string, unknown>).papers
    })
    const to = fresh()
    expect(await restore(await openBackup(b, null), to)).toMatchObject({ pages: 1, files: 1 })
  })
  it('an empty file is called empty', async () => {
    expect((await openBackup(new Blob([]), null)).check.fatal).toMatch(/empty/)
  })
  it('a header that claims to be gigantic does not pull the whole file into memory', async () => {
    await withPhotos(1)
    const b = await makeBackup(null, d)
    const bad = new Blob([b.slice(0, 8), new Uint8Array([0xff, 0xff, 0xff, 0xff]), b.slice(12)])
    const slice = vi.spyOn(bad, 'slice')
    expect((await openBackup(bad, null)).check.fatal).toMatch(/damaged/)
    expect(slice).toHaveBeenCalledTimes(1)
  })
})

describe('two records of the same thing', () => {
  const both = async (mine: TicketRow, theirs: TicketRow) => {
    await d.tickets.put(theirs)
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    await to.tickets.put(mine)
    await restore(o, to)
    return to.tickets.get(mine.id)
  }
  it('a ticket begun afresh after a loss does not hide the paper and the number from the backup', async () => {
    const t = await both(ticket({ pnr: '', status: 'to-book', note: 'window seat', updatedAt: 99 }), ticket({ files: ['pdf'] }))
    expect(t).toMatchObject({ pnr: '1234567890', status: 'booked', note: 'window seat', files: ['pdf'] })
  })
  it('a file he took off on purpose stays off', async () => {
    const t = await both(ticket({ files: [], gone: ['pdf'], updatedAt: 99 }), ticket({ files: ['pdf'] }))
    expect(t).toMatchObject({ files: [], gone: ['pdf'] })
  })
  it('a paper keeps its pictures from both sides, and one paper does not become two', async () => {
    await savePaper('ID', () => ({ number: '1234', fileIds: ['front'] }), d)
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    await savePaper('ID', () => ({ number: '', fileIds: ['back'] }), to)
    await restore(o, to)
    const rows = await to.papers.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ number: '1234' })
    expect([...(rows[0]?.fileIds ?? [])].sort()).toEqual(['back', 'front'])
  })
  it('a tick he took back after the backup stays taken back. A tick from after that comes in', async () => {
    await tick('pack.water', true, 5, d)
    const old = await openBackup(await makeBackup(null, d), null)
    await tick('pack.water', false, 9, d)
    await restore(old, d)
    expect(await d.checks.get('pack.water')).toBeUndefined()
    const other = fresh()
    await tick('pack.water', true, 20, other)
    await restore(await openBackup(await makeBackup(null, other), null), d)
    expect(await d.checks.get('pack.water')).toBeTruthy()
  })
})

describe('the backup knows another trip file than the phone', () => {
  function renumbered() {
    const p = fixture()
    p.builtAt = '2099-01-01T00:00:00Z'
    for (const l of p.legs) l.id = `N${l.id.slice(1)}`
    for (const x of p.days) for (const t of x.timeline) if (t.legId) t.legId = `N${t.legId.slice(1)}`
    return p
  }
  it('phone has the newer one: the old ticket lands on the right train', async () => {
    await savePack(fixture(), d)
    await d.tickets.put(ticket())
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    await savePack(renumbered(), to)
    await restore(o, to)
    expect((await to.tickets.toArray()).map((t) => t.legId)).toEqual(['N1'])
    expect((await to.kv.get('pack'))?.v).toMatchObject({ builtAt: '2099-01-01T00:00:00Z' })
  })
  it('backup has the newer one: the phone takes it, and its own tickets move along', async () => {
    await savePack(renumbered(), d)
    await d.tickets.put(ticket({ id: 't-N2-0', legId: 'N2', title: 'Town 2 to Town 3' }))
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    await savePack(fixture(), to)
    await to.tickets.put(ticket())
    await restore(o, to)
    expect((await to.tickets.toArray()).map((t) => t.legId).sort()).toEqual(['N1', 'N2'])
    expect((await to.kv.get('pack'))?.v).toMatchObject({ builtAt: '2099-01-01T00:00:00Z' })
  })
  it('backup has the newer one but there is no room for it: words and tickets come in all the same, on the right train', async () => {
    await savePack(renumbered(), d)
    await saveEntry(page('2027-01-01', 'mine'), d)
    await d.tickets.put(ticket({ id: 't-N2-0', legId: 'N2', title: 'Town 2 to Town 3' }))
    const o = await openBackup(await makeBackup(null, d), null)
    const to = fresh()
    await savePack(fixture(), to)
    const put = to.kv.put.bind(to.kv)
    vi.spyOn(to.kv, 'put').mockImplementation(((r: { k: string }) => (r.k === 'pack' ? Promise.reject(full()) : put(r as never))) as never)
    expect(await restore(o, to)).toMatchObject({ pages: 1 })
    expect((await to.tickets.toArray()).map((t) => t.legId)).toEqual(['T2'])
  })
  it('a trip file that would break the screens stays out, his own things come in', async () => {
    await savePack(fixture(), d)
    await saveEntry(page('2027-01-01', 'mine'), d)
    const o = await openBackup(await makeBackup(null, d), null)
    const row = (o.rows.kv as { k: string; v: { days: unknown[] } }[]).find((r) => r.k === 'pack')
    if (row) row.v.days = [null]
    const to = fresh()
    expect(await restore(o, to)).toMatchObject({ pages: 1, noPlan: true })
    expect(await to.kv.get('pack')).toBeUndefined()
  })
})
