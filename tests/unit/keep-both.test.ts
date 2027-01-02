import { beforeEach, describe, expect, it } from 'vitest'
import { mergePapers, openBackup, otherRooms, packBackup, restore, wasHere } from '../../src/core/backup'
import { db, type PaperRow } from '../../src/core/db'
import { blankEntry, saveEntry } from '../../src/core/journal'
import { savePaper } from '../../src/core/typed'
import { canComeBack, keptTill } from '../../src/journey/drop'
import { past, remember } from '../../src/journey/past'

const paper = (number: string, updatedAt: number, over: Partial<PaperRow> = {}): PaperRow => ({
  id: `p${updatedAt}`,
  label: 'Aadhaar',
  number,
  fileIds: [],
  updatedAt,
  ...over,
})
const back = async (blob: Blob) => restore(await openBackup(blob, null))
beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('a backup never takes a number away', () => {
  it('keeps both, whichever is the later one', () => {
    for (const [a, b] of [
      [paper('1111', 1), paper('2222', 2)],
      [paper('2222', 2), paper('1111', 1)],
    ] as const)
      expect(mergePapers(a, b)).toMatchObject({ number: '2222', was: [{ number: '1111' }] })
    expect(mergePapers(paper('11 11', 1), paper('1111', 2)).was).toBeUndefined()
    expect(mergePapers(paper('1111', 1), paper('', 2))).toMatchObject({ number: '1111' })
  })
  it('does not bring back what he has hidden', () => {
    const mine = paper('2222', 5, { was: [{ number: '1111', at: 4, off: true }] })
    expect(mergePapers(mine, paper('1111', 1)).was).toEqual([{ number: '1111', at: 4, off: true }])
  })
  it('through a real backup, and typing does not lose the other one', async () => {
    await savePaper('Person at home', () => ({ number: '000111' }))
    const file = (await packBackup(null)).file
    await db.papers.clear()
    await savePaper('Person at home', () => ({ number: '000222' }))
    await back(file)
    const numbers = async () => {
      const [p] = await db.papers.toArray()
      return [p?.number, ...(p?.was ?? []).map((w) => w.number)]
    }
    expect((await numbers()).sort()).toEqual(['000111', '000222'])
    await savePaper('Person at home', () => ({ number: '000333' }))
    expect(await numbers()).toContain('000111')
  })
  it('keeps the other hotel of the same night in sight', async () => {
    const [mine, theirs] = [
      { 3: { name: 'Sea View', phone: '1' } },
      { 3: { name: 'Hill Inn', phone: '2', ref: 'R7' }, 4: { name: 'Zoo', phone: '' } },
    ]
    const both = otherRooms(mine, theirs)
    expect(both).toEqual({ '#3': [{ name: 'Hill Inn', phone: '2', ref: 'R7' }] })
    expect(otherRooms(mine, theirs, both)).toEqual(both)
    expect(otherRooms(mine, { 3: { name: 'sea view', phone: '' } })).toEqual({})
    await db.kv.put({ k: 'beds', v: theirs })
    const file = (await packBackup(null)).file
    await db.kv.put({ k: 'beds', v: { 3: { ...mine[3], date: '2031-01-03' } } })
    await back(file)
    expect((await db.kv.get('beds'))?.v).toEqual({ 3: { ...mine[3], date: '2031-01-03' }, 4: theirs[4] })
    expect((await db.kv.get('otherBeds'))?.v).toEqual({ '2031-01-03': [{ name: 'Hill Inn', phone: '2', ref: 'R7' }] })
  })
})

describe('the same backup three times', () => {
  it('doubles no older version, and says that nothing changed', async () => {
    await saveEntry({ ...blankEntry('2031-01-01', 1, ['KA'], 1), text: 'first words', rev: 1, updatedAt: 10 })
    await db.money.add({ at: 5, amount: 40, tag: 'Food', note: 'tea', cash: true })
    const file = (await packBackup(null)).file
    await saveEntry({ ...blankEntry('2031-01-01', 1, ['KA'], 1), text: 'better words', rev: 2, updatedAt: 20 })
    await back(file)
    const n = (await db.journalRevs.toArray()).filter((r) => r.text === 'first words').length
    expect(n).toBe(1)
    expect(wasHere(await back(file))).toBe(true)
    await back(file)
    expect((await db.journalRevs.toArray()).filter((r) => r.text === 'first words')).toHaveLength(1)
    expect(await db.money.count()).toBe(1)
  })
})

it('the page names the very minute until which a journey is kept', async () => {
  const at = Date.parse('2031-01-01T09:03:00+05:30')
  const id = await remember('dropped', 'Hills', { row: { id: 'x', title: 'Hills', from: 'Pune', days: [], createdAt: 1, updatedAt: 1 } })
  await past.rows.update(id, { at })
  const there = async (when: number) => (await canComeBack(await past.rows.toArray(), [], when)).length
  expect([await there(keptTill(at) - 1000), await there(keptTill(at) + 1000)]).toEqual([1, 0])
})
