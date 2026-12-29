import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AawaraDB, BadFile, dropBallast, keep, layBallast, logSleep, NoRoom, notKept, tick, whyNot } from '../../src/core/db'
import { addFile, openEntry, saveEntry, writeWal } from '../../src/core/journal'
import { attachTicket, saveTicket } from '../../src/core/tickets'
import { attachPaper, replayTyped, savePaper, saveTyped, waiting } from '../../src/core/typed'

let n = 0
let d: AawaraDB
beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  ;(localStorage as unknown as { full: boolean }).full = false
  d = new AawaraDB(`steady${n++}`)
})
const quota = () => Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' })
const T = { legId: 'T3', option: 0, title: 'x', date: '2027-01-02' }
const page = (text: string, rev: number) => ({
  id: '2027-01-02',
  day: 3,
  states: ['PB' as const],
  text,
  title: '',
  mood: null,
  photos: [],
  voice: [],
  rev,
  createdAt: 1,
  updatedAt: rev,
  publishedAt: null,
})

describe('kept, or said', () => {
  it('gives back the room set aside and writes again', async () => {
    await layBallast(d)
    let fails = 1
    const write = vi.fn(async () => {
      if (fails-- > 0) throw quota()
      return d.checks.put({ id: 'a', at: 1 })
    })
    await keep(write, d)
    expect(write).toHaveBeenCalledTimes(2)
    expect(await d.checks.count()).toBe(1)
    expect(await dropBallast(d)).toBe(false)
  })
  it('throws words he can read when nothing helps, and never pretends', async () => {
    const e = await keep(() => Promise.reject(quota()), d).catch((x) => x)
    expect(e).toBeInstanceOf(NoRoom)
    expect(notKept(e)).toBe(true)
    expect(whyNot(e)).toMatch(/full.*not kept/)
  })
  it('does not call every fault a full phone', async () => {
    const broken = Object.assign(new Error('backing store'), { name: 'UnknownError' })
    const e = await keep(() => Promise.reject(broken), d).catch((x) => x)
    expect(e).toBe(broken)
    expect(whyNot(e)).not.toMatch(/full/)
  })
  it('inside a larger step it never writes twice', async () => {
    await layBallast(d)
    const write = vi.fn(() => Promise.reject(quota()))
    await expect(d.transaction('rw', d.checks, d.kv, () => keep(write, d))).rejects.toThrow()
    expect(write).toHaveBeenCalledTimes(1)
    expect(await dropBallast(d)).toBe(true)
  })
  it('a night is one number, however often he taps', async () => {
    const all = () => true
    await Promise.all([logSleep(7, 5, all, d), logSleep(6, 6, all, d), logSleep(4, 7, all, d)])
    expect((await d.body.toArray()).map((r) => r.value)).toEqual([4])
  })
  it('a tick taken back is remembered as taken back', async () => {
    await tick('do.x', true, 10, d)
    await tick('do.x', false, 20, d)
    expect(await d.checks.count()).toBe(0)
    expect((await d.kv.get('unticked'))?.v).toEqual({ 'do.x': 20 })
  })
})

describe('a ticket file is never without its ticket', () => {
  const pdf = () => new Blob(['%PDF-1.4 x'], { type: 'application/pdf' })
  it('killed between the file and the ticket: neither is there, so nothing looks saved that is not', async () => {
    vi.spyOn(d.tickets, 'put').mockRejectedValue(new Error('killed'))
    await expect(attachTicket(T, pdf(), 't.pdf', d)).rejects.toThrow()
    vi.restoreAllMocks()
    expect(await d.files.count()).toBe(0)
    expect(await d.tickets.count()).toBe(0)
    const id = await attachTicket(T, pdf(), 't.pdf', d)
    expect((await d.tickets.toArray())[0]).toMatchObject({ files: [id], status: 'booked' })
    expect((await d.files.get(id))?.size).toBe(10)
  })
  it('the same for the picture of his ID', async () => {
    await savePaper('Aadhaar', () => ({ number: '12' }), d)
    const id = await attachPaper('Aadhaar', pdf(), 'a.pdf', d)
    expect(await d.papers.toArray()).toMatchObject([{ number: '12', fileIds: [id] }])
  })
  it('an empty file, or one that cannot be read, is refused with its own words, not with "full"', async () => {
    const empty = await addFile(new Blob([]), 'x', d).catch((e) => e)
    expect(empty).toBeInstanceOf(BadFile)
    expect(whyNot(empty)).toMatch(/empty/)
    const cloud = Object.assign(new Blob(['x']), { arrayBuffer: () => Promise.reject(new Error('NotReadableError')) })
    expect(whyNot(await addFile(cloud, 'x', d).catch((e) => e))).toMatch(/Drive/)
    expect(await d.files.count()).toBe(0)
  })
  it('a clock set back does not make today older than yesterday', async () => {
    await saveTicket(T, { pnr: '1' }, d)
    const before = (await d.tickets.toArray())[0]!.updatedAt
    vi.spyOn(Date, 'now').mockReturnValue(before - 86_400_000)
    await saveTicket(T, { pnr: '12' }, d)
    expect((await d.tickets.toArray())[0]!.updatedAt).toBeGreaterThan(before)
  })
})

describe('what he typed waits until it can be written', () => {
  const typed = (value: string) => ({ kind: 'ticket' as const, of: T, field: 'pnr' as const, value, at: 1 })
  it('refused by the disk: it is still shown, and lands on the next start', async () => {
    vi.spyOn(d.tickets, 'put').mockRejectedValue(quota())
    await expect(saveTyped(typed('4512378906'), d)).rejects.toBeInstanceOf(NoRoom)
    expect(waiting({ kind: 'ticket', of: T, field: 'pnr' })).toBe('4512378906')
    vi.restoreAllMocks()
    await replayTyped(d)
    expect((await d.tickets.toArray())[0]?.pnr).toBe('4512378906')
    expect(waiting({ kind: 'ticket', of: T, field: 'pnr' })).toBeUndefined()
  })
  it('a second window that opens while he types never writes the older letters over the newer ones', async () => {
    const real = d.tickets.where.bind(d.tickets)
    localStorage.setItem('aawara.typed.t.T3.0.pnr', JSON.stringify(typed('451')))
    let once = true
    // Between the reading of the copy and the writing of it, the first window types on and finishes.
    vi.spyOn(d.tickets, 'where').mockImplementation(((k: never) => {
      if (once) {
        once = false
        localStorage.removeItem('aawara.typed.t.T3.0.pnr')
      }
      return real(k)
    }) as never)
    await d.tickets.put({ ...T, id: 't-T3-0', status: 'to-book', pnr: '4512', note: '', costInr: null, files: [], updatedAt: 5 })
    await replayTyped(d)
    expect((await d.tickets.toArray())[0]?.pnr).toBe('4512')
  })
})

describe('the journal page always opens', () => {
  it('on a full phone, with words that only the second copy has, and says where they are', async () => {
    await saveEntry(page('The first evening, long and already on the disk.', 1), d)
    writeWal({ id: '2027-01-02', text: 'Another evening', title: '', rev: 5, at: 5, day: 3, states: ['PB'] })
    vi.spyOn(d.journalRevs, 'add').mockRejectedValue(quota())
    const o = await openEntry('2027-01-02', 3, ['PB'], 9, d)
    expect(o).toMatchObject({ entry: { text: 'Another evening' }, state: 'words-only' })
    // the older words are not overwritten while they cannot be put aside
    expect((await d.journal.get('2027-01-02'))?.text).toMatch(/first evening/)
  })
  it('when the database never answers', async () => {
    vi.useFakeTimers()
    try {
      writeWal({ id: '2027-01-02', text: 'Still here', title: '', rev: 5, at: 5, day: 3, states: ['PB'] })
      vi.spyOn(d.journal, 'get').mockReturnValue(new Promise(() => {}) as never)
      const o = openEntry('2027-01-02', 3, ['PB'], 9, d)
      await vi.advanceTimersByTimeAsync(3100)
      expect(await o).toMatchObject({ entry: { text: 'Still here', rev: 5 }, state: 'slow' })
      const s = saveEntry(page('Still here and on', 6), d)
      vi.spyOn(d, 'transaction').mockReturnValue(new Promise(() => {}) as never)
      const s2 = saveEntry(page('x', 7), d)
      await vi.advanceTimersByTimeAsync(3100)
      expect(['only-in-memory', 'slow']).toContain(await s)
      expect(await s2).toBe('only-in-memory')
    } finally {
      vi.useRealTimers()
    }
  })
})
